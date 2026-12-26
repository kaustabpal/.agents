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

function fillPolygon(rgb: Uint8Array, pts: readonly (readonly [number, number])[], color: RGB3, alpha = 1): void {
  let minX = CARD_W, maxX = 0, minY = CARD_H, maxY = 0;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const x0 = Math.max(0, Math.floor(minX) - 1);
  const x1 = Math.min(CARD_W - 1, Math.ceil(maxX) + 1);
  const y0 = Math.max(0, Math.floor(minY) - 1);
  const y1 = Math.min(CARD_H - 1, Math.ceil(maxY) + 1);
  const n = pts.length;

  // 2x2 subpixel supersampling for razor-sharp anti-aliased diagonal polygon edges
  const offsets = [0.25, 0.75];
  for (let y = y0; y <= y1; y++) {
    const rowOff = y * CARD_W * 3;
    for (let x = x0; x <= x1; x++) {
      let hits = 0;
      for (const oy of offsets) {
        const sy = y + oy;
        for (const ox of offsets) {
          const sx = x + ox;
          let inside = false;
          for (let i = 0, j = n - 1; i < n; j = i++) {
            const xi = pts[i][0], yi = pts[i][1];
            const xj = pts[j][0], yj = pts[j][1];
            if ((yi > sy) !== (yj > sy) && sx < ((xj - xi) * (sy - yi)) / (yj - yi) + xi) {
              inside = !inside;
            }
          }
          if (inside) hits++;
        }
      }
      if (hits > 0) {
        blendPx(rgb, rowOff + x * 3, color[0], color[1], color[2], (hits / 4) * alpha);
      }
    }
  }
}

function fillRect(rgb: Uint8Array, x: number, y: number, w: number, h: number, color: RGB3, alpha = 1): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(CARD_W, Math.ceil(x + w));
  const y1 = Math.min(CARD_H, Math.ceil(y + h));
  for (let py = y0; py < y1; py++) {
    const rowOff = py * CARD_W * 3;
    for (let px = x0; px < x1; px++) {
      blendPx(rgb, rowOff + px * 3, color[0], color[1], color[2], alpha);
    }
  }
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

function drawCyberReticle(rgb: Uint8Array, cx: number, cy: number, size: number, color: RGB3, alpha = 0.85): void {
  const h = size / 2;
  const arm = size * 0.32;
  const t = 3;
  // Four corner L-brackets + tiny center square (echoing Cyberpunk TCG bottom emblem)
  fillRect(rgb, cx - h, cy - h, arm, t, color, alpha);
  fillRect(rgb, cx - h, cy - h, t, arm, color, alpha);
  fillRect(rgb, cx + h - arm, cy - h, arm, t, color, alpha);
  fillRect(rgb, cx + h - t, cy - h, t, arm, color, alpha);
  fillRect(rgb, cx - h, cy + h - t, arm, t, color, alpha);
  fillRect(rgb, cx - h, cy + h - arm, t, arm, color, alpha);
  fillRect(rgb, cx + h - arm, cy + h - t, arm, t, color, alpha);
  fillRect(rgb, cx + h - t, cy + h - arm, t, arm, color, alpha);
  fillRect(rgb, cx - 4, cy - 4, 8, 8, color, alpha * 0.9);
}

