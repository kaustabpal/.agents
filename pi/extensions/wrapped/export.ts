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

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v;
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

function sdfDiamond(px: number, py: number, cx: number, cy: number, rx: number, ry: number): number {
  const nx = Math.abs(px - cx) / rx;
  const ny = Math.abs(py - cy) / ry;
  return (nx + ny - 1) * Math.min(rx, ry) * Math.SQRT1_2;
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

function drawWingedDiamond(
  rgb: Uint8Array,
  cx: number,
  cy: number,
  value: number,
  tag: string,
  wingAxis: "horizontal" | "vertical",
  accent: RGB3,
  highlight: RGB3,
  ink: RGB3,
): void {
  const rx = 74;
  const ry = 76;
  const spanX = wingAxis === "horizontal" ? 154 : 112;
  const spanY = wingAxis === "vertical" ? 154 : 112;
  const x0 = Math.max(0, Math.floor(cx - spanX));
  const x1 = Math.min(CARD_W - 1, Math.ceil(cx + spanX));
  const y0 = Math.max(0, Math.floor(cy - spanY));
  const y1 = Math.min(CARD_H - 1, Math.ceil(cy + spanY));

  for (let y = y0; y <= y1; y++) {
    const rowOff = y * CARD_W * 3;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const o = rowOff + x * 3;

      // Stylized tapered side wings (horizontal for top/bottom, vertical for left/right — echoing reference card)
      let dWing = 1e9;
      if (wingAxis === "horizontal") {
        const ax = Math.abs(dx);
        const wingHalfH = Math.max(0, (1 - smoothstep(42, 134, ax)) * 28);
        const wingShiftY = (ax / 134) * 14; // sleek swept horizontal wings
        if (ax >= 38 && ax <= 136) {
          dWing = Math.abs(dy - wingShiftY) - wingHalfH;
        }
      } else {
        const ay = Math.abs(dy);
        const wingHalfW = Math.max(0, (1 - smoothstep(42, 134, ay)) * 24);
        if (ay >= 38 && ay <= 136) {
          dWing = Math.abs(dx) - wingHalfW;
        }
      }

      const dOuter = sdfDiamond(x, y, cx, cy, rx, ry);
      const dShadow = sdfDiamond(x, y, cx, cy + 8, rx + 7, ry + 7);
      const dFrame = Math.min(dOuter, dWing);

      // Soft ambient drop shadow
      if (dShadow < 26) {
        const sh = (1 - smoothstep(-2, 26, dShadow)) * 0.62;
        blendPx(rgb, o, 2, 4, 10, sh);
      }

      // Wing dark obsidian fill + metallic edge
      if (dWing < 2 && dOuter > -2) {
        const wa = 1 - smoothstep(-1.2, 1.4, dWing);
        const rim = 1 - smoothstep(0, 3.2, Math.abs(dWing));
        blendPx(rgb, o, ink[0] + 10, ink[1] + 14, ink[2] + 24, wa * 0.9);
        blendPx(rgb, o, accent[0], accent[1], accent[2], rim * 0.55);
      }

      // Outer obsidian outline -> metallic bevel -> faceted dark core
      if (dOuter < 5) {
        const outMask = 1 - smoothstep(2.5, 4.8, dOuter);
        blendPx(rgb, o, 4, 7, 15, outMask * 0.96);

        if (dOuter < 1.2) {
          const metalMask = 1 - smoothstep(-0.8, 1.2, dOuter);
          // Metallic top-left to bottom-right sheen gradient (clamped cleanly)
          const sheen = clamp01(0.5 - (dx + dy) / 210);
          const mr = accent[0] * (0.48 - sheen * 0.22) + highlight[0] * (0.52 + sheen * 0.22);
          const mg = accent[1] * (0.48 - sheen * 0.22) + highlight[1] * (0.52 + sheen * 0.22);
          const mb = accent[2] * (0.48 - sheen * 0.22) + highlight[2] * (0.52 + sheen * 0.22);
          blendPx(rgb, o, mr, mg, mb, metalMask);
        }

        const dInner = sdfDiamond(x, y, cx, cy, rx - 11, ry - 11);
        if (dInner < 1.2) {
          const inMask = 1 - smoothstep(-0.8, 1.2, dInner);
          // Subtle inner vertical gradient inside obsidian core
          const gT = clamp01((dy + ry) / (ry * 2));
          const ir = ink[0] + 18 * (1 - gT) + accent[0] * 0.08;
          const ig = ink[1] + 22 * (1 - gT) + accent[1] * 0.08;
          const ib = ink[2] + 34 * (1 - gT) + accent[2] * 0.10;
          blendPx(rgb, o, ir, ig, ib, inMask * 0.96);

          // Crisp hairline inner rim
          const innerRim = 1 - smoothstep(0, 2.2, Math.abs(dInner + 5));
          blendPx(rgb, o, accent[0], accent[1], accent[2], innerRim * 0.45);
        }
      }
      void dFrame;
    }
  }

  // Bold centered stat number + subtle 3-letter attribute tag
  const numStr = String(value);
  const numSize = numStr.length <= 2 ? 44 : 36;
  drawVectorText(rgb, CARD_W, CARD_H, numStr, cx, cy - numSize * 0.56, {
    size: numSize,
    weight: 3.1,
    tracking: 0.05,
    color: highlight,
    align: "center",
    shadow: true,
  });
  drawVectorText(rgb, CARD_W, CARD_H, tag, cx, cy + 25, {
    size: 15,
    weight: 1.45,
    tracking: 0.16,
    color: accent,
    alpha: 0.92,
    align: "center",
  });
}

