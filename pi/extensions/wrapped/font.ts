/**
 * Clean, zero-dependency anti-aliased vector stroke font for 1080x1500 card PNGs.
 * Every glyph uses normalized coordinates (baseline at y = 0.80, cap height 0..0.80,
 * x-height 0.28..0.80, descenders to 1.0) with proportional advance widths.
 */

type Pt = readonly [number, number];
type Stroke = readonly Pt[];

interface GlyphDef {
  w: number;
  s: readonly Stroke[];
}

function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, steps = 8): Stroke {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

const PI = Math.PI;
const T = 0.0;   // cap top
const X = 0.27;  // x-height top
const M = 0.42;  // middle bar
const B = 0.80;  // baseline
const D = 1.00;  // descender

const GLYPHS: Record<string, GlyphDef> = {
  " ": { w: 0.34, s: [] },
  // Uppercase
  A: { w: 0.72, s: [[[0.04, B], [0.36, T], [0.68, B]], [[0.15, 0.56], [0.57, 0.56]]] },
  B: { w: 0.66, s: [[[0.08, B], [0.08, T], [0.40, T]], arc(0.40, 0.19, 0.19, 0.19, -PI / 2, PI / 2, 7), [[0.40, 0.38], [0.08, 0.38]], [[0.08, 0.38], [0.43, 0.38]], arc(0.43, 0.59, 0.21, 0.21, -PI / 2, PI / 2, 7), [[0.43, B], [0.08, B]]] },
  C: { w: 0.68, s: [arc(0.38, 0.40, 0.31, 0.40, -0.52, -PI * 2 + 0.52, 14)] },
  D: { w: 0.68, s: [[[0.08, B], [0.08, T], [0.32, T]], arc(0.32, 0.40, 0.31, 0.40, -PI / 2, PI / 2, 10), [[0.32, B], [0.08, B]]] },
  E: { w: 0.58, s: [[[0.52, T], [0.08, T], [0.08, B], [0.54, B]], [[0.08, 0.39], [0.46, 0.39]]] },
  F: { w: 0.56, s: [[[0.52, T], [0.08, T], [0.08, B]], [[0.08, 0.40], [0.46, 0.40]]] },
  G: { w: 0.72, s: [arc(0.39, 0.40, 0.32, 0.40, -0.45, -PI * 2 + 0.08, 14), [[0.70, 0.43], [0.40, 0.43]]] },
  H: { w: 0.68, s: [[[0.08, T], [0.08, B]], [[0.60, T], [0.60, B]], [[0.08, 0.39], [0.60, 0.39]]] },
  I: { w: 0.30, s: [[[0.15, T], [0.15, B]], [[0.06, T], [0.24, T]], [[0.06, B], [0.24, B]]] },
  J: { w: 0.52, s: [[[0.44, T], [0.44, 0.57]], arc(0.25, 0.57, 0.19, 0.23, 0, PI * 0.92, 8)] },
  K: { w: 0.64, s: [[[0.08, T], [0.08, B]], [[0.58, T], [0.09, 0.45]], [[0.24, 0.32], [0.60, B]]] },
  L: { w: 0.54, s: [[[0.08, T], [0.08, B], [0.50, B]]] },
  M: { w: 0.84, s: [[[0.08, B], [0.08, T], [0.42, 0.52], [0.76, T], [0.76, B]]] },
  N: { w: 0.70, s: [[[0.08, B], [0.08, T], [0.62, B], [0.62, T]]] },
  O: { w: 0.74, s: [arc(0.37, 0.40, 0.31, 0.40, 0, PI * 2, 16)] },
  P: { w: 0.64, s: [[[0.08, B], [0.08, T], [0.38, T]], arc(0.38, 0.21, 0.21, 0.21, -PI / 2, PI / 2, 8), [[0.38, 0.42], [0.08, 0.42]]] },
  Q: { w: 0.76, s: [arc(0.37, 0.40, 0.31, 0.40, 0, PI * 2, 16), [[0.46, 0.58], [0.72, 0.86]]] },
  R: { w: 0.66, s: [[[0.08, B], [0.08, T], [0.38, T]], arc(0.38, 0.21, 0.21, 0.21, -PI / 2, PI / 2, 8), [[0.38, 0.42], [0.08, 0.42]], [[0.36, 0.42], [0.61, B]]] },
  S: { w: 0.62, s: [arc(0.31, 0.20, 0.23, 0.20, -0.35, -PI * 1.48, 10), arc(0.31, 0.60, 0.24, 0.20, -PI / 2, PI * 0.92, 10)] },
  T: { w: 0.62, s: [[[0.04, T], [0.58, T]], [[0.31, T], [0.31, B]]] },
  U: { w: 0.68, s: [[[0.08, T], [0.08, 0.53]], arc(0.34, 0.53, 0.26, 0.27, PI, 0, 10), [[0.60, 0.53], [0.60, T]]] },
  V: { w: 0.68, s: [[[0.05, T], [0.34, B], [0.63, T]]] },
  W: { w: 0.90, s: [[[0.04, T], [0.24, B], [0.45, 0.28], [0.66, B], [0.86, T]]] },
  X: { w: 0.64, s: [[[0.06, T], [0.58, B]], [[0.58, T], [0.06, B]]] },
  Y: { w: 0.64, s: [[[0.05, T], [0.32, 0.42], [0.59, T]], [[0.32, 0.42], [0.32, B]]] },
  Z: { w: 0.62, s: [[[0.06, T], [0.56, T], [0.06, B], [0.56, B]]] },

  // Lowercase (note: y increases downward, so -PI/2 is UP and +PI/2 is DOWN)
  a: { w: 0.56, s: [arc(0.28, 0.40, 0.20, 0.13, -PI * 0.85, 0, 6), [[0.48, 0.40], [0.48, B]], arc(0.28, 0.64, 0.21, 0.16, 0, PI * 2, 12)] },
  b: { w: 0.58, s: [[[0.08, T], [0.08, B]], arc(0.30, 0.54, 0.22, 0.26, -PI * 0.85, PI * 0.85, 12)] },
  c: { w: 0.52, s: [arc(0.29, 0.54, 0.22, 0.26, -0.58, -PI * 2 + 0.58, 12)] },
  d: { w: 0.58, s: [[[0.50, T], [0.50, B]], arc(0.28, 0.54, 0.22, 0.26, PI * 0.15, PI * 1.85, 12)] },
  e: { w: 0.56, s: [[[0.08, 0.52], [0.50, 0.52]], arc(0.29, 0.54, 0.21, 0.26, 0, -PI * 1.72, 13)] },
  f: { w: 0.36, s: [arc(0.28, 0.13, 0.14, 0.13, -PI * 0.18, -PI, 6), [[0.14, 0.13], [0.14, B]], [[0.04, X + 0.04], [0.30, X + 0.04]]] },
  g: { w: 0.58, s: [arc(0.28, 0.53, 0.21, 0.25, 0, PI * 2, 12), [[0.49, X], [0.49, 0.84]], arc(0.28, 0.84, 0.21, 0.16, 0, PI * 0.88, 8)] },
  h: { w: 0.56, s: [[[0.08, T], [0.08, B]], arc(0.29, 0.46, 0.21, 0.19, -PI, 0, 8), [[0.50, 0.46], [0.50, B]]] },
  i: { w: 0.24, s: [[[0.12, X], [0.12, B]], [[0.12, 0.08], [0.12, 0.11]]] },
  j: { w: 0.28, s: [[[0.18, X], [0.18, 0.86]], arc(0.08, 0.86, 0.10, 0.13, 0, PI * 0.85, 6), [[0.18, 0.08], [0.18, 0.11]]] },
  k: { w: 0.52, s: [[[0.08, T], [0.08, B]], [[0.46, X], [0.09, 0.58]], [[0.22, 0.48], [0.48, B]]] },
  l: { w: 0.24, s: [[[0.12, T], [0.12, B]]] },
  m: { w: 0.84, s: [[[0.08, X], [0.08, B]], arc(0.26, 0.44, 0.18, 0.17, -PI, 0, 7), [[0.44, 0.44], [0.44, B]], arc(0.61, 0.44, 0.17, 0.17, -PI, 0, 7), [[0.78, 0.44], [0.78, B]]] },
  n: { w: 0.56, s: [[[0.08, X], [0.08, B]], arc(0.29, 0.46, 0.21, 0.19, -PI, 0, 8), [[0.50, 0.46], [0.50, B]]] },
  o: { w: 0.58, s: [arc(0.29, 0.54, 0.22, 0.26, 0, PI * 2, 14)] },
  p: { w: 0.58, s: [[[0.08, X], [0.08, D]], arc(0.30, 0.54, 0.22, 0.26, -PI * 0.85, PI * 0.85, 12)] },
  q: { w: 0.58, s: [[[0.50, X], [0.50, D]], arc(0.28, 0.54, 0.22, 0.26, PI * 0.15, PI * 1.85, 12)] },
  r: { w: 0.38, s: [[[0.08, X], [0.08, B]], arc(0.24, 0.44, 0.16, 0.17, -PI, -0.35, 6)] },
  s: { w: 0.48, s: [arc(0.24, 0.40, 0.17, 0.13, -0.35, -PI * 1.48, 8), arc(0.24, 0.67, 0.18, 0.13, -PI / 2, PI * 0.92, 8)] },
  t: { w: 0.36, s: [[[0.15, 0.08], [0.15, 0.68]], arc(0.24, 0.68, 0.09, 0.12, PI, PI * 0.35, 5), [[0.04, X + 0.04], [0.30, X + 0.04]]] },
  u: { w: 0.56, s: [[[0.08, X], [0.08, 0.61]], arc(0.29, 0.61, 0.21, 0.19, PI, 0, 8), [[0.50, X], [0.50, B]]] },
  v: { w: 0.54, s: [[[0.05, X], [0.27, B], [0.49, X]]] },
  w: { w: 0.78, s: [[[0.04, X], [0.21, B], [0.39, 0.44], [0.57, B], [0.74, X]]] },
  x: { w: 0.52, s: [[[0.06, X], [0.46, B]], [[0.46, X], [0.06, B]]] },
  y: { w: 0.54, s: [[[0.05, X], [0.27, B]], [[0.49, X], [0.16, D]]] },
  z: { w: 0.50, s: [[[0.06, X], [0.44, X], [0.06, B], [0.44, B]]] },

  // Digits (bold geometric display numerals)
  "0": { w: 0.64, s: [arc(0.32, 0.40, 0.24, 0.40, 0, PI * 2, 16)] },
  "1": { w: 0.46, s: [[[0.12, 0.15], [0.27, T], [0.27, B]], [[0.10, B], [0.42, B]]] },
  "2": { w: 0.60, s: [arc(0.30, 0.22, 0.23, 0.22, PI * 1.05, PI * 2.15, 10), [[0.50, 0.34], [0.07, B], [0.54, B]]] },
  "3": { w: 0.60, s: [arc(0.29, 0.20, 0.22, 0.20, -PI * 0.85, PI * 0.5, 9), arc(0.29, 0.59, 0.24, 0.21, -PI / 2, PI * 0.92, 10)] },
  "4": { w: 0.64, s: [[[0.45, B], [0.45, T], [0.06, 0.54], [0.58, 0.54]]] },
  "5": { w: 0.60, s: [[[0.52, T], [0.11, T], [0.09, 0.38]], arc(0.30, 0.57, 0.24, 0.23, -PI * 0.72, PI * 0.92, 10)] },
  "6": { w: 0.62, s: [arc(0.33, 0.36, 0.24, 0.36, -0.42, -PI, 8), [[0.09, 0.36], [0.09, 0.58]], arc(0.31, 0.58, 0.22, 0.22, 0, PI * 2, 12)] },
  "7": { w: 0.58, s: [[[0.06, T], [0.52, T], [0.20, B]]] },
  "8": { w: 0.62, s: [arc(0.31, 0.20, 0.20, 0.20, 0, PI * 2, 12), arc(0.31, 0.59, 0.23, 0.21, 0, PI * 2, 12)] },
  "9": { w: 0.62, s: [arc(0.31, 0.23, 0.22, 0.23, 0, PI * 2, 12), [[0.53, 0.23], [0.53, 0.52]], arc(0.30, 0.52, 0.23, 0.28, 0, PI * 0.78, 8)] },

  // Punctuation
  ".": { w: 0.22, s: [[[0.11, 0.76], [0.11, B]]] },
  ",": { w: 0.24, s: [[[0.13, 0.74], [0.08, 0.91]]] },
  ":": { w: 0.22, s: [[[0.11, 0.36], [0.11, 0.40]], [[0.11, 0.74], [0.11, 0.78]]] },
  ";": { w: 0.24, s: [[[0.12, 0.36], [0.12, 0.40]], [[0.13, 0.74], [0.08, 0.91]]] },
  "!": { w: 0.24, s: [[[0.12, T], [0.12, 0.58]], [[0.12, 0.76], [0.12, B]]] },
  "?": { w: 0.52, s: [arc(0.26, 0.19, 0.19, 0.19, PI, PI * 2.25, 9), [[0.40, 0.34], [0.26, 0.48], [0.26, 0.58]], [[0.26, 0.76], [0.26, B]]] },
  "-": { w: 0.40, s: [[[0.06, M + 0.04], [0.34, M + 0.04]]] },
  "/": { w: 0.44, s: [[[0.38, T], [0.06, B]]] },
  "'": { w: 0.20, s: [[[0.10, T], [0.09, 0.22]]] },
  '"': { w: 0.34, s: [[[0.10, T], [0.10, 0.22]], [[0.24, T], [0.24, 0.22]]] },
  "#": { w: 0.62, s: [[[0.22, 0.06], [0.14, 0.74]], [[0.48, 0.06], [0.40, 0.74]], [[0.06, 0.28], [0.56, 0.28]], [[0.04, 0.54], [0.54, 0.54]]] },
  "%": { w: 0.74, s: [arc(0.18, 0.18, 0.11, 0.13, 0, PI * 2, 10), arc(0.56, 0.64, 0.11, 0.13, 0, PI * 2, 10), [[0.62, 0.04], [0.12, 0.78]]] },
  "(": { w: 0.32, s: [arc(0.32, 0.42, 0.22, 0.46, PI * 0.68, PI * 1.32, 8)] },
  ")": { w: 0.32, s: [arc(0.0, 0.42, 0.22, 0.46, -PI * 0.32, PI * 0.32, 8)] },
  "&": { w: 0.66, s: [[[0.58, B], [0.14, 0.26]], arc(0.28, 0.16, 0.14, 0.16, PI, PI * 2.1, 8), arc(0.26, 0.60, 0.20, 0.20, -PI * 0.7, PI * 0.65, 10), [[0.42, 0.72], [0.58, 0.44]]] },
  "+": { w: 0.54, s: [[[0.06, M + 0.03], [0.48, M + 0.03]], [[0.27, 0.20], [0.27, 0.70]]] },
  "·": { w: 0.30, s: [[[0.15, 0.42], [0.15, 0.46]]] },
};

function glyphFor(ch: string): GlyphDef {
  return GLYPHS[ch] ?? GLYPHS[ch.toUpperCase()] ?? GLYPHS[" "];
}

export function measureVectorText(text: string, size: number, tracking = 0.06, scaleX = 1): number {
  if (!text) return 0;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += glyphFor(text[i]).w * size * scaleX;
    if (i < text.length - 1) total += tracking * size * scaleX;
  }
  return total;
}

