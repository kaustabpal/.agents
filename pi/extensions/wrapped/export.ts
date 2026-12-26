import { crc32, deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { getPalette, type RGB3 } from "./avatar.js";
import { behavior } from "./behavior.js";
import { drawVectorText, measureVectorText, wrapVectorText } from "./font.js";
import { H as ART_H, portrait, W as ART_W } from "./portrait.js";
import type { Card, Hero, WrappedStats } from "./types.js";

const CARD_W = 1080;
const CARD_H = 1500;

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

function chunk(name: string, data: Buffer) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(name, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, -4)), 8 + data.length);
  return out;
}

function encodeRgbPng(width: number, height: number, rgb: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const raw = Buffer.alloc(height * (width * 3 + 1));
  const rowBytes = width * 3;
  for (let y = 0; y < height; y++) {
    const dst = y * (rowBytes + 1);
    raw[dst] = 0;
    raw.set(rgb.subarray(y * rowBytes, (y + 1) * rowBytes), dst + 1);
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function blendPx(buf: Uint8Array, o: number, r: number, g: number, b: number, a: number): void {
  if (a <= 0) return;
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  if (a >= 1) {
    buf[o] = cr;
    buf[o + 1] = cg;
    buf[o + 2] = cb;
    return;
  }
  const inv = 1 - a;
  buf[o] = clampByte(buf[o] * inv + cr * a);
  buf[o + 1] = clampByte(buf[o + 1] * inv + cg * a);
  buf[o + 2] = clampByte(buf[o + 2] * inv + cb * a);
}

function sdfRoundRect(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdfChamferRect(px: number, py: number, cx: number, cy: number, hw: number, hh: number, ch: number): number {
  const ax = Math.abs(px - cx);
  const ay = Math.abs(py - cy);
  const dBox = Math.max(ax - hw, ay - hh);
  const dCut = (ax + ay - (hw + hh - ch)) * Math.SQRT1_2;
  return Math.max(dBox, dCut);
}

function upsampleArt(art: Uint32Array, srcW: number, srcH: number, dstW: number, dstH: number, rgb: Uint8Array): void {
  const xRatio = (srcW - 1) / Math.max(1, dstW - 1);
  const yRatio = (srcH - 1) / Math.max(1, dstH - 1);
  for (let y = 0; y < dstH; y++) {
    const sy = y * yRatio;
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const outRow = y * dstW * 3;
    for (let x = 0; x < dstW; x++) {
      const sx = x * xRatio;
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const fx = sx - x0;

      const c00 = art[row0 + x0];
      const c10 = art[row0 + x1];
      const c01 = art[row1 + x0];
      const c11 = art[row1 + x1];

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const o = outRow + x * 3;
      rgb[o] = ((c00 >> 16) & 255) * w00 + ((c10 >> 16) & 255) * w10 + ((c01 >> 16) & 255) * w01 + ((c11 >> 16) & 255) * w11;
      rgb[o + 1] = ((c00 >> 8) & 255) * w00 + ((c10 >> 8) & 255) * w10 + ((c01 >> 8) & 255) * w01 + ((c11 >> 8) & 255) * w11;
      rgb[o + 2] = (c00 & 255) * w00 + (c10 & 255) * w10 + (c01 & 255) * w01 + (c11 & 255) * w11;
    }
  }
}

function drawNameplate(
  rgb: Uint8Array,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  title: string,
  accent: RGB3,
  highlight: RGB3,
  ink: RGB3,
): void {
  const ch = 26;
  const x0 = Math.max(0, Math.floor(cx - hw - 36));
  const x1 = Math.min(CARD_W - 1, Math.ceil(cx + hw + 36));
  const y0 = Math.max(0, Math.floor(cy - hh - 36));
  const y1 = Math.min(CARD_H - 1, Math.ceil(cy + hh + 36));

  for (let y = y0; y <= y1; y++) {
    const rowOff = y * CARD_W * 3;
    for (let x = x0; x <= x1; x++) {
      const o = rowOff + x * 3;
      const d = sdfChamferRect(x, y, cx, cy, hw, hh, ch);
      const dSh = sdfChamferRect(x, y, cx, cy + 12, hw + 5, hh + 5, ch + 2);

      if (dSh < 32) {
        const sh = (1 - smoothstep(-2, 32, dSh)) * 0.72;
        blendPx(rgb, o, 2, 4, 10, sh);
      }
      if (d < 2) {
        const mask = 1 - smoothstep(-1.0, 1.5, d);
        const vT = clamp01((y - (cy - hh)) / (hh * 2));
        const br = ink[0] + 10 * (1 - vT);
        const bg = ink[1] + 14 * (1 - vT);
        const bb = ink[2] + 24 * (1 - vT);
        blendPx(rgb, o, br, bg, bb, mask * 0.88);

        const rim = 1 - smoothstep(0, 2.5, Math.abs(d + 1.2));
        blendPx(rgb, o, accent[0], accent[1], accent[2], rim * 0.88);
        const innerRim = 1 - smoothstep(0, 1.5, Math.abs(d + 7));
        blendPx(rgb, o, highlight[0], highlight[1], highlight[2], innerRim * 0.25);
      }
    }
  }

  // Big, bold, auto-fit engineering archetype title
  let titleSize = 64;
  const maxTextW = hw * 2 - 96;
  while (titleSize > 34 && measureVectorText(title, titleSize, 0.055) > maxTextW) {
    titleSize -= 2;
  }
  drawVectorText(rgb, CARD_W, CARD_H, title, cx, cy - titleSize * 0.42, {
    size: titleSize,
    weight: Math.max(3.2, titleSize * 0.072),
    tracking: 0.055,
    color: highlight,
    align: "center",
    shadow: true,
  });
}

function drawBorderRailPill(
  rgb: Uint8Array,
  cx: number,
  cy: number,
  text: string,
  size: number,
  tracking: number,
  textColor: RGB3,
  ink: RGB3,
  accent: RGB3,
  alpha = 0.95,
): void {
  const tw = measureVectorText(text, size, tracking);
  const hw = tw / 2 + 22;
  const hh = size * 0.68;
  const x0 = Math.max(0, Math.floor(cx - hw - 4));
  const x1 = Math.min(CARD_W - 1, Math.ceil(cx + hw + 4));
  const y0 = Math.max(0, Math.floor(cy - hh - 4));
  const y1 = Math.min(CARD_H - 1, Math.ceil(cy + hh + 4));

  for (let y = y0; y <= y1; y++) {
    const rowOff = y * CARD_W * 3;
    for (let x = x0; x <= x1; x++) {
      const o = rowOff + x * 3;
      const d = sdfRoundRect(x, y, cx, cy, hw, hh, hh);
      if (d < 1.5) {
        const mask = 1 - smoothstep(-0.8, 1.2, d);
        blendPx(rgb, o, ink[0] + 2, ink[1] + 4, ink[2] + 10, mask * 0.96);
        const rim = 1 - smoothstep(0, 1.8, Math.abs(d + 0.5));
        blendPx(rgb, o, accent[0], accent[1], accent[2], rim * 0.52);
      }
    }
  }

  drawVectorText(rgb, CARD_W, CARD_H, text, cx, cy - size * 0.41, {
    size,
    weight: Math.max(1.5, size * 0.075),
    tracking,
    color: textColor,
    alpha,
    align: "center",
  });
}

function renderFrontCard(stats: WrappedStats, hero: Hero): Uint8Array {
  const pal = getPalette(hero.palette);
  const rgb = new Uint8Array(CARD_W * CARD_H * 3);
  const art = portrait(hero);
  upsampleArt(art, ART_W, ART_H, CARD_W, CARD_H, rgb);

  // Outer card frame border + full-bleed art interior + bottom vignette for paragraph legibility.
  const outerR = 54;
  const railInset = 36;
  const railR = 36;

  for (let y = 0; y < CARD_H; y++) {
    const v = y / CARD_H;
    const rowOff = y * CARD_W * 3;
    const bottomVignette = smoothstep(0.64, 0.92, v) * 0.72;
    for (let x = 0; x < CARD_W; x++) {
      const o = rowOff + x * 3;
      const dOuter = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - 10, CARD_H / 2 - 10, outerR);
      if (dOuter > 1.5) {
        rgb[o] = 4;
        rgb[o + 1] = 6;
        rgb[o + 2] = 14;
        continue;
      }

      // Subtle dark outer collector frame between card edge and inner border rail
      const dRail = sdfRoundRect(
        x,
        y,
        CARD_W / 2,
        CARD_H / 2,
        CARD_W / 2 - railInset,
        CARD_H / 2 - railInset,
        railR,
      );
      if (dRail > 0) {
        const matMask = smoothstep(-0.8, 1.2, dRail);
        blendPx(rgb, o, pal.void[0], pal.void[1], pal.void[2], matMask * 0.88);
      } else {
        // Subtle foil shimmer sweep across artwork
        const diag = (x / CARD_W) * 1.15 + v * 0.65;
        const foil = Math.pow(0.5 + 0.5 * Math.sin(diag * 7.2 + (hero.seed % 17)), 6) * 0.065;
        if (foil > 0.005) {
          blendPx(rgb, o, pal.highlight[0], pal.highlight[1], pal.highlight[2], foil);
        }
        // Soft lower darkening for clean text contrast
        if (bottomVignette > 0.001) {
          blendPx(rgb, o, pal.void[0], pal.void[1], pal.void[2], bottomVignette);
        }
      }

      // Crisp glowing collector border rail
      if (Math.abs(dRail) < 2.6) {
        const railA = 1 - smoothstep(0.8, 2.6, Math.abs(dRail));
        blendPx(rgb, o, pal.primary[0], pal.primary[1], pal.primary[2], railA * 0.85);
      }
      // Subtle outer card edge highlight
      if (dOuter > -2.5) {
        const rimGlow = 1 - smoothstep(0, 2.5, Math.abs(dOuter + 0.8));
        blendPx(rgb, o, pal.highlight[0], pal.highlight[1], pal.highlight[2], rimGlow * 0.3);
        const edgeA = 1 - smoothstep(-0.8, 1.5, dOuter);
        if (edgeA < 1) blendPx(rgb, o, 4, 6, 14, 1 - edgeA);
      }
    }
  }

  // Border rail labels: top left/right identity + bottom real session stats
  const topLeft = `PI WRAPPED · ${stats.scopeLabel}`;
  const topRight = `#${hero.edition}`;
  const bottomStats = formatBorderStats(stats);

  const tlW = measureVectorText(topLeft, 20, 0.10);
  const trW = measureVectorText(topRight, 20, 0.10);
  drawBorderRailPill(rgb, 88 + tlW / 2, railInset, topLeft, 20, 0.10, pal.highlight, pal.void, pal.primary, 0.95);
  drawBorderRailPill(rgb, CARD_W - 88 - trW / 2, railInset, topRight, 20, 0.10, pal.primary, pal.void, pal.primary, 0.92);

  let statSize = 20;
  while (statSize > 14 && measureVectorText(bottomStats, statSize, 0.09) > CARD_W - 220) {
    statSize -= 1;
  }
  drawBorderRailPill(rgb, CARD_W / 2, CARD_H - railInset, bottomStats, statSize, 0.09, pal.highlight, pal.void, pal.primary, 0.92);

  // Big bold Engineering Archetype Nameplate (unobstructed art sits grandly above y = 960!)
  drawNameplate(rgb, CARD_W / 2, 1026, 444, 68, hero.personality || hero.name, pal.primary, pal.highlight, pal.void);

  // Clean, readable archetype description paragraph directly below the title
  const desc = hero.description || hero.tagline;
  const paraLines = wrapVectorText(desc, 840, 30, 0.048, 4);
  const paraStartY = 1138;
  const lineStep = 46;
  for (let i = 0; i < paraLines.length; i++) {
    drawVectorText(rgb, CARD_W, CARD_H, paraLines[i], CARD_W / 2, paraStartY + i * lineStep, {
      size: 30,
      weight: 1.95,
      tracking: 0.048,
      color: pal.highlight,
      alpha: 0.95,
      align: "center",
      shadow: true,
    });
  }

  return rgb;
}

function renderBackCard(stats: WrappedStats, hero: Hero, swotCard?: Card): Uint8Array {
  const pal = getPalette(hero.palette);
  const rgb = new Uint8Array(CARD_W * CARD_H * 3);
  const card = swotCard ?? behavior(stats).card;

  const railInset = 36;
  for (let y = 0; y < CARD_H; y++) {
    const v = y / CARD_H;
    const rowOff = y * CARD_W * 3;
    for (let x = 0; x < CARD_W; x++) {
      const u = x / CARD_W;
      const o = rowOff + x * 3;
      const dOuter = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - 10, CARD_H / 2 - 10, 54);
      if (dOuter > 1.5) {
        rgb[o] = 4; rgb[o + 1] = 6; rgb[o + 2] = 14;
        continue;
      }
      const glow = Math.exp(-Math.hypot((u - 0.5) * 1.4, v - 0.16) * 2.4) * 0.24;
      rgb[o] = clampByte(pal.void[0] + pal.deep[0] * 0.35 + pal.primary[0] * glow);
      rgb[o + 1] = clampByte(pal.void[1] + pal.deep[1] * 0.35 + pal.primary[1] * glow);
      rgb[o + 2] = clampByte(pal.void[2] + pal.deep[2] * 0.35 + pal.primary[2] * glow);

      const dRail = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - railInset, CARD_H / 2 - railInset, 36);
      if (Math.abs(dRail) < 2.6) {
        const railA = 1 - smoothstep(0.8, 2.6, Math.abs(dRail));
        blendPx(rgb, o, pal.primary[0], pal.primary[1], pal.primary[2], railA * 0.85);
      }
    }
  }

  // Border rail pills matching front card
  const topLeft = `PI WRAPPED · ${stats.scopeLabel}`;
  const topRight = `#${hero.edition}`;
  const bottomStats = formatBorderStats(stats);
  const tlW = measureVectorText(topLeft, 20, 0.10);
  const trW = measureVectorText(topRight, 20, 0.10);
  drawBorderRailPill(rgb, 88 + tlW / 2, railInset, topLeft, 20, 0.10, pal.highlight, pal.void, pal.primary, 0.95);
  drawBorderRailPill(rgb, CARD_W - 88 - trW / 2, railInset, topRight, 20, 0.10, pal.primary, pal.void, pal.primary, 0.92);
  let statSize = 20;
  while (statSize > 14 && measureVectorText(bottomStats, statSize, 0.09) > CARD_W - 220) statSize -= 1;
  drawBorderRailPill(rgb, CARD_W / 2, CARD_H - railInset, bottomStats, statSize, 0.09, pal.highlight, pal.void, pal.primary, 0.92);

  drawVectorText(rgb, CARD_W, CARD_H, "SWOT", 80, 118, {
    size: 56, weight: 3.6, tracking: 0.10, color: pal.highlight, align: "left",
  });
  drawVectorText(rgb, CARD_W, CARD_H, (hero.personality || hero.name).toUpperCase(), CARD_W - 80, 140, {
    size: 24, weight: 2.0, tracking: 0.08, color: pal.accent, align: "right",
  });

  const colors: RGB3[] = [pal.primary, pal.secondary, pal.accent, pal.highlight];
  for (let i = 0; i < Math.min(4, card.rows.length); i++) {
    const row = card.rows[i];
    const accent = colors[i];
    const py = 232 + i * 288;
    const ph = 256;
    for (let y = py; y < py + ph; y++) {
      const rowOff = y * CARD_W * 3;
      for (let x = 76; x < CARD_W - 76; x++) {
        const o = rowOff + x * 3;
        const d = sdfRoundRect(x, y, CARD_W / 2, py + ph / 2, (CARD_W - 152) / 2, ph / 2, 18);
        if (d < 1) {
          blendPx(rgb, o, pal.deep[0] * 0.9, pal.deep[1] * 0.9, pal.deep[2] * 0.9, 0.72);
          if (x < 84) blendPx(rgb, o, accent[0], accent[1], accent[2], 0.95);
        }
      }
    }
    drawVectorText(rgb, CARD_W, CARD_H, row.label.toUpperCase(), 116, py + 28, {
      size: 26, weight: 2.2, tracking: 0.12, color: accent, align: "left",
    });
    const lines = wrapVectorText(row.text, CARD_W - 232, 25, 0.048, 4);
    for (let j = 0; j < lines.length; j++) {
      drawVectorText(rgb, CARD_W, CARD_H, lines[j], 116, py + 78 + j * 39, {
        size: 25, weight: 1.7, tracking: 0.045, color: pal.highlight, alpha: 0.93, align: "left",
      });
    }
  }

  return rgb;
}

export function cardPng(stats: WrappedStats, hero: Hero, back = false, swotCard?: Card): Buffer {
  const rgb = back ? renderBackCard(stats, hero, swotCard) : renderFrontCard(stats, hero);
  return encodeRgbPng(CARD_W, CARD_H, rgb);
}

export function printPng(hero: Hero): Buffer {
  const art = portrait(hero);
  const rgb = new Uint8Array(CARD_W * CARD_H * 3);
  upsampleArt(art, ART_W, ART_H, CARD_W, CARD_H, rgb);
  return encodeRgbPng(CARD_W, CARD_H, rgb);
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