function drawNameplate(
  rgb: Uint8Array,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  title: string,
  tierColor: RGB3,
  accent: RGB3,
  highlight: RGB3,
  ink: RGB3,
): void {
  const ch = 26;
  const x0 = Math.max(0, Math.floor(cx - hw - 36));
  const x1 = Math.min(CARD_W - 1, Math.ceil(cx + hw + 36));
  const y0 = Math.max(0, Math.floor(cy - hh - 42));
  const y1 = Math.min(CARD_H - 1, Math.ceil(cy + hh + 42));

  for (let y = y0; y <= y1; y++) {
    const rowOff = y * CARD_W * 3;
    for (let x = x0; x <= x1; x++) {
      const o = rowOff + x * 3;
      const d = sdfChamferRect(x, y, cx, cy, hw, hh, ch);
      const dSh = sdfChamferRect(x, y, cx, cy + 10, hw + 4, hh + 4, ch + 2);

      if (dSh < 30) {
        const sh = (1 - smoothstep(-2, 30, dSh)) * 0.68;
        blendPx(rgb, o, 2, 4, 10, sh);
      }
      if (d < 2) {
        const mask = 1 - smoothstep(-1.0, 1.5, d);
        const vT = clamp01((y - (cy - hh)) / (hh * 2));
        const br = ink[0] + 10 * (1 - vT);
        const bg = ink[1] + 14 * (1 - vT);
        const bb = ink[2] + 24 * (1 - vT);
        blendPx(rgb, o, br, bg, bb, mask * 0.88);

        // Glowing metallic hairline frame
        const rim = 1 - smoothstep(0, 2.4, Math.abs(d + 1.2));
        blendPx(rgb, o, accent[0], accent[1], accent[2], rim * 0.85);
        const innerRim = 1 - smoothstep(0, 1.5, Math.abs(d + 7));
        blendPx(rgb, o, highlight[0], highlight[1], highlight[2], innerRim * 0.25);
      }

      // Small top-center tier crest jewel perched on the nameplate (echoing reference emblem!)
      const dGem = sdfDiamond(x, y, cx, cy - hh, 16, 16);
      if (dGem < 4) {
        const gm = 1 - smoothstep(1.5, 3.8, dGem);
        blendPx(rgb, o, 4, 7, 15, gm * 0.95);
        if (dGem < 0.8) {
          const core = 1 - smoothstep(-0.8, 0.8, dGem);
          blendPx(rgb, o, tierColor[0], tierColor[1], tierColor[2], core);
        }
        const dInnerGem = sdfDiamond(x, y, cx, cy - hh, 7, 7);
        if (dInnerGem < 0.8) {
          blendPx(rgb, o, highlight[0], highlight[1], highlight[2], (1 - smoothstep(-0.8, 0.8, dInnerGem)) * 0.85);
        }
      }
    }
  }

  // Auto-fit bold display title inside the nameplate with generous side margin
  let titleSize = 48;
  const maxTextW = hw * 2 - 92;
  while (titleSize > 28 && measureVectorText(title, titleSize, 0.06) > maxTextW) {
    titleSize -= 2;
  }
  drawVectorText(rgb, CARD_W, CARD_H, title, cx, cy - titleSize * 0.42, {
    size: titleSize,
    weight: Math.max(2.6, titleSize * 0.072),
    tracking: 0.06,
    color: highlight,
    align: "center",
    shadow: true,
  });
}

