import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import gifenc from "gifenc";
import { getPalette } from "./avatar.js";
import { buildSpreadSvg, CARD_H, CARD_W, FONT_FILES, SPREAD_H, SPREAD_W } from "./export.js";
import type { Hero, WrappedStats } from "./types.js";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const GIF_W = 960;
const GIF_FRAMES = 24;
const GIF_DELAY_MS = 70;

function clamp255(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v;
}

function insideRoundedRect(px: number, py: number, x0: number, y0: number, w: number, h: number, r: number): number {
  const cx = x0 + w * 0.5;
  const cy = y0 + h * 0.5;
  const qx = Math.abs(px - cx) - (w * 0.5 - r);
  const qy = Math.abs(py - cy) - (h * 0.5 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Generates a seamless looping holographic foil GIF showing BOTH Front and Back
 * cards side-by-side with a luminous prismatic glint sweeping across both cards
 * and pulsing along their metallic borders — optimized for sharing on X.
 */
export function cardGif(stats: WrappedStats, hero: Hero): Buffer {
  const svg = buildSpreadSvg(stats, hero);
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

  // Precompute card silhouette mask & border proximity mask once for blazingly fast frame compositing.
  const pixelCount = width * height;
  const cardId = new Uint8Array(pixelCount); // 0 = backdrop, 1 = front card, 2 = back card
  const borderMask = new Float32Array(pixelCount);
  const diagCoord = new Float32Array(pixelCount); // normalized 0..1 diagonal coordinate per card

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      const dL = insideRoundedRect(x, y, leftX, cardY, cW, cH, cR);
      if (dL <= 1.2) {
        cardId[idx] = 1;
        borderMask[idx] = Math.exp(-Math.pow((dL + 1.0) * 0.45, 2));
        diagCoord[idx] = ((x - leftX) / cW) * 0.68 + ((y - cardY) / cH) * 0.32;
        continue;
      }
      const dR = insideRoundedRect(x, y, rightX, cardY, cW, cH, cR);
      if (dR <= 1.2) {
        cardId[idx] = 2;
        borderMask[idx] = Math.exp(-Math.pow((dR + 1.0) * 0.45, 2));
        diagCoord[idx] = ((x - rightX) / cW) * 0.68 + ((y - cardY) / cH) * 0.32;
      }
    }
  }

  // Build an optimal global 256-color palette sampled across base + peak holographic glint frame.
  const frameBuf = new Uint8Array(base.length);
  const renderFrameInto = (frameIndex: number, dst: Uint8Array) => {
    const phase = frameIndex / GIF_FRAMES; // 0..1 seamless loop
    // Front glint sweeps across 0..1; back glint follows smoothly offset by 0.38 phase!
    const sweepFront = phase * 2.2 - 0.55;
    const sweepBack = ((phase + 0.62) % 1) * 2.2 - 0.55;
    const pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);

    for (let i = 0; i < pixelCount; i++) {
      const o = i * 4;
      let r = base[o];
      let g = base[o + 1];
      let b = base[o + 2];
      const cid = cardId[i];

      if (cid !== 0) {
        const d = diagCoord[i];
        const sweep = cid === 1 ? sweepFront : sweepBack;
        const delta = d - sweep;

        // Sharp main specular beam + softer secondary halo + subtle prismatic dispersion fringes
        const mainGlint = Math.exp(-delta * delta * 145);
        const wideSheen = Math.exp(-delta * delta * 18) * 0.24;
        const fringeA = Math.exp(-Math.pow(delta + 0.055, 2) * 180) * 0.34;
        const fringeB = Math.exp(-Math.pow(delta - 0.055, 2) * 180) * 0.34;

        // Subtle shimmer sparkle modulation so the foil feels crystalline
        const shimmer = 0.85 + 0.15 * Math.sin(d * 34 - phase * Math.PI * 4);
        const glint = (mainGlint * 0.42 + wideSheen * 0.38) * shimmer;

        // Specular white-highlight + palette chromatic fringes
        r += pal.highlight[0] * glint + pal.primary[0] * fringeA + pal.secondary[0] * fringeB;
        g += pal.highlight[1] * glint + pal.primary[1] * fringeA + pal.secondary[1] * fringeB;
        b += pal.highlight[2] * glint + pal.primary[2] * fringeA + pal.secondary[2] * fringeB;

        // Border metallic edge gleam as the light wave crosses the rim
        const bm = borderMask[i];
        if (bm > 0.02) {
          const edgeBoost = bm * (0.18 + 0.32 * pulse + mainGlint * 0.95);
          r += pal.primary[0] * edgeBoost * 0.6 + pal.highlight[0] * edgeBoost * 0.4;
          g += pal.primary[1] * edgeBoost * 0.6 + pal.highlight[1] * edgeBoost * 0.4;
          b += pal.primary[2] * edgeBoost * 0.6 + pal.highlight[2] * edgeBoost * 0.4;
        }
      }

      dst[o] = clamp255(r);
      dst[o + 1] = clamp255(g);
      dst[o + 2] = clamp255(b);
      dst[o + 3] = 255;
    }
  };

  // Sample pixels from frame 4 (peak front glint) and frame 14 (peak back glint) to build a rich global palette.
  const sampleA = new Uint8Array(base.length);
  renderFrameInto(4, sampleA);
  const sampleStride = 8;
  const sampleCount = Math.floor(pixelCount / sampleStride);
  const combinedSample = new Uint8Array(sampleCount * 2 * 4);
  for (let i = 0; i < sampleCount; i++) {
    const srcO = i * sampleStride * 4;
    const dstO = i * 4;
    combinedSample[dstO] = base[srcO];
    combinedSample[dstO + 1] = base[srcO + 1];
    combinedSample[dstO + 2] = base[srcO + 2];
    combinedSample[dstO + 3] = 255;
    const dstO2 = (sampleCount + i) * 4;
    combinedSample[dstO2] = sampleA[srcO];
    combinedSample[dstO2 + 1] = sampleA[srcO + 1];
    combinedSample[dstO2 + 2] = sampleA[srcO + 2];
    combinedSample[dstO2 + 3] = 255;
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
  dir = join(homedir(), "Downloads"),
): string {
  mkdirSync(dir, { recursive: true });
  const name = `pi-wrapped-${hero.edition}.gif`;
  const data = cardGif(stats, hero);
  const path = join(dir, name);
  try {
    writeFileSync(path, data, { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    const extra = join(dir, name.replace(".png", "").replace(".gif", `-${Date.now()}.gif`));
    writeFileSync(extra, data, { flag: "wx" });
    return extra;
  }
  return path;
}