function renderFrontCard(stats: WrappedStats, hero: Hero): Uint8Array {
  const pal = getPalette(hero.palette);
  const rgb = new Uint8Array(CARD_W * CARD_H * 3);
  const art = portrait(hero);
  upsampleArt(art, ART_W, ART_H, CARD_W, CARD_H, rgb);

  // Full-bleed edge-to-edge card silhouette + soft top & lower reading scrims (Cyberpunk TCG style!)
  const outerR = 54;
  for (let y = 0; y < CARD_H; y++) {
    const v = y / CARD_H;
    const rowOff = y * CARD_W * 3;
    const topScrim = (1 - smoothstep(0.0, 0.24, v)) * 0.62;
    const botScrim = smoothstep(0.64, 0.94, v) * 0.78;
    for (let x = 0; x < CARD_W; x++) {
      const o = rowOff + x * 3;
      const dOuter = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - 8, CARD_H / 2 - 8, outerR);
      if (dOuter > 1.5) {
        rgb[o] = 4;
        rgb[o + 1] = 6;
        rgb[o + 2] = 14;
        continue;
      }

      // Subtle holographic foil sweep
      const diag = (x / CARD_W) * 1.15 + v * 0.65;
      const foil = Math.pow(0.5 + 0.5 * Math.sin(diag * 7.2 + (hero.seed % 17)), 6) * 0.06;
      if (foil > 0.005) {
        blendPx(rgb, o, pal.highlight[0], pal.highlight[1], pal.highlight[2], foil);
      }
      if (topScrim > 0.001) {
        blendPx(rgb, o, pal.void[0], pal.void[1], pal.void[2], topScrim);
      }
      if (botScrim > 0.001) {
        blendPx(rgb, o, pal.void[0], pal.void[1], pal.void[2], botScrim);
      }
      if (dOuter > -2.5) {
        const rimGlow = 1 - smoothstep(0, 2.5, Math.abs(dOuter + 0.8));
        blendPx(rgb, o, pal.primary[0], pal.primary[1], pal.primary[2], rimGlow * 0.45);
        const edgeA = 1 - smoothstep(-0.8, 1.5, dOuter);
        if (edgeA < 1) blendPx(rgb, o, 4, 6, 14, 1 - edgeA);
      }
    }
  }

  // --- TOP CYBERPUNK TCG HUD RAIL ---
  // Thick stepped 45-degree chamfered corner bracket on top-left (echoing Rebecca & Lucyna cards!)
  fillPolygon(rgb, [
    [54, 244], [54, 152], [154, 52], [296, 52],
    [282, 68], [162, 68], [72, 158], [72, 226],
  ], pal.primary, 0.96);

  // Connecting top hairline extending across to top-right badge
  fillRect(rgb, 286, 58, 520, 4, pal.primary, 0.82);

  // Top-right solid trapezoidal badge ("PI WRAPPED · 2026" — echoing "LEGEND" tab!)
  const badgeText = `PI WRAPPED · ${stats.scopeLabel}`;
  const badgeW = Math.max(250, measureVectorText(badgeText, 21, 0.09, 0.92) + 56);
  const bx1 = CARD_W - 46;
  const bx0 = bx1 - badgeW;
  fillPolygon(rgb, [
    [bx0 + 18, 44], [bx1 - 16, 44], [bx1, 60],
    [bx1, 84], [bx0, 84], [bx0, 62],
  ], pal.primary, 0.96);
  drawVectorText(rgb, CARD_W, CARD_H, badgeText, (bx0 + bx1) / 2, 55, {
    size: 21,
    weight: 2.0,
    tracking: 0.09,
    scaleX: 0.92,
    color: pal.void,
    align: "center",
  });

  // Subtle vertical right-edge HUD rail with stepped cyber notch
  fillRect(rgb, CARD_W - 48, 102, 3, 290, pal.primary, 0.34);
  fillPolygon(rgb, [
    [CARD_W - 48, 392], [CARD_W - 38, 404], [CARD_W - 38, 590], [CARD_W - 48, 602],
    [CARD_W - 45, 602], [CARD_W - 35, 590], [CARD_W - 35, 404], [CARD_W - 45, 392],
  ], pal.primary, 0.34);
  fillRect(rgb, CARD_W - 48, 602, 3, 748, pal.primary, 0.22);

  // Subtle vertical left-edge HUD rail below the top-left bracket
  fillRect(rgb, 56, 260, 3, 1018, pal.primary, 0.24);

  // --- HUGE BOLD CONDENSED UPPERCASE ENGINEERING ARCHETYPE TITLE (like LUCYNA KUSHINADA / REBECCA!) ---
  const title = (hero.personality || hero.name).toUpperCase();
  let titleSize = 90;
  const titleScaleX = 0.80;
  const maxTitleW = CARD_W - 196;
  while (titleSize > 48 && measureVectorText(title, titleSize, 0.07, titleScaleX) > maxTitleW) {
    titleSize -= 3;
  }
  drawVectorText(rgb, CARD_W, CARD_H, title, CARD_W / 2, 118, {
    size: titleSize,
    weight: Math.max(4.4, titleSize * 0.078),
    tracking: 0.07,
    scaleX: titleScaleX,
    color: [252, 254, 255],
    align: "center",
    shadow: true,
  });

  // Clean understated technical subtitle right beneath the title
  const subLabel = `ENGINEERING ARCHETYPE // ${stats.scopeLabel}`;
  drawVectorText(rgb, CARD_W, CARD_H, subLabel, CARD_W / 2, 126 + titleSize * 1.04, {
    size: 22,
    weight: 1.5,
    tracking: 0.16,
    scaleX: 0.92,
    color: pal.highlight,
    alpha: 0.78,
    align: "center",
    shadow: true,
  });

  // --- LOWER-LEFT EDITORIAL DESCRIPTION BLOCK (echoing "OVERCLOCKING" + text on Lucyna!) ---
  const descLeft = 86;
  const descMaxW = CARD_W - 172;
  const desc = hero.description || hero.tagline;
  const paraLines = wrapVectorText(desc, descMaxW, 31, 0.046, 4, 0.96);
  const paraLineStep = 47;
  const paraBlockH = Math.max(1, paraLines.length) * paraLineStep;
  const paraTopY = 1316 - paraBlockH;

  // Compact chamfered dark pill tag with glowing accent stripe ("PROFILE")
  const tagY = paraTopY - 56;
  const tagText = "PROFILE";
  const tagW = measureVectorText(tagText, 20, 0.14, 0.92) + 46;
  fillPolygon(rgb, [
    [descLeft, tagY], [descLeft + tagW - 14, tagY], [descLeft + tagW, tagY + 14],
    [descLeft + tagW, tagY + 38], [descLeft, tagY + 38],
  ], pal.void, 0.88);
  fillRect(rgb, descLeft, tagY, 7, 38, pal.primary, 0.98);
  // Subtle top/bottom hairline on tag
  fillRect(rgb, descLeft + 7, tagY, tagW - 21, 2, pal.primary, 0.55);
  fillRect(rgb, descLeft + 7, tagY + 36, tagW - 7, 2, pal.primary, 0.35);
  drawVectorText(rgb, CARD_W, CARD_H, tagText, descLeft + 22, tagY + 11, {
    size: 20,
    weight: 1.8,
    tracking: 0.14,
    scaleX: 0.92,
    color: pal.primary,
    align: "left",
  });

  // Clean left-aligned archetype paragraph floating over the dark-scrimmed lower art
  for (let i = 0; i < paraLines.length; i++) {
    drawVectorText(rgb, CARD_W, CARD_H, paraLines[i], descLeft, paraTopY + i * paraLineStep, {
      size: 31,
      weight: 2.0,
      tracking: 0.046,
      scaleX: 0.96,
      color: [248, 252, 255],
      alpha: 0.96,
      align: "left",
      shadow: true,
    });
  }

  // --- BOTTOM CYBERPUNK TCG COLLECTOR STRIP (echoing N001 / WEIRDCO + barcode + reticle + imprint!) ---
  // Bottom-left angled accent slash tab ("2026")
  const footY = 1384;
  fillPolygon(rgb, [
    [54, footY - 12], [128, footY - 12], [164, footY + 42], [90, footY + 42],
  ], pal.accent, 0.98);
  drawVectorText(rgb, CARD_W, CARD_H, stats.scopeLabel, 108, footY + 6, {
    size: 22,
    weight: 2.2,
    tracking: 0.06,
    scaleX: 0.86,
    color: pal.void,
    align: "center",
  });

  // Chamfered edition serial ribbon right beside the slash tab ("#EDITION")
  const edText = `#${hero.edition}`;
  const edW = Math.max(158, measureVectorText(edText, 19, 0.10, 0.92) + 40);
  const edX0 = 148;
  const edX1 = edX0 + edW;
  fillPolygon(rgb, [
    [edX0, footY - 2], [edX1 - 14, footY - 2], [edX1, footY + 12],
    [edX1, footY + 26], [edX0 + 18, footY + 26],
  ], pal.primary, 0.95);
  drawVectorText(rgb, CARD_W, CARD_H, edText, (edX0 + edX1) / 2 + 4, footY + 4, {
    size: 19,
    weight: 1.9,
    tracking: 0.10,
    scaleX: 0.92,
    color: pal.void,
    align: "center",
  });

  // Crisp micro barcode ticks directly under the edition ribbon (seeded deterministically!)
  for (let i = 0; i < 24; i++) {
    const bit = ((hero.seed >>> (i % 30)) ^ (i * 7)) & 3;
    const bw = bit === 0 ? 4 : bit === 1 ? 2 : 3;
    const bx = edX0 + 20 + i * 6;
    if (bx + bw < edX1 - 4) {
      fillRect(rgb, bx, footY + 31, bw, 11, pal.primary, bit === 2 ? 0.45 : 0.85);
    }
  }

  // Bottom-center cyber reticle glyph
  drawCyberReticle(rgb, CARD_W * 0.42, footY + 16, 28, pal.primary, 0.82);

  // Bottom-right real session stats cleanly set on the bottom border line
  const statsStr = formatBorderStats(stats);
  let statSize = 19;
  const maxStatW = CARD_W - (CARD_W * 0.46) - 52;
  while (statSize > 13 && measureVectorText(statsStr, statSize, 0.08, 0.92) > maxStatW) {
    statSize -= 1;
  }
  drawVectorText(rgb, CARD_W, CARD_H, statsStr, CARD_W - 54, footY + 8, {
    size: statSize,
    weight: 1.65,
    tracking: 0.08,
    scaleX: 0.92,
    color: pal.highlight,
    alpha: 0.88,
    align: "right",
    shadow: true,
  });

  return rgb;
}