function renderFrontCard(stats: WrappedStats, hero: Hero): Uint8Array {
  const pal = getPalette(hero.palette);
  const rgb = new Uint8Array(CARD_W * CARD_H * 3);
  const art = portrait(hero);
  upsampleArt(art, ART_W, ART_H, CARD_W, CARD_H, rgb);

  const tierColor: RGB3 = hero.tier === "Legendary"
    ? pal.accent
    : hero.tier === "Epic"
      ? pal.secondary
      : hero.tier === "Rare"
        ? pal.primary
        : pal.highlight;

  // Apply subtle diagonal holographic foil sheen, rounded card border, and lower reading gradient.
  const cornerR = 54;
  for (let y = 0; y < CARD_H; y++) {
    const v = y / CARD_H;
    const rowOff = y * CARD_W * 3;
    const bottomVignette = smoothstep(0.62, 0.90, v) * 0.62;
    for (let x = 0; x < CARD_W; x++) {
      const o = rowOff + x * 3;
      const dCard = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - 12, CARD_H / 2 - 12, cornerR);
      if (dCard > 1.5) {
        rgb[o] = 4;
        rgb[o + 1] = 6;
        rgb[o + 2] = 14;
        continue;
      }

      // Subtle foil shimmer sweep
      const diag = (x / CARD_W) * 1.15 + v * 0.65;
      const foil = Math.pow(0.5 + 0.5 * Math.sin(diag * 7.2 + (hero.seed % 17)), 6) * 0.07;
      if (foil > 0.005) {
        blendPx(rgb, o, pal.highlight[0], pal.highlight[1], pal.highlight[2], foil);
      }

      // Soft lower darkening for effortless paragraph legibility
      if (bottomVignette > 0.001) {
        blendPx(rgb, o, pal.void[0], pal.void[1], pal.void[2], bottomVignette);
      }

      // Sleek outer metallic edge + subtle inner collector frame hairline
      if (dCard > -3.5) {
        const edgeA = 1 - smoothstep(-1.0, 1.5, dCard);
        const rimGlow = 1 - smoothstep(0, 3.2, Math.abs(dCard + 1.2));
        blendPx(rgb, o, pal.primary[0], pal.primary[1], pal.primary[2], rimGlow * 0.65);
        if (edgeA < 1) {
          blendPx(rgb, o, 4, 6, 14, 1 - edgeA);
        }
      }
      const dInnerFrame = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - 34, CARD_H / 2 - 34, cornerR - 18);
      if (Math.abs(dInnerFrame) < 1.5) {
        const frameA = (1 - Math.abs(dInnerFrame) / 1.5) * 0.24;
        blendPx(rgb, o, pal.highlight[0], pal.highlight[1], pal.highlight[2], frameA);
      }
    }
  }

  // Floating chamfered archetype nameplate (lower third — matching reference card silhouette)
  drawNameplate(rgb, CARD_W / 2, 976, 405, 58, hero.personality || hero.name, tierColor, pal.primary, pal.highlight, pal.void);

  // Archetype description paragraph right below the nameplate
  const desc = hero.description || hero.tagline;
  const paraLines = wrapVectorText(desc, 790, 27, 0.05, 4);
  const paraStartY = 1074;
  const lineStep = 41;
  for (let i = 0; i < paraLines.length; i++) {
    drawVectorText(rgb, CARD_W, CARD_H, paraLines[i], CARD_W / 2, paraStartY + i * lineStep, {
      size: 27,
      weight: 1.8,
      tracking: 0.05,
      color: pal.highlight,
      alpha: 0.94,
      align: "center",
      shadow: true,
    });
  }

  // Collector micro-footer flanking the bottom diamond (like reference card's set code & imprint)
  const leftMeta = `PI-${stats.scopeLabel} #${hero.edition} · LV.${hero.level}`;
  const rightMeta = `${stats.sessions} SESS · ${stats.activeDays}D · ${hero.tier.toUpperCase()}`;
  drawVectorText(rgb, CARD_W, CARD_H, leftMeta, 72, 1368, {
    size: 18,
    weight: 1.4,
    tracking: 0.07,
    color: pal.highlight,
    alpha: 0.72,
    align: "left",
    shadow: true,
  });
  drawVectorText(rgb, CARD_W, CARD_H, rightMeta, CARD_W - 72, 1368, {
    size: 18,
    weight: 1.4,
    tracking: 0.07,
    color: pal.highlight,
    alpha: 0.72,
    align: "right",
    shadow: true,
  });

  // 4 Winged Diamond Stat Badges (Top: Curiosity, Left: Precision, Right: Articulation, Bottom: Iteration)
  const attrs = hero.attributes;
  const v0 = attrs[0]?.value ?? 0;
  const v1 = attrs[1]?.value ?? 0;
  const v2 = attrs[2]?.value ?? 0;
  const v3 = attrs[3]?.value ?? 0;
  drawWingedDiamond(rgb, CARD_W / 2, 146, v0, "CUR", "horizontal", pal.primary, pal.highlight, pal.void);
  drawWingedDiamond(rgb, 146, 668, v1, "PRC", "vertical", pal.secondary, pal.highlight, pal.void);
  drawWingedDiamond(rgb, CARD_W - 146, 668, v2, "ART", "vertical", pal.accent, pal.highlight, pal.void);
  drawWingedDiamond(rgb, CARD_W / 2, 1372, v3, "ITR", "horizontal", pal.primary, pal.highlight, pal.void);

  return rgb;
}

