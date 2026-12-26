import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import gifenc from "gifenc";
import { getPalette } from "./avatar.js";
import { buildSpreadSvg, CARD_H, CARD_W, FONT_FILES, resolveExportDir, SPREAD_H, SPREAD_W } from "./export.js";
import type { Hero, WrappedStats } from "./types.js";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const GIF_W = 960;
const GIF_FRAMES = 36;
const GIF_DELAY_MS = 170; // ~6.12s calm, seamless loop matching the slower TUI shader tempo

type RGB = readonly [number, number, number];

// TUI shader palette stops (mirrors shaders.ts foil & prism palettes)
const DUSK: RGB = [42, 31, 48];
const PHOSPHOR: RGB = [232, 126, 82];
const GOLD: RGB = [235, 190, 118];
const VIOLET: RGB = [166, 148, 214];
const CORAL: RGB = [242, 118, 108];
const CYAN: RGB = [110, 204, 212];
const SAGE: RGB = [166, 214, 168];

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function clamp255(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function mix1(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function palette3Channel(c0: RGB, c1: RGB, c2: RGB, c3: RGB, t: number, out: Float32Array): void {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  if (x < 0.333333) {
    const k = x * 3;
    out[0] = mix1(c0[0], c1[0], k);
    out[1] = mix1(c0[1], c1[1], k);
    out[2] = mix1(c0[2], c1[2], k);
  } else if (x < 0.666667) {
    const k = (x - 0.333333) * 3;
    out[0] = mix1(c1[0], c2[0], k);
    out[1] = mix1(c1[1], c2[1], k);
    out[2] = mix1(c1[2], c2[2], k);
  } else {
    const k = (x - 0.666667) * 3;
    out[0] = mix1(c2[0], c3[0], k);
    out[1] = mix1(c2[1], c3[1], k);
    out[2] = mix1(c2[2], c3[2], k);
  }
}

function insideRoundedRect(px: number, py: number, x0: number, y0: number, w: number, h: number, r: number): number {
  const cx = x0 + w * 0.5;
  const cy = y0 + h * 0.5;
  const qx = Math.abs(px - cx) - (w * 0.5 - r);
  const qy = Math.abs(py - cy) - (h * 0.5 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Generates a calm, seamless looping GIF showing BOTH Front and Back cards
 * side-by-side with separate subtle TUI-inspired shader animations:
 *   - Front card: slow diagonal iridescent foil veil ("foil" shader)
 *   - Back card:  slow rotating radial prism aura & breathing ring ("prism" shader)
 */
export function cardGif(stats: WrappedStats, hero: Hero): Buffer {
  const svg = buildSpreadSvg(stats, hero, false);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: GIF_W },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: FONT_FILES.length === 0,
      defaultFontFamily: "Saira",
    },
  });
  const rendered = resvg.render();
  const width = rendered.width;
  const height = rendered.height;
  const base = rendered.pixels; // RGBA Uint8Array

  const scale = width / SPREAD_W;
  const cW = (CARD_W - 16) * scale;
  const cH = (CARD_H - 16) * scale;
  const cR = 54 * scale;
  const leftX = (44 + 8) * scale;
  const rightX = (1156 + 8) * scale;
  const cardY = (60 + 8) * scale;

  const pal = getPalette(hero.palette);

  // Precompute per-pixel card membership, local UV coordinates, radial coords, and rim mask.
  const pixelCount = width * height;
  const cardId = new Uint8Array(pixelCount); // 0 = backdrop, 1 = front card, 2 = back card
  const localU = new Float32Array(pixelCount);
  const localV = new Float32Array(pixelCount);
  const backAngle = new Float32Array(pixelCount);
  const backRadius = new Float32Array(pixelCount);
  const borderMask = new Float32Array(pixelCount);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      const dL = insideRoundedRect(x, y, leftX, cardY, cW, cH, cR);
      if (dL <= 1.2) {
        cardId[idx] = 1;
        localU[idx] = (x - leftX) / cW;
        localV[idx] = (y - cardY) / cH;
        borderMask[idx] = Math.exp(-Math.pow((dL + 0.9) * 0.55, 2));
        continue;
      }
      const dR = insideRoundedRect(x, y, rightX, cardY, cW, cH, cR);
      if (dR <= 1.2) {
        cardId[idx] = 2;
        const u = (x - rightX) / cW;
        const v = (y - cardY) / cH;
        localU[idx] = u;
        localV[idx] = v;
        const dx = (u - 0.5) * 1.8;
        const dy = (v - 0.5) * 1.2;
        backAngle[idx] = Math.atan2(dy, dx);
        backRadius[idx] = Math.hypot(dx, dy);
        borderMask[idx] = Math.exp(-Math.pow((dR + 0.9) * 0.55, 2));
      }
    }
  }

  const shadeTmp = new Float32Array(3);
  const frameBuf = new Uint8Array(base.length);

  const renderFrameInto = (frameIndex: number, dst: Uint8Array) => {
    const phase = frameIndex / GIF_FRAMES; // 0..1 exact seamless cycle
    const theta = phase * Math.PI * 2;
    const frontPulse = 0.5 + 0.5 * Math.sin(theta);
    const backPulse = 0.5 + 0.5 * Math.cos(theta);

    for (let i = 0; i < pixelCount; i++) {
      const o = i * 4;
      let r = base[o];
      let g = base[o + 1];
      let b = base[o + 2];
      const cid = cardId[i];

      if (cid === 1) {
        // FRONT: subtle TUI "foil" iridescent diagonal sheen (matches shaders.ts sampleFoil + mix)
        const u = localU[i];
        const v = localV[i];
        const diag = u * 1.35 + v * 0.65;
        const hue = 0.5 + 0.5 * Math.sin(diag * 4.6 - theta + Math.sin(v * 5.0 + theta) * 0.28);
        palette3Channel(VIOLET, CYAN, GOLD, CORAL, hue, shadeTmp);

        const wave1 = Math.pow(Math.max(0, Math.cos(u * 4.2 + v * 1.5 - theta)), 6);
        const wave2 = Math.pow(Math.max(0, Math.cos(u * 2.6 - v * 1.1 - theta + 1.8)), 9);
        const artBand = smoothstep(0.11, 0.23, v) * (1 - smoothstep(0.69, 0.81, v));
        const artWeight = 0.34 + 0.66 * artBand;
        const mixAmt = (0.045 + wave1 * 0.25 + wave2 * 0.12) * artWeight;
        const lift = (wave1 * 22 + wave2 * 12) * artWeight / 255;

        r = mix1(r, shadeTmp[0], mixAmt) + (shadeTmp[0] * 0.45 + pal.highlight[0] * 0.55) * lift;
        g = mix1(g, shadeTmp[1], mixAmt) + (shadeTmp[1] * 0.45 + pal.highlight[1] * 0.55) * lift;
        b = mix1(b, shadeTmp[2], mixAmt) + (shadeTmp[2] * 0.45 + pal.highlight[2] * 0.55) * lift;

        const bm = borderMask[i];
        if (bm > 0.02) {
          const edge = bm * (0.08 + 0.16 * frontPulse + wave1 * 0.24);
          r += pal.primary[0] * edge * 0.6 + pal.highlight[0] * edge * 0.4;
          g += pal.primary[1] * edge * 0.6 + pal.highlight[1] * edge * 0.4;
          b += pal.primary[2] * edge * 0.6 + pal.highlight[2] * edge * 0.4;
        }
      } else if (cid === 2) {
        // BACK: separate rotating 3-arm holographic "prism" spirals + breathing concentric ring
        const ang = backAngle[i];
        const rad = backRadius[i];
        const spiral = Math.pow(0.5 + 0.5 * Math.sin(ang * 3 - theta + rad * 10.5), 2.8);
        const ring = Math.pow(0.5 + 0.5 * Math.cos(rad * 9.0 - theta), 4.0);
        const colorSwirl = 0.5 + 0.5 * Math.sin(ang * 2 - theta + rad * 4.5);
        palette3Channel(VIOLET, CYAN, GOLD, PHOSPHOR, colorSwirl, shadeTmp);

        const sr = mix1(shadeTmp[0], SAGE[0], ring * 0.35);
        const sg = mix1(shadeTmp[1], SAGE[1], ring * 0.35);
        const sb = mix1(shadeTmp[2], SAGE[2], ring * 0.35);

        const env = Math.max(0.22, 1 - rad * 0.52);
        const mixAmt = (0.05 + spiral * 0.28 + ring * 0.20) * env;
        const glow = (spiral * 30 + ring * 22) * env / 255;

        r = mix1(r, sr, mixAmt) + (sr * 0.6 + pal.highlight[0] * 0.4) * glow;
        g = mix1(g, sg, mixAmt) + (sg * 0.6 + pal.highlight[1] * 0.4) * glow;
        b = mix1(b, sb, mixAmt) + (sb * 0.6 + pal.highlight[2] * 0.4) * glow;

        const bm = borderMask[i];
        if (bm > 0.02) {
          const edge = bm * (0.08 + 0.18 * backPulse + ring * 0.14);
          r += pal.secondary[0] * edge * 0.55 + pal.highlight[0] * edge * 0.45;
          g += pal.secondary[1] * edge * 0.55 + pal.highlight[1] * edge * 0.45;
          b += pal.secondary[2] * edge * 0.55 + pal.highlight[2] * edge * 0.45;
        }
      }

      dst[o] = clamp255(r);
      dst[o + 1] = clamp255(g);
      dst[o + 2] = clamp255(b);
      dst[o + 3] = 255;
    }
  };

  // Sample across base + two opposite-phase animated frames for a rich, flicker-free 256-color palette.
  const sampleA = new Uint8Array(base.length);
  const sampleB = new Uint8Array(base.length);
  renderFrameInto(Math.floor(GIF_FRAMES * 0.25), sampleA);
  renderFrameInto(Math.floor(GIF_FRAMES * 0.75), sampleB);
  const sampleStride = 10;
  const sampleCount = Math.floor(pixelCount / sampleStride);
  const combinedSample = new Uint8Array(sampleCount * 3 * 4);
  for (let i = 0; i < sampleCount; i++) {
    const srcO = i * sampleStride * 4;
    const o0 = i * 4;
    const o1 = (sampleCount + i) * 4;
    const o2 = (sampleCount * 2 + i) * 4;
    combinedSample[o0] = base[srcO];
    combinedSample[o0 + 1] = base[srcO + 1];
    combinedSample[o0 + 2] = base[srcO + 2];
    combinedSample[o0 + 3] = 255;
    combinedSample[o1] = sampleA[srcO];
    combinedSample[o1 + 1] = sampleA[srcO + 1];
    combinedSample[o1 + 2] = sampleA[srcO + 2];
    combinedSample[o1 + 3] = 255;
    combinedSample[o2] = sampleB[srcO];
    combinedSample[o2 + 1] = sampleB[srcO + 1];
    combinedSample[o2 + 2] = sampleB[srcO + 2];
    combinedSample[o2 + 3] = 255;
  }
  const palette = quantize(combinedSample, 256, { format: "rgb565" });

  const gif = GIFEncoder();
  for (let f = 0; f < GIF_FRAMES; f++) {
    renderFrameInto(f, frameBuf);
    const index = applyPalette(frameBuf, palette, "rgb565");
    gif.writeFrame(index, width, height, {
      palette: f === 0 ? palette : undefined,
      delay: GIF_DELAY_MS,
      repeat: f === 0 ? 0 : undefined,
    });
  }
  gif.finish();
  return Buffer.from(gif.bytesView());
}

export function saveCardGif(
  stats: WrappedStats,
  hero: Hero,
  dir = resolveExportDir(),
): string {
  mkdirSync(dir, { recursive: true });
  const name = `pi-wrapped-${hero.edition}.gif`;
  const data = cardGif(stats, hero);
  const path = join(dir, name);
  try {
    writeFileSync(path, data, { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    const extra = join(dir, name.replace(".gif", `-${Date.now()}.gif`));
    writeFileSync(extra, data, { flag: "wx" });
    return extra;
  }
  return path;
}
