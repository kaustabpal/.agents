import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { getPalette } from "./avatar.js";
import { buildSpreadSvg, CARD_H, CARD_W, FONT_FILES, resolveExportDir, SPREAD_H, SPREAD_W } from "./export.js";
import { saveCardGif } from "./gif.js";
import type { Hero, WrappedStats } from "./types.js";

export const VIDEO_W = 1688; // Exact 2280:1620 ratio at crisp 1200px height (even for yuv420p)
export const VIDEO_FPS = 30;
export const VIDEO_SECONDS = 10;
export const VIDEO_FRAMES = VIDEO_FPS * VIDEO_SECONDS; // 300 frames = 10.0s calm seamless loop

type RGB = readonly [number, number, number];

// TUI shader palette stops (mirrors shaders.ts foil & prism palettes)
const VIOLET: RGB = [166, 148, 214];
const CYAN: RGB = [110, 204, 212];
const GOLD: RGB = [235, 190, 118];
const CORAL: RGB = [242, 118, 108];
const PHOSPHOR: RGB = [232, 126, 82];
const SAGE: RGB = [166, 214, 168];

// Fast 4096-entry sine LUT for blazing-fast 180-frame HD rendering
const LUT_SIZE = 4096;
const LUT_MASK = LUT_SIZE - 1;
const INV_TWO_PI = LUT_SIZE / (Math.PI * 2);
const SIN_LUT = new Float32Array(LUT_SIZE);
for (let i = 0; i < LUT_SIZE; i++) {
  SIN_LUT[i] = Math.sin((i / LUT_SIZE) * Math.PI * 2);
}

function fastSin(rad: number): number {
  return SIN_LUT[Math.floor(rad * INV_TWO_PI) & LUT_MASK];
}

