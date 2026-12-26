import { crc32, deflateSync } from "node:zlib";
import { accessSync, constants as fsConstants, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { getPalette, type RGB3 } from "./avatar.js";
import {
  backPortrait,
  backPortraitHiRes,
  H as ART_H,
  HI_H,
  HI_W,
  portrait,
  portraitHiRes,
  W as ART_W,
} from "./portrait.js";
import type { Hero, WrappedStats } from "./types.js";

export const CARD_W = 1080;
export const CARD_H = 1500;
export const SPREAD_W = 2280;
export const SPREAD_H = 1620;

const HERE = dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = join(HERE, "fonts");
export const FONT_FILES = [
  "SairaCondensed-Bold.ttf",
  "SairaCondensed-SemiBold.ttf",
  "SairaCondensed-Medium.ttf",
  "Saira-SemiBold.ttf",
  "Saira-Medium.ttf",
  "Saira-Regular.ttf",
]
  .map(f => join(FONTS_DIR, f))
  .filter(p => existsSync(p));

export function formatCompactTokens(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

export function formatBorderStats(stats: WrappedStats): string {
  const parts = [
    `${stats.sessions.toLocaleString("en-US")} SESSIONS`,
    `${stats.activeDays} DAYS`,
    `${stats.prompts.length.toLocaleString("en-US")} PROMPTS`,
  ];
  const tok = stats.metadata?.tokens.total ?? 0;
  if (tok > 0) parts.push(`${formatCompactTokens(tok)} TOK`);
  return parts.join(" · ");
}

function rgbCss(c: RGB3, alpha = 1): string {
  return alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

function escXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Wrap all words cleanly without ever truncating with ellipsis.
function wrapAllLines(text: string, maxChars: number): string[] {
  const words = text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[—–]/g, "-").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length <= maxChars || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function fitDescription(desc: string): { lines: string[]; fontSize: number; lineStep: number } {
  const four = wrapAllLines(desc, 56);
  if (four.length <= 4) return { lines: four, fontSize: 32, lineStep: 44 };
  const five = wrapAllLines(desc, 64);
  if (five.length <= 5) return { lines: five, fontSize: 28, lineStep: 38 };
  const six = wrapAllLines(desc, 72);
  return { lines: six, fontSize: 25, lineStep: 34 };
}

function chunk(name: string, data: Buffer) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(name, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, -4)), 8 + data.length);
  return out;
}

