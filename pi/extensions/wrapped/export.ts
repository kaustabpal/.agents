import { crc32, deflateSync } from "node:zlib";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { getPalette, type RGB3 } from "./avatar.js";
import { backPortrait, H as ART_H, portrait, W as ART_W } from "./portrait.js";
import type { Hero, WrappedStats } from "./types.js";

const CARD_W = 1080;
const CARD_H = 1500;

const HERE = dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = join(HERE, "fonts");
const FONT_FILES = [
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

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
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
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = lines[maxLines - 1].replace(/[.,;:!?-]+$/, "") + "...";
        return lines;
      }
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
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
    chunk("IDAT", deflateSync(raw, { level: 3 })),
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

function buildFrontSvg(stats: WrappedStats, hero: Hero, artDataUri: string): string {
  const pal = getPalette(hero.palette);
  const cVoid = rgbCss(pal.void);
  const cPrimary = rgbCss(pal.primary);
  const cAccent = rgbCss(pal.accent);
  const cHighlight = rgbCss(pal.highlight);

  const title = (hero.personality || hero.name).toUpperCase();
  const titleSize = title.length <= 15 ? 98 : title.length <= 19 ? 86 : 74;
  const subLabel = `ENGINEERING ARCHETYPE // ${stats.scopeLabel}`;
  const badgeText = `PI WRAPPED · ${stats.scopeLabel}`;
  const badgeW = Math.max(244, badgeText.length * 14 + 54);
  const bx1 = CARD_W - 46;
  const bx0 = bx1 - badgeW;

  const desc = hero.description || hero.tagline;
  const paraLines = wrapLines(desc, 58, 4);
  const paraLineStep = 44;
  const paraTopY = 1326 - paraLines.length * paraLineStep;
  const tagY = paraTopY - 84;

  const footY = 1384;
  const edText = `#${hero.edition}`;
  const edW = Math.max(154, edText.length * 14 + 42);
  const edX0 = 148;
  const edX1 = edX0 + edW;
  const statsStr = formatBorderStats(stats);
  const statSize = statsStr.length > 42 ? 17 : 20;

  const paraTspans = paraLines
    .map((line, i) => `<tspan x="86" y="${paraTopY + i * paraLineStep}">${escXml(line)}</tspan>`)
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <clipPath id="cardClip">
      <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54"/>
    </clipPath>
    <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${cVoid}" stop-opacity="0.76"/>
      <stop offset="55%" stop-color="${cVoid}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="${cVoid}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="botScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${cVoid}" stop-opacity="0"/>
      <stop offset="45%" stop-color="${cVoid}" stop-opacity="0.62"/>
      <stop offset="100%" stop-color="${cVoid}" stop-opacity="0.92"/>
    </linearGradient>
    <linearGradient id="foilSheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${cHighlight}" stop-opacity="0.0"/>
      <stop offset="38%" stop-color="${cHighlight}" stop-opacity="0.06"/>
      <stop offset="52%" stop-color="${cPrimary}" stop-opacity="0.03"/>
      <stop offset="100%" stop-color="${cHighlight}" stop-opacity="0.0"/>
    </linearGradient>
    <filter id="titleShadow" x="-15%" y="-25%" width="130%" height="160%">
      <feDropShadow dx="0" dy="5" stdDeviation="10" flood-color="#02040a" flood-opacity="0.72"/>
    </filter>
    <filter id="textShadow" x="-10%" y="-20%" width="120%" height="150%">
      <feDropShadow dx="0" dy="2" stdDeviation="5" flood-color="#02040a" flood-opacity="0.82"/>
    </filter>
  </defs>

  <rect width="${CARD_W}" height="${CARD_H}" fill="#04060e"/>

  <g clip-path="url(#cardClip)">
    <image href="${artDataUri}" x="0" y="0" width="${CARD_W}" height="${CARD_H}" preserveAspectRatio="none"/>
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="url(#foilSheen)"/>
    <rect x="0" y="0" width="${CARD_W}" height="380" fill="url(#topScrim)"/>
    <rect x="0" y="920" width="${CARD_W}" height="580" fill="url(#botScrim)"/>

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
    <text x="${CARD_W / 2}" y="${194}" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="${titleSize}" letter-spacing="4" fill="#ffffff" filter="url(#titleShadow)">${escXml(title)}</text>
    <text x="${CARD_W / 2}" y="238" text-anchor="middle" font-family="Saira" font-weight="500" font-size="21" letter-spacing="5.5" fill="${cHighlight}" opacity="0.80" filter="url(#textShadow)">${escXml(subLabel)}</text>

    <!-- Lower-left editorial profile tag & description paragraph -->
    <polygon points="86,${tagY} 214,${tagY} 228,${tagY + 14} 228,${tagY + 38} 86,${tagY + 38}" fill="${cVoid}" opacity="0.86"/>
    <rect x="86" y="${tagY}" width="6" height="38" fill="${cPrimary}"/>
    <line x1="92" y1="${tagY + 1}" x2="214" y2="${tagY + 1}" stroke="${cPrimary}" stroke-width="1.5" opacity="0.55"/>
    <line x1="92" y1="${tagY + 37}" x2="228" y2="${tagY + 37}" stroke="${cPrimary}" stroke-width="1.5" opacity="0.35"/>
    <text x="108" y="${tagY + 26}" font-family="Saira" font-weight="600" font-size="19" letter-spacing="3.5" fill="${cPrimary}">PROFILE</text>

    <text font-family="Saira" font-weight="400" font-size="32" fill="#f3f8ff" opacity="0.96" filter="url(#textShadow)">${paraTspans}</text>

    <!-- Bottom Cyberpunk TCG collector strip -->
    <polygon points="54,${footY - 12} 126,${footY - 12} 162,${footY + 42} 90,${footY + 42}" fill="${cAccent}"/>
    <text x="108" y="${footY + 23}" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="25" letter-spacing="1.5" fill="${cVoid}">${escXml(stats.scopeLabel)}</text>

    <polygon points="${edX0},${footY - 2} ${edX1 - 14},${footY - 2} ${edX1},${footY + 12} ${edX1},${footY + 26} ${edX0 + 18},${footY + 26}" fill="${cPrimary}" opacity="0.96"/>
    <text x="${(edX0 + edX1) / 2 + 5}" y="${footY + 19}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="19" letter-spacing="1.8" fill="${cVoid}">${escXml(edText)}</text>

    ${buildBarcodeSvg(hero.seed, edX0 + 20, footY + 31, edW - 24, cPrimary)}
    ${buildReticleSvg(CARD_W * 0.415, footY + 15, 26, cPrimary)}

    <text x="${CARD_W - 54}" y="${footY + 22}" text-anchor="end" font-family="Saira" font-weight="500" font-size="${statSize}" letter-spacing="1.8" fill="${cHighlight}" opacity="0.90" filter="url(#textShadow)">${escXml(statsStr)}</text>
  </g>

  <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54" fill="none" stroke="${cPrimary}" stroke-width="2" opacity="0.45"/>
</svg>`;
}

function buildBackSvg(stats: WrappedStats, hero: Hero, backArtDataUri: string): string {
  const pal = getPalette(hero.palette);
  const cVoid = rgbCss(pal.void);
  const cPrimary = rgbCss(pal.primary);
  const cSecondary = rgbCss(pal.secondary);
  const cAccent = rgbCss(pal.accent);
  const cHighlight = rgbCss(pal.highlight);
  const cx = CARD_W / 2;
  const cy = CARD_H / 2;
  const edText = `#${hero.edition}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <clipPath id="cardClip">
      <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54"/>
    </clipPath>
    <linearGradient id="backFoil" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${cHighlight}" stop-opacity="0.0"/>
      <stop offset="42%" stop-color="${cHighlight}" stop-opacity="0.06"/>
      <stop offset="56%" stop-color="${cPrimary}" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="${cHighlight}" stop-opacity="0.0"/>
    </linearGradient>
    <filter id="crestShadow" x="-25%" y="-25%" width="150%" height="150%">
      <feDropShadow dx="0" dy="6" stdDeviation="14" flood-color="#02040a" flood-opacity="0.82"/>
    </filter>
  </defs>

  <rect width="${CARD_W}" height="${CARD_H}" fill="#04060e"/>

  <g clip-path="url(#cardClip)">
    <!-- Full-bleed symmetric procedural card-back art -->
    <image href="${backArtDataUri}" x="0" y="0" width="${CARD_W}" height="${CARD_H}" preserveAspectRatio="none"/>
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="url(#backFoil)"/>

    <!-- 4 Symmetric mirrored Cyberpunk TCG corner brackets -->
    <polygon points="52,216 52,138 138,52 248,52 234,66 144,66 66,144 66,202" fill="${cPrimary}" opacity="0.94"/>
    <polygon points="${CARD_W - 52},216 ${CARD_W - 52},138 ${CARD_W - 138},52 ${CARD_W - 248},52 ${CARD_W - 234},66 ${CARD_W - 144},66 ${CARD_W - 66},144 ${CARD_W - 66},202" fill="${cPrimary}" opacity="0.94"/>
    <polygon points="52,${CARD_H - 216} 52,${CARD_H - 138} 138,${CARD_H - 52} 248,${CARD_H - 52} 234,${CARD_H - 66} 144,${CARD_H - 66} 66,${CARD_H - 144} 66,${CARD_H - 202}" fill="${cPrimary}" opacity="0.94"/>
    <polygon points="${CARD_W - 52},${CARD_H - 216} ${CARD_W - 52},${CARD_H - 138} ${CARD_W - 138},${CARD_H - 52} ${CARD_W - 248},${CARD_H - 52} ${CARD_W - 234},${CARD_H - 66} ${CARD_W - 144},${CARD_H - 66} ${CARD_W - 66},${CARD_H - 144} ${CARD_W - 66},${CARD_H - 202}" fill="${cPrimary}" opacity="0.94"/>

    <!-- Symmetric hairline perimeter rails -->
    <rect x="260" y="58" width="${CARD_W - 520}" height="2.5" fill="${cPrimary}" opacity="0.52"/>
    <rect x="260" y="${CARD_H - 60.5}" width="${CARD_W - 520}" height="2.5" fill="${cPrimary}" opacity="0.52"/>
    <rect x="58" y="232" width="2.5" height="${CARD_H - 464}" fill="${cPrimary}" opacity="0.34"/>
    <rect x="${CARD_W - 60.5}" y="232" width="2.5" height="${CARD_H - 464}" fill="${cPrimary}" opacity="0.34"/>

    <!-- Mirrored top & bottom micro collector edition pills -->
    <polygon points="${cx - 104},44 ${cx + 104},44 ${cx + 118},59 ${cx + 104},74 ${cx - 104},74 ${cx - 118},59" fill="${cVoid}" stroke="${cPrimary}" stroke-width="1.8" opacity="0.94"/>
    <text x="${cx}" y="66" text-anchor="middle" font-family="Saira" font-weight="600" font-size="18" letter-spacing="3.5" fill="${cHighlight}">${escXml(edText)}</text>

    <polygon points="${cx - 104},${CARD_H - 74} ${cx + 104},${CARD_H - 74} ${cx + 118},${CARD_H - 59} ${cx + 104},${CARD_H - 44} ${cx - 104},${CARD_H - 44} ${cx - 118},${CARD_H - 59}" fill="${cVoid}" stroke="${cPrimary}" stroke-width="1.8" opacity="0.94"/>
    <text x="${cx}" y="${CARD_H - 52}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="18" letter-spacing="3.5" fill="${cHighlight}">${escXml(edText)}</text>

    <!-- Central geometric collector crest medallion -->
    <g filter="url(#crestShadow)">
      <polygon points="${cx},${cy - 178} ${cx + 148},${cy - 84} ${cx + 148},${cy + 84} ${cx},${cy + 178} ${cx - 148},${cy + 84} ${cx - 148},${cy - 84}" fill="${cVoid}" fill-opacity="0.88" stroke="${cPrimary}" stroke-width="3"/>
      <polygon points="${cx},${cy - 156} ${cx + 130},${cy - 73} ${cx + 130},${cy + 73} ${cx},${cy + 156} ${cx - 130},${cy + 73} ${cx - 130},${cy - 73}" fill="none" stroke="${cAccent}" stroke-width="1.5" opacity="0.65"/>
      <line x1="${cx - 82}" y1="${cy - 54}" x2="${cx + 82}" y2="${cy - 54}" stroke="${cPrimary}" stroke-width="1.5" opacity="0.45"/>
      <line x1="${cx - 82}" y1="${cy + 58}" x2="${cx + 82}" y2="${cy + 58}" stroke="${cSecondary}" stroke-width="1.5" opacity="0.55"/>
    </g>

    <text x="${cx}" y="${cy + 34}" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="112" letter-spacing="10" fill="#ffffff">PI</text>
    <text x="${cx}" y="${cy - 72}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="18" letter-spacing="5" fill="${cPrimary}">WRAPPED</text>
    <text x="${cx}" y="${cy + 94}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="22" letter-spacing="6" fill="${cAccent}">${escXml(stats.scopeLabel)}</text>
  </g>

  <rect x="8" y="8" width="${CARD_W - 16}" height="${CARD_H - 16}" rx="54" ry="54" fill="none" stroke="${cPrimary}" stroke-width="2" opacity="0.45"/>
</svg>`;
}

function rasterizeSvg(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: CARD_W },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: FONT_FILES.length === 0,
      defaultFontFamily: "Saira",
    },
  });
  return Buffer.from(resvg.render().asPng());
}

export function cardPng(stats: WrappedStats, hero: Hero, back = false): Buffer {
  if (back) {
    const art = backPortrait(hero);
    const artPng = encodeRawArtPng(art, ART_W, ART_H);
    const artDataUri = `data:image/png;base64,${artPng.toString("base64")}`;
    return rasterizeSvg(buildBackSvg(stats, hero, artDataUri));
  }
  const art = portrait(hero);
  const artPng = encodeRawArtPng(art, ART_W, ART_H);
  const artDataUri = `data:image/png;base64,${artPng.toString("base64")}`;
  return rasterizeSvg(buildFrontSvg(stats, hero, artDataUri));
}

export function printPng(hero: Hero, back = false): Buffer {
  const art = back ? backPortrait(hero) : portrait(hero);
  const artPng = encodeRawArtPng(art, ART_W, ART_H);
  const artDataUri = `data:image/png;base64,${artPng.toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}"><image href="${artDataUri}" width="${CARD_W}" height="${CARD_H}" preserveAspectRatio="none"/></svg>`;
  return rasterizeSvg(svg);
}

export function saveCard(
  stats: WrappedStats,
  hero: Hero,
  dir = join(homedir(), "Downloads"),
  back: boolean | "art" = false,
) {
  mkdirSync(dir, { recursive: true });
  const name = `pi-wrapped-${hero.edition}${back === "art" ? "-art" : back ? "-back" : ""}.png`;
  const data = back === "art" ? printPng(hero) : cardPng(stats, hero, back);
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