function fastCos(rad: number): number {
  return SIN_LUT[(Math.floor(rad * INV_TWO_PI) + (LUT_SIZE >> 2)) & LUT_MASK];
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function clamp255(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v | 0;
}

function mix1(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function palette4(c0: RGB, c1: RGB, c2: RGB, c3: RGB, t: number, out: Float32Array): void {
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

let cachedFfmpeg: boolean | null = null;
export function hasFfmpeg(): boolean {
  if (cachedFfmpeg !== null) return cachedFfmpeg;
  try {
    const res = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
    cachedFfmpeg = res.status === 0;
  } catch {
    cachedFfmpeg = false;
  }
  return cachedFfmpeg;
}

/**
 * Renders a 10-second, 30 FPS, 24-bit truecolor H.264 MP4 showcase of BOTH
 * Front and Back cards side-by-side at crisp HD resolution (1688x1200):
 *   - Front card: calm diagonal iridescent "foil" shimmer wave
 *   - Back card:  calm rotating 3-arm holographic "prism" spirals + concentric ring
 *
 * Uses half-resolution optical light fields composited onto full 1688x1200 native
 * hi-res artwork so typography, edges, and card-back geometry stay 100% razor-sharp
 * while streaming smoothly with periodic event-loop yields for live TUI progress.
 */
export async function renderCardMp4(
  stats: WrappedStats,
  hero: Hero,
  outPath: string,
  onProgress?: (pct: number) => void,
): Promise<void> {
  // Yield once so callers (like the Pi TUI) paint "Saving video…" before heavy SVG rasterization begins.
  onProgress?.(0);
  await new Promise<void>(resolve => setImmediate(resolve));

  const svg = buildSpreadSvg(stats, hero, true);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: VIDEO_W },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: FONT_FILES.length === 0,
      defaultFontFamily: "Saira",
    },
  });
  const rendered = resvg.render();
  onProgress?.(5);
  await new Promise<void>(resolve => setImmediate(resolve));
  // Ensure even dimensions for yuv420p compatibility
  const width = rendered.width & ~1;
  const height = rendered.height & ~1;
  const srcWidth = rendered.width;
  const baseRgba = rendered.pixels;

  // Convert full-res crisp base image to packed RGB24 once
  const baseRgb = Buffer.allocUnsafe(width * height * 3);
  for (let y = 0; y < height; y++) {
    const sRow = y * srcWidth * 4;
    const dRow = y * width * 3;
    for (let x = 0; x < width; x++) {
      const s = sRow + x * 4;
      const d = dRow + x * 3;
      baseRgb[d] = baseRgba[s];
      baseRgb[d + 1] = baseRgba[s + 1];
      baseRgb[d + 2] = baseRgba[s + 2];
    }
  }

  const scale = width / SPREAD_W;
  const cW = (CARD_W - 16) * scale;
  const cH = (CARD_H - 16) * scale;
  const cR = 54 * scale;
  const leftX = (44 + 8) * scale;
  const rightX = (1156 + 8) * scale;
  const cardY = (60 + 8) * scale;

  const pal = getPalette(hero.palette);

  // Precompute 2x2 block metadata (half-res optical field over full-res crisp base pixels)
  const hw = width >> 1;
  const hh = height >> 1;
  const halfCount = hw * hh;
  const blockCard = new Uint8Array(halfCount); // 0 = backdrop, 1 = front, 2 = back
  const blockU = new Float32Array(halfCount);
  const blockV = new Float32Array(halfCount);
  const blockAng = new Float32Array(halfCount);
  const blockRad = new Float32Array(halfCount);
  const blockRim = new Float32Array(halfCount);

  // Store only active card block indices so backdrop pixels have zero per-frame cost
  const activeIndices: number[] = [];

  for (let hy = 0; hy < hh; hy++) {
    const py = hy * 2 + 0.5;
    const hRow = hy * hw;
    for (let hx = 0; hx < hw; hx++) {
      const px = hx * 2 + 0.5;
      const hIdx = hRow + hx;

      const dL = insideRoundedRect(px, py, leftX, cardY, cW, cH, cR);
      if (dL <= 1.5) {
        blockCard[hIdx] = 1;
        blockU[hIdx] = (px - leftX) / cW;
        blockV[hIdx] = (py - cardY) / cH;
        blockRim[hIdx] = Math.exp(-Math.pow((dL + 1.0) * 0.35, 2));
        activeIndices.push(hIdx);
        continue;
      }

      const dR = insideRoundedRect(px, py, rightX, cardY, cW, cH, cR);
      if (dR <= 1.5) {
        blockCard[hIdx] = 2;
        const u = (px - rightX) / cW;
        const v = (py - cardY) / cH;
        blockU[hIdx] = u;
        blockV[hIdx] = v;
        const dx = (u - 0.5) * 1.68;
        const dy = (v - 0.5) * 1.18;
        blockAng[hIdx] = Math.atan2(dy, dx);
        blockRad[hIdx] = Math.hypot(dx, dy);
        blockRim[hIdx] = Math.exp(-Math.pow((dR + 1.0) * 0.35, 2));
        activeIndices.push(hIdx);
      }
    }
  }

  const active = Int32Array.from(activeIndices);
  const activeLen = active.length;
  const strideBytes = width * 3;
  const frameRgb = Buffer.from(baseRgb);
  const shade = new Float32Array(3);

  const ff = spawn(
    "ffmpeg",
    [
      "-y",
      "-loglevel", "error",
      "-f", "rawvideo",
      "-pix_fmt", "rgb24",
      "-s", `${width}x${height}`,
      "-r", String(VIDEO_FPS),
      "-i", "pipe:0",
      "-c:v", "libx264",
      "-profile:v", "high",
      "-preset", "fast",
      "-crf", "16",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      outPath,
    ],
    { stdio: ["pipe", "ignore", "pipe"] },
  );

  let stderr = "";
  ff.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });

  const exitPromise = new Promise<void>((resolve, reject) => {
    ff.on("error", reject);
    ff.on("close", code => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.trim()}`));
    });
  });

  try {
    for (let f = 0; f < VIDEO_FRAMES; f++) {
      // 1 full slow color evolution + 2 calm 5-second shimmer/spiral cycles across the 10-second seamless loop
      const thetaSlow = (f / VIDEO_FRAMES) * Math.PI * 2;
      const thetaWave = thetaSlow * 2;
      const frontPulse = 0.5 + 0.5 * fastSin(thetaSlow);
      const backPulse = 0.5 + 0.5 * fastCos(thetaSlow);

      for (let k = 0; k < activeLen; k++) {
        const hIdx = active[k];
        const cid = blockCard[hIdx];
        const bm = blockRim[hIdx];

        let mixAmt = 0;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let addR = 0;
        let addG = 0;
        let addB = 0;

        if (cid === 1) {
          // FRONT: calm diagonal iridescent "foil" sheen (matches TUI shaders.ts foil)
          const u = blockU[hIdx];
          const v = blockV[hIdx];
          const diag = u * 1.35 + v * 0.65;
          const hue = 0.5 + 0.5 * fastSin(diag * 4.6 - thetaSlow + fastSin(v * 5.0 + thetaSlow) * 0.28);
          palette4(VIOLET, CYAN, GOLD, CORAL, hue, shade);

          const w1 = fastCos(u * 4.2 + v * 1.5 - thetaWave);
          let wave1 = 0;
          if (w1 > 0) {
            const w1s = w1 * w1;
            wave1 = w1s * w1s * w1s; // w1^6 without Math.pow
          }
          const w2 = fastCos(u * 2.6 - v * 1.1 - thetaWave + 1.8);
          let wave2 = 0;
          if (w2 > 0) {
            const w2s = w2 * w2;
            const w2q = w2s * w2s;
            wave2 = w2q * w2q * w2; // w2^9 without Math.pow
          }

          // Smoothly feathered foil across the artwork; softly restrained over title & profile text (no hard band edge)
          const artBand = smoothstep(0.11, 0.23, v) * (1 - smoothstep(0.69, 0.81, v));
          const artWeight = 0.34 + 0.66 * artBand;
          mixAmt = (0.045 + wave1 * 0.25 + wave2 * 0.12) * artWeight;
          sr = shade[0];
          sg = shade[1];
          sb = shade[2];

          // Soft specular pearlescent lift on the foil crest
          const lift = (wave1 * 22 + wave2 * 12) * artWeight;
          addR = (shade[0] * 0.45 + pal.highlight[0] * 0.55) * (lift / 255);
          addG = (shade[1] * 0.45 + pal.highlight[1] * 0.55) * (lift / 255);
          addB = (shade[2] * 0.45 + pal.highlight[2] * 0.55) * (lift / 255);

          if (bm > 0.02) {
            const edge = bm * (0.08 + 0.16 * frontPulse + wave1 * 0.24);
            addR += pal.primary[0] * edge * 0.6 + pal.highlight[0] * edge * 0.4;
            addG += pal.primary[1] * edge * 0.6 + pal.highlight[1] * edge * 0.4;
            addB += pal.primary[2] * edge * 0.6 + pal.highlight[2] * edge * 0.4;
          }
        } else {
          // BACK: distinct rotating 3-arm holographic "prism" spirals + breathing concentric ring
          const ang = blockAng[hIdx];
          const rad = blockRad[hIdx];

          const spiralRaw = 0.5 + 0.5 * fastSin(ang * 3 - thetaWave + rad * 10.5);
          const spiral = spiralRaw * spiralRaw * spiralRaw; // ^3 without Math.pow
          const ringRaw = 0.5 + 0.5 * fastCos(rad * 9.0 - thetaWave);
          const r2 = ringRaw * ringRaw;
          const ring = r2 * r2; // ^4 without Math.pow
          const colorSwirl = 0.5 + 0.5 * fastSin(ang * 2 - thetaSlow + rad * 4.5);
          palette4(VIOLET, CYAN, GOLD, PHOSPHOR, colorSwirl, shade);

          sr = mix1(shade[0], SAGE[0], ring * 0.35);
          sg = mix1(shade[1], SAGE[1], ring * 0.35);
          sb = mix1(shade[2], SAGE[2], ring * 0.35);

          // Strongest across the sculpted mid-field, tapering softly near outer corners
          const env = Math.max(0.22, 1 - rad * 0.52);
          mixAmt = (0.05 + spiral * 0.28 + ring * 0.20) * env;

          // Subtle luminous holographic glow tracing the rotating spiral arms & ring
          const glow = (spiral * 30 + ring * 22) * env / 255;
          addR = (sr * 0.6 + pal.highlight[0] * 0.4) * glow;
          addG = (sg * 0.6 + pal.highlight[1] * 0.4) * glow;
          addB = (sb * 0.6 + pal.highlight[2] * 0.4) * glow;

          if (bm > 0.02) {
            const edge = bm * (0.08 + 0.18 * backPulse + ring * 0.14);
            addR += pal.secondary[0] * edge * 0.55 + pal.highlight[0] * edge * 0.45;
            addG += pal.secondary[1] * edge * 0.55 + pal.highlight[1] * edge * 0.45;
            addB += pal.secondary[2] * edge * 0.55 + pal.highlight[2] * edge * 0.45;
          }
        }

        // Composite onto the 2x2 block of full-res crisp pixels
        const hx = hIdx % hw;
        const hy = (hIdx / hw) | 0;
        const p0 = (hy * 2) * strideBytes + (hx * 2) * 3;
        const p1 = p0 + 3;
        const p2 = p0 + strideBytes;
        const p3 = p2 + 3;
        const inv = 1 - mixAmt;
        const srM = sr * mixAmt + addR;
        const sgM = sg * mixAmt + addG;
        const sbM = sb * mixAmt + addB;

        frameRgb[p0] = clamp255(baseRgb[p0] * inv + srM);
        frameRgb[p0 + 1] = clamp255(baseRgb[p0 + 1] * inv + sgM);
        frameRgb[p0 + 2] = clamp255(baseRgb[p0 + 2] * inv + sbM);

        frameRgb[p1] = clamp255(baseRgb[p1] * inv + srM);
        frameRgb[p1 + 1] = clamp255(baseRgb[p1 + 1] * inv + sgM);
        frameRgb[p1 + 2] = clamp255(baseRgb[p1 + 2] * inv + sbM);

        frameRgb[p2] = clamp255(baseRgb[p2] * inv + srM);
        frameRgb[p2 + 1] = clamp255(baseRgb[p2 + 1] * inv + sgM);
        frameRgb[p2 + 2] = clamp255(baseRgb[p2 + 2] * inv + sbM);

        frameRgb[p3] = clamp255(baseRgb[p3] * inv + srM);
        frameRgb[p3 + 1] = clamp255(baseRgb[p3 + 1] * inv + sgM);
        frameRgb[p3 + 2] = clamp255(baseRgb[p3 + 2] * inv + sbM);
      }

      if (!ff.stdin.write(frameRgb)) {
        await new Promise<void>(resolve => ff.stdin.once("drain", resolve));
      }

      // Report live progress & yield to event loop every 6 frames so TUI renders smoothly
      if (f % 6 === 5 || f === VIDEO_FRAMES - 1) {
        onProgress?.(Math.min(99, 5 + Math.round(((f + 1) / VIDEO_FRAMES) * 94)));
        await new Promise<void>(resolve => setImmediate(resolve));
      }
    }

    ff.stdin.end();
    await exitPromise;
    onProgress?.(100);
  } catch (err) {
    try { ff.kill(); } catch { /* ignore */ }
    try { unlinkSync(outPath); } catch { /* ignore */ }
    throw err;
  }
}

function uniquePath(dir: string, baseName: string): string {
  const first = join(dir, baseName);
  try {
    writeFileSync(first, Buffer.alloc(0), { flag: "wx" });
    return first;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    const ext = baseName.slice(baseName.lastIndexOf("."));
    const stem = baseName.slice(0, baseName.lastIndexOf("."));
    const extra = join(dir, `${stem}-${Date.now()}${ext}`);
    writeFileSync(extra, Buffer.alloc(0), { flag: "wx" });
    return extra;
  }
}

/**
 * Saves an HD 10-second seamless MP4 video (H.264 / yuv420p) when ffmpeg is available,
 * falling back automatically to a looping GIF if ffmpeg is not installed.
 */
export async function saveCardVideo(
  stats: WrappedStats,
  hero: Hero,
  dir = resolveExportDir(),
  onProgress?: (pct: number) => void,
): Promise<{ path: string; format: "mp4" | "gif" }> {
  mkdirSync(dir, { recursive: true });
  if (!hasFfmpeg()) {
    onProgress?.(0);
    await new Promise<void>(resolve => setImmediate(resolve));
    const path = saveCardGif(stats, hero, dir);
    onProgress?.(100);
    return { path, format: "gif" };
  }
  const path = uniquePath(dir, `pi-wrapped-${hero.edition}.mp4`);
  await renderCardMp4(stats, hero, path, onProgress);
  return { path, format: "mp4" };
}