function encodeRawArtPng(art: Uint32Array, width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const raw = Buffer.alloc(height * (width * 3 + 1));
  let pos = 0;
  for (let y = 0; y < height; y++) {
    raw[pos++] = 0;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const c = art[row + x];
      raw[pos++] = (c >> 16) & 255;
      raw[pos++] = (c >> 8) & 255;
      raw[pos++] = c & 255;
    }
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// 100% lossless 24-bit RGB PNG with Paeth row filtering + level 9 zlib:
// keeps full native 2280x1620 hi-res spread crisp AND comfortably under X's 5 MB upload cap.
function encodeLosslessRgbPng(rgba: Uint8Array, width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2; // 24-bit truecolor RGB (opaque canvas)

  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  const prevRow = new Uint8Array(stride);
  const curRow = new Uint8Array(stride);

  let outPos = 0;
  for (let y = 0; y < height; y++) {
    const srcRow = y * width * 4;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 4;
      const d = x * 3;
      curRow[d] = rgba[s];
      curRow[d + 1] = rgba[s + 1];
      curRow[d + 2] = rgba[s + 2];
    }
    raw[outPos++] = 4; // Paeth filter
    for (let i = 0; i < stride; i++) {
      const a = i >= 3 ? curRow[i - 3] : 0;
      const b = prevRow[i];
      const c = i >= 3 ? prevRow[i - 3] : 0;
      raw[outPos++] = (curRow[i] - paethPredictor(a, b, c)) & 255;
    }
    prevRow.set(curRow);
  }

  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function buildBarcodeSvg(seed: number, x0: number, y: number, maxW: number, color: string): string {
  const rects: string[] = [];
  let x = x0;
  for (let i = 0; i < 28 && x + 4 < x0 + maxW; i++) {
    const bit = ((seed >>> (i % 30)) ^ (i * 7)) & 3;
    const w = bit === 0 ? 4 : bit === 1 ? 2 : 3;
    const op = bit === 2 ? "0.42" : "0.86";
    rects.push(`<rect x="${x}" y="${y}" width="${w}" height="10" fill="${color}" opacity="${op}"/>`);
    x += 6;
  }
  return rects.join("");
}

function buildReticleSvg(cx: number, cy: number, size: number, color: string): string {
  const h = size / 2;
  const arm = size * 0.34;
  const t = 2.8;
  return [
    `<rect x="${cx - h}" y="${cy - h}" width="${arm}" height="${t}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx - h}" y="${cy - h}" width="${t}" height="${arm}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx + h - arm}" y="${cy - h}" width="${arm}" height="${t}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx + h - t}" y="${cy - h}" width="${t}" height="${arm}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx - h}" y="${cy + h - t}" width="${arm}" height="${t}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx - h}" y="${cy + h - arm}" width="${t}" height="${arm}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx + h - arm}" y="${cy + h - t}" width="${arm}" height="${t}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx + h - t}" y="${cy + h - arm}" width="${t}" height="${arm}" fill="${color}" opacity="0.85"/>`,
    `<rect x="${cx - 4}" y="${cy - 4}" width="8" height="8" fill="${color}" opacity="0.9"/>`,
  ].join("");
}

function buildFrontInnerGroup(stats: WrappedStats, hero: Hero, artDataUri: string, idPrefix: string): string {
  const pal = getPalette(hero.palette);
  const cVoid = rgbCss(pal.void);
  const cPrimary = rgbCss(pal.primary);
  const cAccent = rgbCss(pal.accent);
  const cHighlight = rgbCss(pal.highlight);

  const title = (hero.personality || hero.name).toUpperCase();
  const titleSize = Math.max(46, Math.min(98, Math.floor(860 / (Math.max(1, title.length) * 0.505 + 0.55))));
  const titleLetterSpacing = titleSize >= 86 ? 4 : titleSize >= 70 ? 3 : 2;
  const subLabel = `ENGINEERING ARCHETYPE // ${stats.scopeLabel}`;
  const badgeText = `PI FOIL · ${stats.scopeLabel}`;
  const badgeW = Math.max(244, badgeText.length * 14 + 54);
  const bx1 = CARD_W - 46;
  const bx0 = bx1 - badgeW;

  const desc = hero.description || hero.tagline;
  const fitted = fitDescription(desc);
  const paraTopY = 1332 - fitted.lines.length * fitted.lineStep;
  const tagY = paraTopY - 82;

  const footY = 1384;
  const edText = `#${hero.edition}`;
  const edW = Math.max(154, edText.length * 14 + 42);
  const edX0 = 148;
  const edX1 = edX0 + edW;
  const statsStr = formatBorderStats(stats);
  const statSize = statsStr.length > 42 ? 17 : 20;

  const paraTspans = fitted.lines
    .map((line, i) => `<tspan x="86" y="${paraTopY + i * fitted.lineStep}">${escXml(line)}</tspan>`)
    .join("");

  return `
  <defs>
    <clipPath id="${idPrefix}Clip">
      <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54"/>
    </clipPath>
    <linearGradient id="${idPrefix}TopScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${cVoid}" stop-opacity="0.76"/>
      <stop offset="55%" stop-color="${cVoid}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="${cVoid}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${idPrefix}BotScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${cVoid}" stop-opacity="0"/>
      <stop offset="40%" stop-color="${cVoid}" stop-opacity="0.64"/>
      <stop offset="100%" stop-color="${cVoid}" stop-opacity="0.93"/>
    </linearGradient>
    <linearGradient id="${idPrefix}Foil" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${cHighlight}" stop-opacity="0.0"/>
      <stop offset="38%" stop-color="${cHighlight}" stop-opacity="0.06"/>
      <stop offset="52%" stop-color="${cPrimary}" stop-opacity="0.03"/>
      <stop offset="100%" stop-color="${cHighlight}" stop-opacity="0.0"/>
    </linearGradient>
    <filter id="${idPrefix}TitleSh" x="-15%" y="-25%" width="130%" height="160%">
      <feDropShadow dx="0" dy="5" stdDeviation="10" flood-color="#02040a" flood-opacity="0.72"/>
    </filter>
    <filter id="${idPrefix}TextSh" x="-10%" y="-20%" width="120%" height="150%">
      <feDropShadow dx="0" dy="2" stdDeviation="5" flood-color="#02040a" flood-opacity="0.82"/>
    </filter>
  </defs>

  <g clip-path="url(#${idPrefix}Clip)">
    <image href="${artDataUri}" x="0" y="0" width="${CARD_W}" height="${CARD_H}" preserveAspectRatio="none"/>
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="url(#${idPrefix}Foil)"/>
    <rect x="0" y="0" width="${CARD_W}" height="380" fill="url(#${idPrefix}TopScrim)"/>
    <rect x="0" y="880" width="${CARD_W}" height="620" fill="url(#${idPrefix}BotScrim)"/>

    <!-- Top Cyberpunk TCG HUD rail -->
    <polygon points="54,236 54,152 154,52 294,52 280,66 160,66 70,156 70,220" fill="${cPrimary}" opacity="0.96"/>
    <rect x="284" y="57" width="${bx0 - 284 + 14}" height="3" fill="${cPrimary}" opacity="0.80"/>
    <polygon points="${bx0 + 18},44 ${bx1 - 14},44 ${bx1},58 ${bx1},82 ${bx0},82 ${bx0},62" fill="${cPrimary}" opacity="0.96"/>
    <text x="${(bx0 + bx1) / 2}" y="70" text-anchor="middle" font-family="Saira" font-weight="600" font-size="20" letter-spacing="2.2" fill="${cVoid}">${escXml(badgeText)}</text>

    <!-- Subtle vertical cyber HUD rails -->
    <rect x="56" y="252" width="2.5" height="1028" fill="${cPrimary}" opacity="0.24"/>
    <rect x="${CARD_W - 48}" y="98" width="2.5" height="292" fill="${cPrimary}" opacity="0.34"/>
    <polyline points="${CARD_W - 46.75},390 ${CARD_W - 37},402 ${CARD_W - 37},590 ${CARD_W - 46.75},602" fill="none" stroke="${cPrimary}" stroke-width="2.5" opacity="0.34"/>
    <rect x="${CARD_W - 48}" y="602" width="2.5" height="750" fill="${cPrimary}" opacity="0.22"/>

    <!-- Condensed bold uppercase engineering archetype title -->
    <text x="${CARD_W / 2}" y="194" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="${titleSize}" letter-spacing="${titleLetterSpacing}" fill="#ffffff" filter="url(#${idPrefix}TitleSh)">${escXml(title)}</text>
    <text x="${CARD_W / 2}" y="238" text-anchor="middle" font-family="Saira" font-weight="500" font-size="21" letter-spacing="5.5" fill="${cHighlight}" opacity="0.80" filter="url(#${idPrefix}TextSh)">${escXml(subLabel)}</text>

    <!-- Lower-left editorial profile tag & description paragraph -->
    <polygon points="86,${tagY} 214,${tagY} 228,${tagY + 14} 228,${tagY + 38} 86,${tagY + 38}" fill="${cVoid}" opacity="0.86"/>
    <rect x="86" y="${tagY}" width="6" height="38" fill="${cPrimary}"/>
    <line x1="92" y1="${tagY + 1}" x2="214" y2="${tagY + 1}" stroke="${cPrimary}" stroke-width="1.5" opacity="0.55"/>
    <line x1="92" y1="${tagY + 37}" x2="228" y2="${tagY + 37}" stroke="${cPrimary}" stroke-width="1.5" opacity="0.35"/>
    <text x="108" y="${tagY + 26}" font-family="Saira" font-weight="600" font-size="19" letter-spacing="3.5" fill="${cPrimary}">PROFILE</text>

    <text font-family="Saira" font-weight="400" font-size="${fitted.fontSize}" fill="#f3f8ff" opacity="0.96" filter="url(#${idPrefix}TextSh)">${paraTspans}</text>

    <!-- Bottom Cyberpunk TCG collector strip -->
    <polygon points="54,${footY - 12} 126,${footY - 12} 162,${footY + 42} 90,${footY + 42}" fill="${cAccent}"/>
    <text x="108" y="${footY + 23}" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="25" letter-spacing="1.5" fill="${cVoid}">${escXml(stats.scopeLabel)}</text>

    <polygon points="${edX0},${footY - 2} ${edX1 - 14},${footY - 2} ${edX1},${footY + 12} ${edX1},${footY + 26} ${edX0 + 18},${footY + 26}" fill="${cPrimary}" opacity="0.96"/>
    <text x="${(edX0 + edX1) / 2 + 5}" y="${footY + 19}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="19" letter-spacing="1.8" fill="${cVoid}">${escXml(edText)}</text>

    ${buildBarcodeSvg(hero.seed, edX0 + 20, footY + 31, edW - 24, cPrimary)}
    ${buildReticleSvg(CARD_W * 0.415, footY + 15, 26, cPrimary)}

    <text x="${CARD_W - 54}" y="${footY + 22}" text-anchor="end" font-family="Saira" font-weight="500" font-size="${statSize}" letter-spacing="1.8" fill="${cHighlight}" opacity="0.90" filter="url(#${idPrefix}TextSh)">${escXml(statsStr)}</text>
  </g>
  <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54" fill="none" stroke="${cPrimary}" stroke-width="2" opacity="0.45"/>`;
}

// Pure collector card back: unobstructed symmetric native hi-res art + 4 mirrored corner brackets + clean border.
function buildBackInnerGroup(hero: Hero, backArtDataUri: string, idPrefix: string): string {
  const pal = getPalette(hero.palette);
  const cPrimary = rgbCss(pal.primary);
  const cHighlight = rgbCss(pal.highlight);

  return `
  <defs>
    <clipPath id="${idPrefix}Clip">
      <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54"/>
    </clipPath>
    <linearGradient id="${idPrefix}Foil" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${cHighlight}" stop-opacity="0.0"/>
      <stop offset="42%" stop-color="${cHighlight}" stop-opacity="0.06"/>
      <stop offset="56%" stop-color="${cPrimary}" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="${cHighlight}" stop-opacity="0.0"/>
    </linearGradient>
  </defs>

  <g clip-path="url(#${idPrefix}Clip)">
    <image href="${backArtDataUri}" x="0" y="0" width="${CARD_W}" height="${CARD_H}" preserveAspectRatio="none"/>
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="url(#${idPrefix}Foil)"/>

    <!-- 4 Symmetric mirrored Cyberpunk corner brackets -->
    <polygon points="52,216 52,138 138,52 248,52 234,66 144,66 66,144 66,202" fill="${cPrimary}" opacity="0.94"/>
    <polygon points="${CARD_W - 52},216 ${CARD_W - 52},138 ${CARD_W - 138},52 ${CARD_W - 248},52 ${CARD_W - 234},66 ${CARD_W - 144},66 ${CARD_W - 66},144 ${CARD_W - 66},202" fill="${cPrimary}" opacity="0.94"/>
    <polygon points="52,${CARD_H - 216} 52,${CARD_H - 138} 138,${CARD_H - 52} 248,${CARD_H - 52} 234,${CARD_H - 66} 144,${CARD_H - 66} 66,${CARD_H - 144} 66,${CARD_H - 202}" fill="${cPrimary}" opacity="0.94"/>
    <polygon points="${CARD_W - 52},${CARD_H - 216} ${CARD_W - 52},${CARD_H - 138} ${CARD_W - 138},${CARD_H - 52} ${CARD_W - 248},${CARD_H - 52} ${CARD_W - 234},${CARD_H - 66} ${CARD_W - 144},${CARD_H - 66} ${CARD_W - 66},${CARD_H - 144} ${CARD_W - 66},${CARD_H - 202}" fill="${cPrimary}" opacity="0.94"/>

    <!-- Continuous symmetric perimeter hairlines -->
    <rect x="260" y="58" width="${CARD_W - 520}" height="2.5" fill="${cPrimary}" opacity="0.55"/>
    <rect x="260" y="${CARD_H - 60.5}" width="${CARD_W - 520}" height="2.5" fill="${cPrimary}" opacity="0.55"/>
    <rect x="58" y="232" width="2.5" height="${CARD_H - 464}" fill="${cPrimary}" opacity="0.34"/>
    <rect x="${CARD_W - 60.5}" y="232" width="2.5" height="${CARD_H - 464}" fill="${cPrimary}" opacity="0.34"/>
  </g>
  <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54" fill="none" stroke="${cPrimary}" stroke-width="2" opacity="0.45"/>`;
}

export function buildSpreadSvg(stats: WrappedStats, hero: Hero, hiRes = true): string {
  const pal = getPalette(hero.palette);
  const cPrimary = rgbCss(pal.primary);
  const cSecondary = rgbCss(pal.secondary);
  const w = hiRes ? HI_W : ART_W;
  const h = hiRes ? HI_H : ART_H;
  const frontArt = hiRes ? portraitHiRes(hero) : portrait(hero);
  const backArt = hiRes ? backPortraitHiRes(hero) : backPortrait(hero);
  const frontUri = `data:image/png;base64,${encodeRawArtPng(frontArt, w, h).toString("base64")}`;
  const backUri = `data:image/png;base64,${encodeRawArtPng(backArt, w, h).toString("base64")}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SPREAD_W}" height="${SPREAD_H}" viewBox="0 0 ${SPREAD_W} ${SPREAD_H}">
  <defs>
    <radialGradient id="glowLeft" cx="27%" cy="50%" r="42%">
      <stop offset="0%" stop-color="${cPrimary}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#05070e" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowRight" cx="73%" cy="50%" r="42%">
      <stop offset="0%" stop-color="${cSecondary}" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#05070e" stop-opacity="0"/>
    </radialGradient>
    <filter id="cardDrop" x="-8%" y="-8%" width="116%" height="116%">
      <feDropShadow dx="0" dy="18" stdDeviation="24" flood-color="#000000" flood-opacity="0.72"/>
    </filter>
  </defs>

  <rect width="${SPREAD_W}" height="${SPREAD_H}" fill="#05070e"/>
  <rect width="${SPREAD_W}" height="${SPREAD_H}" fill="url(#glowLeft)"/>
  <rect width="${SPREAD_W}" height="${SPREAD_H}" fill="url(#glowRight)"/>

  <g transform="translate(44, 60)" filter="url(#cardDrop)">
    ${buildFrontInnerGroup(stats, hero, frontUri, "f")}
  </g>
  <g transform="translate(1156, 60)" filter="url(#cardDrop)">
    ${buildBackInnerGroup(hero, backUri, "b")}
  </g>
</svg>`;
}

function rasterizeSvg(svg: string, width: number): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: FONT_FILES.length === 0,
      defaultFontFamily: "Saira",
    },
  });
  const rendered = resvg.render();
  return encodeLosslessRgbPng(rendered.pixels, rendered.width, rendered.height);
}