function renderBackCard(stats: WrappedStats, hero: Hero, swotCard?: Card): Uint8Array {
  const pal = getPalette(hero.palette);
  const rgb = new Uint8Array(CARD_W * CARD_H * 3);
  const card = swotCard ?? behavior(stats).card;

  for (let y = 0; y < CARD_H; y++) {
    const v = y / CARD_H;
    const rowOff = y * CARD_W * 3;
    for (let x = 0; x < CARD_W; x++) {
      const u = x / CARD_W;
      const o = rowOff + x * 3;
      const dOuter = sdfRoundRect(x, y, CARD_W / 2, CARD_H / 2, CARD_W / 2 - 8, CARD_H / 2 - 8, 54);
      if (dOuter > 1.5) {
        rgb[o] = 4; rgb[o + 1] = 6; rgb[o + 2] = 14;
        continue;
      }
      const glow = Math.exp(-Math.hypot((u - 0.5) * 1.4, v - 0.16) * 2.4) * 0.24;
      rgb[o] = clampByte(pal.void[0] + pal.deep[0] * 0.35 + pal.primary[0] * glow);
      rgb[o + 1] = clampByte(pal.void[1] + pal.deep[1] * 0.35 + pal.primary[1] * glow);
      rgb[o + 2] = clampByte(pal.void[2] + pal.deep[2] * 0.35 + pal.primary[2] * glow);

      if (dOuter > -2.5) {
        const rimGlow = 1 - smoothstep(0, 2.5, Math.abs(dOuter + 0.8));
        blendPx(rgb, o, pal.primary[0], pal.primary[1], pal.primary[2], rimGlow * 0.45);
      }
    }
  }

  // Matching top Cyberpunk HUD rail
  fillPolygon(rgb, [
    [54, 146], [54, 112], [114, 52], [296, 52],
    [282, 66], [122, 66], [68, 120], [68, 146],
  ], pal.primary, 0.95);
  fillRect(rgb, 286, 58, 520, 4, pal.primary, 0.78);
  const badgeText = `SWOT // ${stats.scopeLabel}`;
  const badgeW = Math.max(220, measureVectorText(badgeText, 21, 0.09, 0.92) + 52);
  const bx1 = CARD_W - 46;
  const bx0 = bx1 - badgeW;
  fillPolygon(rgb, [
    [bx0 + 18, 44], [bx1 - 16, 44], [bx1, 60],
    [bx1, 84], [bx0, 84], [bx0, 62],
  ], pal.primary, 0.95);
  drawVectorText(rgb, CARD_W, CARD_H, badgeText, (bx0 + bx1) / 2, 55, {
    size: 21, weight: 2.0, tracking: 0.09, scaleX: 0.92, color: pal.void, align: "center",
  });

  drawVectorText(rgb, CARD_W, CARD_H, (hero.personality || hero.name).toUpperCase(), 80, 124, {
    size: 54, weight: 3.4, tracking: 0.07, scaleX: 0.82, color: pal.highlight, align: "left",
  });

  const colors: RGB3[] = [pal.primary, pal.secondary, pal.accent, pal.highlight];
  for (let i = 0; i < Math.min(4, card.rows.length); i++) {
    const row = card.rows[i];
    const accent = colors[i];
    const py = 224 + i * 282;
    const ph = 250;
    fillPolygon(rgb, [
      [74, py], [CARD_W - 96, py], [CARD_W - 74, py + 22],
      [CARD_W - 74, py + ph], [74, py + ph],
    ], pal.deep, 0.72);
    fillRect(rgb, 74, py, 8, ph, accent, 0.95);
    drawVectorText(rgb, CARD_W, CARD_H, row.label.toUpperCase(), 112, py + 26, {
      size: 26, weight: 2.2, tracking: 0.12, color: accent, align: "left",
    });
    const lines = wrapVectorText(row.text, CARD_W - 224, 25, 0.048, 4, 0.96);
    for (let j = 0; j < lines.length; j++) {
      drawVectorText(rgb, CARD_W, CARD_H, lines[j], 112, py + 76 + j * 39, {
        size: 25, weight: 1.7, tracking: 0.045, scaleX: 0.96, color: pal.highlight, alpha: 0.93, align: "left",
      });
    }
  }

  // Matching bottom collector strip
  const footY = 1384;
  fillPolygon(rgb, [
    [54, footY - 12], [128, footY - 12], [164, footY + 42], [90, footY + 42],
  ], pal.accent, 0.98);
  drawVectorText(rgb, CARD_W, CARD_H, stats.scopeLabel, 108, footY + 6, {
    size: 22, weight: 2.2, tracking: 0.06, scaleX: 0.86, color: pal.void, align: "center",
  });
  const edText = `#${hero.edition}`;
  const edW = Math.max(158, measureVectorText(edText, 19, 0.10, 0.92) + 40);
  const edX0 = 148;
  const edX1 = edX0 + edW;
  fillPolygon(rgb, [
    [edX0, footY - 2], [edX1 - 14, footY - 2], [edX1, footY + 12],
    [edX1, footY + 26], [edX0 + 18, footY + 26],
  ], pal.primary, 0.95);
  drawVectorText(rgb, CARD_W, CARD_H, edText, (edX0 + edX1) / 2 + 4, footY + 4, {
    size: 19, weight: 1.9, tracking: 0.10, scaleX: 0.92, color: pal.void, align: "center",
  });
  const statsStr = formatBorderStats(stats);
  let statSize = 19;
  const maxStatW = CARD_W - (CARD_W * 0.44) - 52;
  while (statSize > 13 && measureVectorText(statsStr, statSize, 0.08, 0.92) > maxStatW) statSize -= 1;
  drawVectorText(rgb, CARD_W, CARD_H, statsStr, CARD_W - 54, footY + 8, {
    size: statSize, weight: 1.65, tracking: 0.08, scaleX: 0.92, color: pal.highlight, alpha: 0.88, align: "right",
  });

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