function renderBackCard(stats: WrappedStats, hero: Hero, swotCard?: Card): Uint8Array {
  const pal = getPalette(hero.palette);
  const rgb = new Uint8Array(CARD_W * CARD_H * 3);
  const card = swotCard ?? behavior(stats).card;

  // Deep matte obsidian back with subtle radial palette glow & rounded metallic frame
  for (let y = 0; y < CARD_H; y++) {
    const v = y / CARD_H;
    const rowOff = y * CARD_W * 3;
    for (let x = 0; x < CARD_W; x++) {
      const u = x / CARD_W;
      const o = rowOff + x * 3;
      const dCard = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - 12, CARD_H / 2 - 12, 54);
      if (dCard > 1.5) {
        rgb[o] = 4; rgb[o + 1] = 6; rgb[o + 2] = 14;
        continue;
      }
      const glow = Math.exp(-Math.hypot((u - 0.5) * 1.4, v - 0.16) * 2.4) * 0.24;
      rgb[o] = pal.void[0] + pal.deep[0] * 0.35 + pal.primary[0] * glow;
      rgb[o + 1] = pal.void[1] + pal.deep[1] * 0.35 + pal.primary[1] * glow;
      rgb[o + 2] = pal.void[2] + pal.deep[2] * 0.35 + pal.primary[2] * glow;

      if (dCard > -3.5) {
        const rimGlow = 1 - smoothstep(0, 3.2, Math.abs(dCard + 1.2));
        blendPx(rgb, o, pal.primary[0], pal.primary[1], pal.primary[2], rimGlow * 0.65);
      }
    }
  }

  // Header
  drawVectorText(rgb, CARD_W, CARD_H, `PI WRAPPED // ${stats.scopeLabel}`, 76, 68, {
    size: 22, weight: 1.7, tracking: 0.12, color: pal.primary, align: "left",
  });
  drawVectorText(rgb, CARD_W, CARD_H, `#${hero.edition}`, CARD_W - 76, 68, {
    size: 22, weight: 1.6, tracking: 0.10, color: pal.highlight, alpha: 0.65, align: "right",
  });
  drawVectorText(rgb, CARD_W, CARD_H, "SWOT", 76, 132, {
    size: 56, weight: 3.6, tracking: 0.10, color: pal.highlight, align: "left",
  });
  drawVectorText(rgb, CARD_W, CARD_H, hero.personality.toUpperCase(), CARD_W - 76, 152, {
    size: 24, weight: 2.0, tracking: 0.08, color: pal.accent, align: "right",
  });
  drawVectorText(rgb, CARD_W, CARD_H, `${hero.sample} SESSIONS · ${stats.prompts.length} PROMPTS`, 76, 206, {
    size: 19, weight: 1.4, tracking: 0.09, color: pal.highlight, alpha: 0.6, align: "left",
  });

  // 4 SWOT Panels
  const colors: RGB3[] = [pal.primary, pal.secondary, pal.accent, pal.highlight];
  for (let i = 0; i < Math.min(4, card.rows.length); i++) {
    const row = card.rows[i];
    const accent = colors[i];
    const py = 276 + i * 282;
    const ph = 250;
    for (let y = py; y < py + ph; y++) {
      const rowOff = y * CARD_W * 3;
      for (let x = 72; x < CARD_W - 72; x++) {
        const o = rowOff + x * 3;
        const d = sdfRoundRect(x, y, CARD_W / 2, py + ph / 2, (CARD_W - 144) / 2, ph / 2, 18);
        if (d < 1) {
          blendPx(rgb, o, pal.deep[0] * 0.9, pal.deep[1] * 0.9, pal.deep[2] * 0.9, 0.72);
          if (x < 80) blendPx(rgb, o, accent[0], accent[1], accent[2], 0.95);
        }
      }
    }
    drawVectorText(rgb, CARD_W, CARD_H, row.label.toUpperCase(), 112, py + 28, {
      size: 26, weight: 2.2, tracking: 0.12, color: accent, align: "left",
    });
    const lines = wrapVectorText(row.text, CARD_W - 224, 24, 0.05, 4);
    for (let j = 0; j < lines.length; j++) {
      drawVectorText(rgb, CARD_W, CARD_H, lines[j], 112, py + 76 + j * 38, {
        size: 24, weight: 1.65, tracking: 0.04, color: pal.highlight, alpha: 0.92, align: "left",
      });
    }
  }

  drawVectorText(
    rgb,
    CARD_W,
    CARD_H,
    hero.aiGenerated ? `SYNTHESIZED WITH ${hero.medium.toUpperCase()}` : "LOCAL PROMPT PATTERNS",
    CARD_W / 2,
    1422,
    { size: 18, weight: 1.4, tracking: 0.10, color: pal.highlight, alpha: 0.55, align: "center" },
  );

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