export function cardPng(stats: WrappedStats, hero: Hero, back = false): Buffer {
  if (back) {
    const backUri = `data:image/png;base64,${encodeRawArtPng(backPortraitHiRes(hero), HI_W, HI_H).toString("base64")}`;
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <rect width="${CARD_W}" height="${CARD_H}" fill="#04060e"/>
  ${buildBackInnerGroup(hero, backUri, "b")}
</svg>`;
    return rasterizeSvg(svg, CARD_W);
  }
  const frontUri = `data:image/png;base64,${encodeRawArtPng(portraitHiRes(hero), HI_W, HI_H).toString("base64")}`;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <rect width="${CARD_W}" height="${CARD_H}" fill="#04060e"/>
  ${buildFrontInnerGroup(stats, hero, frontUri, "f")}
</svg>`;
  return rasterizeSvg(svg, CARD_W);
}

/**
 * Renders both the Front and Back trading card side-by-side in a single crisp 2280x1620 PNG
 * with native 1080x1500 per-card artwork and lossless Paeth-filtered RGB compression for X.
 */
export function spreadPng(stats: WrappedStats, hero: Hero): Buffer {
  return rasterizeSvg(buildSpreadSvg(stats, hero, true), SPREAD_W);
}

export function printPng(hero: Hero, back = false): Buffer {
  const art = back ? backPortraitHiRes(hero) : portraitHiRes(hero);
  const artUri = `data:image/png;base64,${encodeRawArtPng(art, HI_W, HI_H).toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}"><image href="${artUri}" width="${CARD_W}" height="${CARD_H}" preserveAspectRatio="none"/></svg>`;
  return rasterizeSvg(svg, CARD_W);
}

function isWritableDir(dir: string): boolean {
  try {
    if (!statSync(dir).isDirectory()) return false;
    accessSync(dir, fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function readXdgDownloadDir(home: string): string | null {
  try {
    const cfg = readFileSync(join(home, ".config", "user-dirs.dirs"), "utf8");
    const match = cfg.match(/^\s*XDG_DOWNLOAD_DIR=(?:"([^"]+)"|'([^']+)'|(\S+))/m);
    const raw = match?.[1] ?? match?.[2] ?? match?.[3];
    if (!raw) return null;
    return raw.replace(/^\$HOME(?=\/|$)/, home);
  } catch {
    return null;
  }
}

/**
 * Resolves the best writable export directory without creating surprise folders:
 *   1. PI_FOIL_OUT_DIR (or PI_WRAPPED_OUT_DIR) env override (if set)
 *   2. Linux XDG_DOWNLOAD_DIR (from ~/.config/user-dirs.dirs, e.g. localized Downloads)
 *   3. ~/Downloads (macOS / Windows / standard Linux — only if it exists & is writable)
 *   4. ~/Desktop (if it exists & is writable)
 *   5. Current working directory (ideal for headless Linux / SSH / containers)
 *   6. Home directory fallback
 */
export function resolveExportDir(opts?: { home?: string; cwd?: string; envDir?: string }): string {
  const envDir = opts?.envDir ?? process.env.PI_FOIL_OUT_DIR ?? process.env.PI_WRAPPED_OUT_DIR;
  if (envDir && envDir.trim()) return envDir.trim();

  const home = opts?.home ?? homedir();
  const cwd = opts?.cwd ?? process.cwd();
  const candidates: string[] = [];

  const xdg = readXdgDownloadDir(home);
  if (xdg) candidates.push(xdg);
  candidates.push(join(home, "Downloads"), join(home, "Desktop"), cwd, home);

  for (const dir of candidates) {
    if (isWritableDir(dir)) return dir;
  }
  return cwd || home;
}

export function formatSavePath(filePath: string, home = homedir(), cwd = process.cwd()): string {
  const relCwd = relative(cwd, filePath);
  if (relCwd && !relCwd.startsWith("..") && !relCwd.startsWith("/") && !relCwd.includes("/")) {
    return `./${relCwd}`;
  }
  if (filePath.startsWith(home + "/") || filePath.startsWith(home + "\\")) {
    return "~" + filePath.slice(home.length).replace(/\\/g, "/");
  }
  return filePath;
}

export function saveCard(
  stats: WrappedStats,
  hero: Hero,
  dir = resolveExportDir(),
) {
  mkdirSync(dir, { recursive: true });
  const name = `pi-foil-${hero.edition}.png`;
  const data = spreadPng(stats, hero);
  const path = join(dir, name);
  try {
    writeFileSync(path, data, { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    const extra = join(dir, name.replace(".png", `-${Date.now()}.png`));
    writeFileSync(extra, data, { flag: "wx" });
    return extra;
  }
  return path;
}