export function wrapVectorText(
  text: string,
  maxWidth: number,
  size: number,
  tracking = 0.05,
  maxLines = 4,
  scaleX = 1,
): string[] {
  const words = text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[—–]/g, "-").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const candidate = cur ? `${cur} ${word}` : word;
    if (measureVectorText(candidate, size, tracking, scaleX) <= maxWidth || !cur) {
      cur = candidate;
    } else {
      lines.push(cur);
      if (lines.length >= maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.replace(/[.,;:!?-]+$/, "") + "...";
        return lines;
      }
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

function distToSeg(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const vx = x1 - x0;
  const vy = y1 - y0;
  const wx = px - x0;
  const wy = py - y0;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2)) : 0;
  return Math.hypot(px - (x0 + vx * t), py - (y0 + vy * t));
}

export interface VectorTextOptions {
  size: number;
  weight?: number;
  tracking?: number;
  scaleX?: number;
  color: readonly [number, number, number];
  alpha?: number;
  align?: "left" | "center" | "right";
  shadow?: boolean;
}

export function drawVectorText(
  buf: Uint8Array,
  canvasW: number,
  canvasH: number,
  text: string,
  x: number,
  y: number,
  opts: VectorTextOptions,
): void {
  const { size, color, alpha = 1, align = "left", shadow = false } = opts;
  const tracking = opts.tracking ?? 0.06;
  const scaleX = opts.scaleX ?? 1;
  const weight = opts.weight ?? Math.max(1.25, size * 0.075);
  const totalW = measureVectorText(text, size, tracking, scaleX);
  let cursorX = align === "center" ? x - totalW / 2 : align === "right" ? x - totalW : x;

  const paintPass = (ox: number, oy: number, rCol: readonly [number, number, number], aMul: number, radius: number, feather: number) => {
    let cx = cursorX + ox;
    const cy = y + oy;
    for (let idx = 0; idx < text.length; idx++) {
      const g = glyphFor(text[idx]);
      for (const stroke of g.s) {
        if (stroke.length === 1) {
          const sx = cx + stroke[0][0] * size * scaleX;
          const sy = cy + stroke[0][1] * size;
          stampSegment(buf, canvasW, canvasH, sx, sy, sx, sy, radius, feather, rCol, aMul);
          continue;
        }
        for (let i = 0; i < stroke.length - 1; i++) {
          const x0 = cx + stroke[i][0] * size * scaleX;
          const y0 = cy + stroke[i][1] * size;
          const x1 = cx + stroke[i + 1][0] * size * scaleX;
          const y1 = cy + stroke[i + 1][1] * size;
          stampSegment(buf, canvasW, canvasH, x0, y0, x1, y1, radius, feather, rCol, aMul);
        }
      }
      cx += (g.w + tracking) * size * scaleX;
    }
  };

  if (shadow) {
    paintPass(0, Math.max(2, size * 0.055), [2, 4, 10], alpha * 0.78, weight * 1.65, 2.8);
  }
  paintPass(0, 0, color, alpha, weight, 0.95);
}

function stampSegment(
  buf: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  feather: number,
  color: readonly [number, number, number],
  alpha: number,
): void {
  const pad = radius + feather + 1;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
  const maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + pad));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
  const maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + pad));

  for (let py = minY; py <= maxY; py++) {
    const rowOff = py * w * 3;
    for (let px = minX; px <= maxX; px++) {
      const d = distToSeg(px + 0.5, py + 0.5, x0, y0, x1, y1);
      if (d >= radius + feather) continue;
      const cov = d <= radius ? 1 : 1 - (d - radius) / feather;
      const a = cov * alpha;
      const inv = 1 - a;
      const o = rowOff + px * 3;
      buf[o] = buf[o] * inv + color[0] * a;
      buf[o + 1] = buf[o + 1] * inv + color[1] * a;
      buf[o + 2] = buf[o + 2] * inv + color[2] * a;
    }
  }
}
