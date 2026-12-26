import { crc32, deflateSync } from "node:zlib";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { getPalette, type RGB3 } from "./avatar.js";
import { behavior } from "./behavior.js";
import { H as ART_H, portrait, W as ART_W } from "./portrait.js";
import type { Card, Hero, WrappedStats } from "./types.js";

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
    `${stats.sessions.toLocaleString("en-US")} SESS`,
    `${stats.activeDays}D`,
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

// Crop the exact same artwork vertical focal band (12%..76%) used in the TUI preview window.
function encodeCroppedArtPng(art: Uint32Array, width: number, height: number, vStart = 0.12, vSpan = 0.64): Buffer {
  const y0 = Math.max(0, Math.floor(vStart * height));
  const cropH = Math.max(1, Math.min(height - y0, Math.floor(vSpan * height)));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(cropH, 4);
  header[8] = 8;
  header[9] = 2;
  const raw = Buffer.alloc(cropH * (width * 3 + 1));
  let pos = 0;
  for (let y = 0; y < cropH; y++) {
    raw[pos++] = 0;
    const row = (y0 + y) * width;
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

function buildBarcodeSvg(seed: number, x0: number, y: number, h: number, color: string): string {
  const rects: string[] = [];
  let x = x0;
  for (let i = 0; i < 8; i++) {
    const bit = ((seed >>> (i * 3)) ^ i) & 3;
    const w = bit === 0 ? 5 : bit === 1 ? 2.5 : 3.5;
    const op = bit === 2 ? "0.55" : "0.95";
    rects.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" opacity="${op}"/>`);
    x += w + 4.5;
  }
  return rects.join("");
}

/**
 * Exact high-resolution visual twin of the Pi TUI front card:
 * - Matte dark framed card with thin glowing primary border
 * - Top border rail: angled left corner accent + solid "PI WRAPPED · 2026" pill
 * - Dedicated dark header zone: centered archetype title + subtitle (above the art)
 * - Dedicated framed procedural artwork window in the center (inset with clean margins)
 * - Dedicated dark lower profile zone: left-bar PROFILE pill + crisp paragraph with generous bottom margin
 * - Bottom border rail: year + edition pills + barcode on left, real session stats on right
 */
function buildFrontSvg(stats: WrappedStats, hero: Hero, artDataUri: string): string {
  const pal = getPalette(hero.palette);
  const cCardBg = "#111317";
  const cOuterBg = "#07090d";
  const cVoid = rgbCss(pal.void);
  const cDeep = rgbCss(pal.deep);
  const cPrimary = rgbCss(pal.primary);
  const cAccent = rgbCss(pal.accent);
  const cHighlight = rgbCss(pal.highlight);

  const frameX = 30;
  const frameY = 34;
  const frameW = CARD_W - 60;
  const frameH = CARD_H - 68;
  const frameBottom = frameY + frameH;

  const title = (hero.personality || hero.name).toUpperCase();
  const titleSize = title.length <= 16 ? 72 : title.length <= 20 ? 64 : 56;
  const subLabel = `ENGINEERING ARCHETYPE // ${stats.scopeLabel}`;

  const topBadge = `PI WRAPPED · ${stats.scopeLabel}`;
  const topBadgeW = Math.max(246, topBadge.length * 14.5 + 48);
  const topBadgeX = frameX + frameW - topBadgeW - 22;

  // Inset artwork window — slightly more compact (~52% height) so the text box below breathes cleanly
  const artX = 76;
  const artY = 224;
  const artW = CARD_W - 152;
  const artH = 776;

  // Dedicated dark profile & description area below artwork with generous top & bottom padding
  const desc = hero.description || hero.tagline;
  const paraLines = wrapLines(desc, 56, 5);
  const paraSize = paraLines.length >= 5 ? 27 : 30;
  const paraStep = paraLines.length >= 5 ? 39 : 44;
  const tagY = artY + artH + 46;
  const paraStartY = tagY + 86;
  const paraTspans = paraLines
    .map((line, i) => `<tspan x="84" y="${paraStartY + i * paraStep}">${escXml(line)}</tspan>`)
    .join("");

  // Bottom border rail pills matching the TUI bottom rail 1-for-1
  const railY = frameBottom;
  const pillH = 38;
  const pillY = railY - pillH / 2;
  const yearX = frameX + 26;
  const yearW = 92;
  const edText = `#${hero.edition}`;
  const edX = yearX + yearW;
  const edW = Math.max(166, edText.length * 14 + 34);
  const barX = edX + edW + 14;

  const statsStr = formatBorderStats(stats);
  const statSize = statsStr.length > 38 ? 19 : 21;
  const statsMaskW = Math.min(540, statsStr.length * (statSize * 0.62) + 34);
  const statsRightX = frameX + frameW - 26;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <clipPath id="artClip">
      <rect x="${artX}" y="${artY}" width="${artW}" height="${artH}" rx="12" ry="12"/>
    </clipPath>
    <linearGradient id="titleGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${cHighlight}"/>
      <stop offset="50%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="${cAccent}"/>
    </linearGradient>
    <linearGradient id="artSheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${cHighlight}" stop-opacity="0.06"/>
      <stop offset="48%" stop-color="${cHighlight}" stop-opacity="0.0"/>
      <stop offset="100%" stop-color="${cPrimary}" stop-opacity="0.05"/>
    </linearGradient>
  </defs>

  <!-- Outer dark canvas & matte obsidian card body -->
  <rect width="${CARD_W}" height="${CARD_H}" fill="${cOuterBg}"/>
  <rect x="${frameX}" y="${frameY}" width="${frameW}" height="${frameH}" rx="22" ry="22" fill="${cCardBg}" stroke="${cPrimary}" stroke-width="2.5"/>

  <!-- Top border rail: angled left corner accent + solid top-right badge -->
  <polygon points="${frameX + 20},${frameY + 12} ${frameX + 40},${frameY - 12} ${frameX + 114},${frameY - 12} ${frameX + 104},${frameY + 4} ${frameX + 46},${frameY + 4} ${frameX + 34},${frameY + 18}" fill="${cPrimary}"/>
  <rect x="${topBadgeX}" y="${frameY - 19}" width="${topBadgeW}" height="38" rx="4" fill="${cPrimary}"/>
  <text x="${topBadgeX + topBadgeW / 2}" y="${frameY + 7}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="21" letter-spacing="2.2" fill="${cVoid}">${escXml(topBadge)}</text>

  <!-- Dedicated dark header zone above artwork -->
  <text x="${CARD_W / 2}" y="142" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="${titleSize}" letter-spacing="4" fill="url(#titleGrad)">${escXml(title)}</text>
  <text x="${CARD_W / 2}" y="186" text-anchor="middle" font-family="Saira" font-weight="500" font-size="21" letter-spacing="5" fill="#9ea8b8">${escXml(subLabel)}</text>

  <!-- Dedicated inset framed procedural artwork window -->
  <g clip-path="url(#artClip)">
    <image href="${artDataUri}" x="${artX}" y="${artY}" width="${artW}" height="${artH}" preserveAspectRatio="xMidYMid slice"/>
    <rect x="${artX}" y="${artY}" width="${artW}" height="${artH}" fill="url(#artSheen)"/>
  </g>
  <rect x="${artX}" y="${artY}" width="${artW}" height="${artH}" rx="12" ry="12" fill="none" stroke="${cPrimary}" stroke-width="1.5" opacity="0.34"/>

  <!-- Dedicated dark PROFILE & description zone below artwork -->
  <rect x="84" y="${tagY}" width="152" height="40" fill="${cDeep}" opacity="0.72"/>
  <rect x="84" y="${tagY}" width="7" height="40" fill="${cPrimary}"/>
  <text x="108" y="${tagY + 28}" font-family="Saira" font-weight="600" font-size="21" letter-spacing="3.2" fill="${cPrimary}">PROFILE</text>

  <text font-family="Saira" font-weight="400" font-size="${paraSize}" fill="#e6edf6">${paraTspans}</text>

  <!-- Bottom border rail: solid year + edition + barcode on left, real stats on right -->
  <rect x="${yearX - 10}" y="${railY - 3}" width="${barX - yearX + 86}" height="6" fill="${cCardBg}"/>
  <rect x="${yearX}" y="${pillY}" width="${yearW}" height="${pillH}" fill="${cAccent}"/>
  <text x="${yearX + yearW / 2}" y="${railY + 8}" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="26" letter-spacing="1.5" fill="${cVoid}">${escXml(stats.scopeLabel)}</text>

  <rect x="${edX}" y="${pillY}" width="${edW}" height="${pillH}" fill="${cPrimary}"/>
  <text x="${edX + edW / 2}" y="${railY + 7}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="20" letter-spacing="1.8" fill="${cVoid}">${escXml(edText)}</text>

  ${buildBarcodeSvg(hero.seed, barX, pillY + 4, pillH - 8, cPrimary)}

  <rect x="${statsRightX - statsMaskW}" y="${railY - 3}" width="${statsMaskW + 10}" height="6" fill="${cCardBg}"/>
  <text x="${statsRightX}" y="${railY + 7}" text-anchor="end" font-family="Saira" font-weight="500" font-size="${statSize}" letter-spacing="1.6" fill="#dce6f2">${escXml(statsStr)}</text>
</svg>`;
}

function buildBackSvg(stats: WrappedStats, hero: Hero, swotCard?: Card): string {
  const pal = getPalette(hero.palette);
  const cCardBg = "#111317";
  const cOuterBg = "#07090d";
  const cVoid = rgbCss(pal.void);
  const cDeep = rgbCss(pal.deep);
  const cPrimary = rgbCss(pal.primary);
  const cSecondary = rgbCss(pal.secondary);
  const cAccent = rgbCss(pal.accent);
  const cHighlight = rgbCss(pal.highlight);
  const card = swotCard ?? behavior(stats).card;

  const frameX = 30;
  const frameY = 34;
  const frameW = CARD_W - 60;
  const frameH = CARD_H - 68;
  const frameBottom = frameY + frameH;

  const topBadge = `SWOT // ${stats.scopeLabel}`;
  const topBadgeW = Math.max(216, topBadge.length * 14.5 + 48);
  const topBadgeX = frameX + frameW - topBadgeW - 22;

  const panelColors = [cPrimary, cSecondary, cAccent, cHighlight];
  const panels = card.rows.slice(0, 4).map((row, i) => {
    const py = 236 + i * 280;
    const ph = 248;
    const accent = panelColors[i];
    const lines = wrapLines(row.text, 54, 4);
    const tspans = lines
      .map((line, j) => `<tspan x="114" y="${py + 106 + j * 38}">${escXml(line)}</tspan>`)
      .join("");
    return `
      <rect x="76" y="${py}" width="${CARD_W - 152}" height="${ph}" rx="10" fill="${cDeep}" opacity="0.58"/>
      <rect x="76" y="${py}" width="7" height="${ph}" fill="${accent}"/>
      <text x="114" y="${py + 52}" font-family="Saira Condensed" font-weight="700" font-size="30" letter-spacing="3" fill="${accent}">${escXml(row.label.toUpperCase())}</text>
      <text font-family="Saira" font-weight="400" font-size="25" fill="#e6edf6">${tspans}</text>
    `;
  }).join("");

  const railY = frameBottom;
  const pillH = 38;
  const pillY = railY - pillH / 2;
  const yearX = frameX + 26;
  const yearW = 92;
  const edText = `#${hero.edition}`;
  const edX = yearX + yearW;
  const edW = Math.max(166, edText.length * 14 + 34);
  const barX = edX + edW + 14;

  const statsStr = formatBorderStats(stats);
  const statSize = statsStr.length > 38 ? 19 : 21;
  const statsMaskW = Math.min(540, statsStr.length * (statSize * 0.62) + 34);
  const statsRightX = frameX + frameW - 26;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <rect width="${CARD_W}" height="${CARD_H}" fill="${cOuterBg}"/>
  <rect x="${frameX}" y="${frameY}" width="${frameW}" height="${frameH}" rx="22" ry="22" fill="${cCardBg}" stroke="${cPrimary}" stroke-width="2.5"/>

  <polygon points="${frameX + 20},${frameY + 12} ${frameX + 40},${frameY - 12} ${frameX + 114},${frameY - 12} ${frameX + 104},${frameY + 4} ${frameX + 46},${frameY + 4} ${frameX + 34},${frameY + 18}" fill="${cPrimary}"/>
  <rect x="${topBadgeX}" y="${frameY - 19}" width="${topBadgeW}" height="38" rx="4" fill="${cPrimary}"/>
  <text x="${topBadgeX + topBadgeW / 2}" y="${frameY + 7}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="21" letter-spacing="2.2" fill="${cVoid}">${escXml(topBadge)}</text>

  <text x="${CARD_W / 2}" y="148" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="68" letter-spacing="4" fill="#ffffff">${escXml((hero.personality || hero.name).toUpperCase())}</text>
  <text x="${CARD_W / 2}" y="190" text-anchor="middle" font-family="Saira" font-weight="500" font-size="20" letter-spacing="4.5" fill="#9ea8b8">COLLABORATION SWOT // ${escXml(stats.scopeLabel)}</text>

  ${panels}

  <rect x="${yearX - 10}" y="${railY - 3}" width="${barX - yearX + 86}" height="6" fill="${cCardBg}"/>
  <rect x="${yearX}" y="${pillY}" width="${yearW}" height="${pillH}" fill="${cAccent}"/>
  <text x="${yearX + yearW / 2}" y="${railY + 8}" text-anchor="middle" font-family="Saira Condensed" font-weight="700" font-size="26" letter-spacing="1.5" fill="${cVoid}">${escXml(stats.scopeLabel)}</text>
  <rect x="${edX}" y="${pillY}" width="${edW}" height="${pillH}" fill="${cPrimary}"/>
  <text x="${edX + edW / 2}" y="${railY + 7}" text-anchor="middle" font-family="Saira" font-weight="600" font-size="20" letter-spacing="1.8" fill="${cVoid}">${escXml(edText)}</text>
  ${buildBarcodeSvg(hero.seed, barX, pillY + 4, pillH - 8, cPrimary)}

  <rect x="${statsRightX - statsMaskW}" y="${railY - 3}" width="${statsMaskW + 10}" height="6" fill="${cCardBg}"/>
  <text x="${statsRightX}" y="${railY + 7}" text-anchor="end" font-family="Saira" font-weight="500" font-size="${statSize}" letter-spacing="1.6" fill="#dce6f2">${escXml(statsStr)}</text>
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

export function cardPng(stats: WrappedStats, hero: Hero, back = false, swotCard?: Card): Buffer {
  if (back) {
    return rasterizeSvg(buildBackSvg(stats, hero, swotCard));
  }
  const art = portrait(hero);
  const artPng = encodeCroppedArtPng(art, ART_W, ART_H);
  const artDataUri = `data:image/png;base64,${artPng.toString("base64")}`;
  return rasterizeSvg(buildFrontSvg(stats, hero, artDataUri));
}

export function printPng(hero: Hero): Buffer {
  const art = portrait(hero);
  const artPng = encodeCroppedArtPng(art, ART_W, ART_H, 0, 1);
  const artDataUri = `data:image/png;base64,${artPng.toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}"><image href="${artDataUri}" width="${CARD_W}" height="${CARD_H}" preserveAspectRatio="none"/></svg>`;
  return rasterizeSvg(svg);
}

export function saveCard(
  stats: WrappedStats,
  hero: Hero,
  dir = join(homedir(), "Downloads"),
  back: boolean | "art" = false,
  swotCard?: Card,
) {
  mkdirSync(dir, { recursive: true });
  const name = `pi-wrapped-${hero.edition}${back === "art" ? "-art" : back ? "-swot" : ""}.png`;
  const data = back === "art" ? printPng(hero) : cardPng(stats, hero, back, swotCard);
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
