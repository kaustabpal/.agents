import type { ArtMotif, ArtPalette, Hero } from "./types.js";

export const W = 540;
export const H = 750;

export type RGB3 = readonly [number, number, number];

export interface PaletteSpec {
  id: ArtPalette;
  label: string;
  void: RGB3;
  deep: RGB3;
  mid: RGB3;
  primary: RGB3;
  secondary: RGB3;
  accent: RGB3;
  highlight: RGB3;
}

export const ALL_MOTIFS: readonly ArtMotif[] = [
  "cathedral",
  "astrolabe",
  "topography",
  "lattice",
  "vortex",
  "horizon",
  "circuit",
  "wavefield",
  "portal",
  "constellation",
  "monolith",
  "prism",
];

export const ALL_PALETTES: readonly ArtPalette[] = [
  "cyberpunk",
  "solar-noir",
  "jade-circuit",
  "ultraviolet",
  "glacial-forge",
  "crimson-protocol",
  "acid-matrix",
  "cobalt-gold",
  "ember-rose",
  "monochrome-chrome",
  "sunset-synth",
  "bioluminescent",
];

export const PALETTES: Record<ArtPalette, PaletteSpec> = {
  cyberpunk: {
    id: "cyberpunk",
    label: "Cyberpunk",
    void: [6, 9, 22],
    deep: [15, 22, 52],
    mid: [40, 32, 88],
    primary: [24, 240, 255],
    secondary: [255, 46, 136],
    accent: [210, 255, 58],
    highlight: [238, 252, 255],
  },
  "solar-noir": {
    id: "solar-noir",
    label: "Solar Noir",
    void: [11, 8, 12],
    deep: [34, 18, 24],
    mid: [82, 34, 32],
    primary: [255, 184, 72],
    secondary: [255, 78, 56],
    accent: [255, 232, 168],
    highlight: [255, 246, 224],
  },
  "jade-circuit": {
    id: "jade-circuit",
    label: "Jade Circuit",
    void: [4, 15, 18],
    deep: [10, 38, 44],
    mid: [20, 72, 74],
    primary: [34, 246, 184],
    secondary: [134, 114, 255],
    accent: [176, 255, 222],
    highlight: [236, 255, 248],
  },
  ultraviolet: {
    id: "ultraviolet",
    label: "Ultraviolet",
    void: [9, 6, 24],
    deep: [28, 16, 66],
    mid: [66, 28, 118],
    primary: [152, 92, 255],
    secondary: [255, 102, 210],
    accent: [104, 236, 255],
    highlight: [248, 238, 255],
  },
  "glacial-forge": {
    id: "glacial-forge",
    label: "Glacial Forge",
    void: [7, 14, 26],
    deep: [18, 36, 62],
    mid: [38, 68, 104],
    primary: [108, 232, 255],
    secondary: [255, 108, 72],
    accent: [216, 238, 255],
    highlight: [245, 252, 255],
  },
  "crimson-protocol": {
    id: "crimson-protocol",
    label: "Crimson Protocol",
    void: [12, 6, 10],
    deep: [38, 12, 20],
    mid: [88, 20, 34],
    primary: [255, 42, 78],
    secondary: [255, 146, 48],
    accent: [255, 216, 120],
    highlight: [255, 242, 244],
  },
  "acid-matrix": {
    id: "acid-matrix",
    label: "Acid Matrix",
    void: [5, 12, 8],
    deep: [12, 34, 22],
    mid: [24, 68, 42],
    primary: [62, 255, 122],
    secondary: [36, 214, 235],
    accent: [216, 255, 58],
    highlight: [238, 255, 242],
  },
  "cobalt-gold": {
    id: "cobalt-gold",
    label: "Cobalt Gold",
    void: [6, 10, 24],
    deep: [14, 28, 68],
    mid: [28, 56, 124],
    primary: [72, 152, 255],
    secondary: [255, 198, 68],
    accent: [255, 228, 134],
    highlight: [242, 248, 255],
  },
  "ember-rose": {
    id: "ember-rose",
    label: "Ember Rose",
    void: [16, 8, 16],
    deep: [44, 18, 36],
    mid: [94, 34, 64],
    primary: [255, 92, 136],
    secondary: [255, 178, 104],
    accent: [184, 162, 255],
    highlight: [255, 244, 248],
  },
  "monochrome-chrome": {
    id: "monochrome-chrome",
    label: "Liquid Chrome",
    void: [8, 10, 14],
    deep: [24, 28, 36],
    mid: [58, 66, 82],
    primary: [212, 226, 244],
    secondary: [72, 234, 255],
    accent: [242, 248, 255],
    highlight: [252, 254, 255],
  },
  "sunset-synth": {
    id: "sunset-synth",
    label: "Sunset Synth",
    void: [14, 8, 28],
    deep: [44, 18, 62],
    mid: [108, 34, 84],
    primary: [255, 116, 56],
    secondary: [255, 48, 152],
    accent: [255, 226, 98],
    highlight: [255, 246, 236],
  },
  bioluminescent: {
    id: "bioluminescent",
    label: "Bioluminescent",
    void: [4, 10, 22],
    deep: [10, 28, 56],
    mid: [22, 58, 98],
    primary: [20, 228, 255],
    secondary: [152, 92, 255],
    accent: [130, 255, 214],
    highlight: [236, 252, 255],
  },
};

export function getPalette(id: ArtPalette | undefined): PaletteSpec {
  return (id && PALETTES[id]) || PALETTES.cyberpunk;
}

function rotateHue(c: RGB3, deg: number): RGB3 {
  const rad = (deg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const k = 1 / 3;
  const sq = Math.sqrt(k);
  const m00 = cosA + (1 - cosA) * k;
  const m01 = k * (1 - cosA) - sq * sinA;
  const m02 = k * (1 - cosA) + sq * sinA;
  const m10 = k * (1 - cosA) + sq * sinA;
  const m11 = cosA + k * (1 - cosA);
  const m12 = k * (1 - cosA) - sq * sinA;
  const m20 = k * (1 - cosA) - sq * sinA;
  const m21 = k * (1 - cosA) + sq * sinA;
  const m22 = cosA + k * (1 - cosA);
  const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return [
    clamp255(c[0] * m00 + c[1] * m01 + c[2] * m02),
    clamp255(c[0] * m10 + c[1] * m11 + c[2] * m12),
    clamp255(c[0] * m20 + c[1] * m21 + c[2] * m22),
  ];
}

// Subtle deterministic per-user hue drift (±11 deg) so two cards sharing a palette still look distinct.
function driftPalette(pal: PaletteSpec, seed: number): PaletteSpec {
  if (pal.id === "monochrome-chrome") return pal;
  const deg = (((seed >>> 8) & 255) / 255 - 0.5) * 22;
  return {
    ...pal,
    deep: rotateHue(pal.deep, deg * 0.6),
    mid: rotateHue(pal.mid, deg * 0.8),
    primary: rotateHue(pal.primary, deg),
    secondary: rotateHue(pal.secondary, -deg * 0.7),
    accent: rotateHue(pal.accent, deg * 0.6),
  };
}

export function rgbHex(c: RGB3): number {
  return (c[0] << 16) | (c[1] << 8) | c[2];
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(a: RGB3, b: RGB3, t: number): [number, number, number] {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function addRgb(dst: [number, number, number], c: RGB3, w: number): void {
  dst[0] += c[0] * w;
  dst[1] += c[1] * w;
  dst[2] += c[2] * w;
}

function makeRng(seed: number) {
  let s = (seed || 0x9e3779b9) >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2i(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy, seed);
  const b = hash2i(ix + 1, iy, seed);
  const c = hash2i(ix, iy + 1, seed);
  const d = hash2i(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq, y * freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function ridged(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(vnoise(x * freq, y * freq, seed + i * 131) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5;
    freq *= 2.08;
  }
  return sum / norm;
}

function distToSeg(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const vx = x1 - x0;
  const vy = y1 - y0;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 1e-8 ? clamp01(((px - x0) * vx + (py - y0) * vy) / len2) : 0;
  return Math.hypot(px - (x0 + vx * t), py - (y0 + vy * t));
}

function packColor(r: number, g: number, b: number): number {
  const tone = (v: number) => {
    const x = Math.max(0, v) / 255;
    const mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    return Math.min(255, Math.max(0, Math.round(mapped * 255)));
  };
  return (tone(r) << 16) | (tone(g) << 8) | tone(b);
}

interface RenderParams {
  w: number;
  h: number;
  seed: number;
  pal: PaletteSpec;
  spread: number;
  alignment: number;
  contrast: number;
  echo: number;
}

function skyStars(u: number, v: number, seed: number, pal: PaletteSpec, out: [number, number, number], maxV = 0.62) {
  if (v > maxV) return;
  const gx = Math.floor(u * 68);
  const gy = Math.floor(v * 95);
  const h = hash2i(gx, gy, seed ^ 0x55aa);
  if (h > 0.986) {
    const lx = (u * 68 - gx) - 0.5;
    const ly = (v * 95 - gy) - 0.5;
    const dist = Math.hypot(lx, ly);
    const fade = (1 - smoothstep(0.32, maxV, v)) * Math.exp(-dist * dist * 42);
    const tint = h > 0.995 ? pal.accent : h > 0.991 ? pal.primary : pal.highlight;
    addRgb(out, tint, fade * 1.15);
  }
}

// 1. CATHEDRAL — Stepped cyber-brutalist monolith spires & celestial eclipse halo
function renderCathedral(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x101);
  const sunX = 0.5 + (rng() - 0.5) * 0.20;
  const sunY = 0.34 + (rng() - 0.5) * 0.06;
  const sunR = 0.12 + spread * 0.065;
  const silhouetteMode = Math.floor(rng() * 3); // 0: central spire, 1: twin towers, 2: ascending terrace

  interface Spire {
    x0: number; x1: number; top: number; slope: number; layer: number; slitFreq: number; slitSeed: number; litSide: number;
  }
  const spires: Spire[] = [];
  const totalCount = 13 + Math.floor(echo * 9);
  for (let layer = 0; layer < 3; layer++) {
    const count = Math.max(4, Math.floor(totalCount / (3 - layer * 0.35)));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const jitter = (rng() - 0.5) * (0.08 + (1 - alignment) * 0.07);
      const cx = clamp01(t + jitter);
      const distCenter = Math.abs(cx - 0.5);
      const archProfile = silhouetteMode === 0
        ? Math.exp(-distCenter * distCenter * 10) * 0.32 + Math.exp(-Math.pow(distCenter - 0.34, 2) * 28) * 0.14
        : silhouetteMode === 1
          ? Math.exp(-Math.pow(distCenter - 0.24, 2) * 26) * 0.34 + Math.exp(-distCenter * distCenter * 18) * 0.10
          : (0.28 * cx + 0.08 * Math.sin(cx * Math.PI * 2));
      const width = (0.032 + rng() * 0.052) * (1 + layer * 0.25);
      const top = 0.55 + layer * 0.09 - archProfile * (1.15 - layer * 0.22) - rng() * 0.09;
      spires.push({
        x0: cx - width * 0.5,
        x1: cx + width * 0.5,
        top: Math.max(0.18, top),
        slope: (rng() - 0.5) * (0.28 + (1 - alignment) * 0.45),
        layer,
        slitFreq: 24 + Math.floor(rng() * 34),
        slitSeed: Math.floor(rng() * 9999),
        litSide: cx < sunX ? 1 : -1,
      });
    }
  }
  spires.sort((a, b) => a.layer - b.layer);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - sunX) * (w / h);
      const dy = v - sunY;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      const cloud = fbm(u * 3.4 + 0.4, v * 3.2, seed + 17, 4);
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, 0.72, v));
      addRgb(col, pal.mid, cloud * (0.55 - v * 0.22));

      const rays = Math.pow(0.5 + 0.5 * Math.sin(ang * (7 + Math.floor(echo * 5)) + seed * 0.01), 3);
      const halo = Math.exp(-dist * 3.4);
      addRgb(col, pal.secondary, halo * (0.55 + rays * 0.45) * (0.55 + contrast * 0.35));
      addRgb(col, pal.primary, Math.exp(-dist * 6.5) * (0.75 + rays * 0.35));

      const ringDist = Math.abs(dist - sunR);
      const ring = Math.exp(-ringDist * ringDist * 1800);
      const outerRing = Math.exp(-Math.pow(dist - sunR * 1.38, 2) * 3200) * 0.45;
      if (dist < sunR * 0.97) {
        const innerMix = smoothstep(0, sunR, dist);
        const core = mixRgb(pal.void, pal.deep, innerMix * 0.7);
        col[0] = lerp(col[0], core[0], 0.85);
        col[1] = lerp(col[1], core[1], 0.85);
        col[2] = lerp(col[2], core[2], 0.85);
      }
      addRgb(col, pal.highlight, ring * 1.15);
      addRgb(col, pal.primary, ring * 0.7 + outerRing);
      skyStars(u, v, seed, pal, col, 0.55);

      for (const s of spires) {
        if (u < s.x0 - 0.004 || u > s.x1 + 0.004) continue;
        const frac = clamp01((u - s.x0) / (s.x1 - s.x0));
        const roofY = s.top + (frac - 0.5) * s.slope * (s.x1 - s.x0);
        const edgeX = smoothstep(s.x0 - 0.0025, s.x0 + 0.0025, u) * (1 - smoothstep(s.x1 - 0.0025, s.x1 + 0.0025, u));
        const edgeY = smoothstep(roofY - 0.0025, roofY + 0.0025, v);
        const mask = edgeX * edgeY;
        if (mask <= 0.002) continue;

        const depthFog = s.layer === 0 ? 0.52 : s.layer === 1 ? 0.28 : 0.06;
        const faceShade = s.litSide > 0 ? smoothstep(0.45, 1.0, frac) : smoothstep(0.55, 0.0, frac);
        const baseColor = mixRgb(pal.void, pal.deep, 0.32 + depthFog * 0.72);
        const litColor = mixRgb(baseColor, pal.mid, 0.40 + faceShade * 0.38);
        const mist = smoothstep(roofY, 0.92, v) * (0.28 - s.layer * 0.08);
        col[0] = lerp(col[0], lerp(litColor[0], pal.deep[0], mist), mask);
        col[1] = lerp(col[1], lerp(litColor[1], pal.deep[1], mist), mask);
        col[2] = lerp(col[2], lerp(litColor[2], pal.deep[2], mist), mask);

        const roofEdge = Math.exp(-Math.pow((v - roofY) * 240, 2)) * edgeX;
        const sideEdge = (s.litSide > 0 ? Math.exp(-Math.pow((1 - frac) * 34, 2)) : Math.exp(-Math.pow(frac * 34, 2))) * edgeY;
        const rimColor = s.layer === 2 ? pal.primary : s.layer === 1 ? pal.secondary : pal.accent;
        addRgb(col, rimColor, (roofEdge * 0.95 + sideEdge * 0.65) * (1 - depthFog * 0.55));

        if (mask > 0.8 && frac > 0.18 && frac < 0.82 && v > roofY + 0.015 && v < 0.78) {
          const row = Math.floor(v * s.slitFreq);
          const rowFrac = (v * s.slitFreq) - row;
          if (rowFrac < 0.15 && hash2i(row, s.slitSeed, seed) > 0.58) {
            addRgb(col, s.layer === 2 ? pal.accent : pal.primary, (1 - depthFog) * (0.35 + contrast * 0.45));
          }
        }
      }

      const scrim = smoothstep(0.62, 0.96, v) * 0.78;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 2. ASTROLABE — Precision celestial armillary rings & geometric core
function renderAstrolabe(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x202);
  const cx = 0.5 + (rng() - 0.5) * 0.08;
  const cy = 0.42 + (rng() - 0.5) * 0.05;
  const aspect = w / h;

  const ringCount = 5 + Math.floor(echo * 4);
  const rings = Array.from({ length: ringCount }, (_, i) => {
    const r = 0.10 + (i / ringCount) * (0.28 + spread * 0.08);
    const tilt = (rng() - 0.5) * Math.PI * (0.95 - alignment * 0.4);
    const squash = 0.30 + rng() * 0.62;
    const ticks = 18 + Math.floor(rng() * 36);
    const nodeAng = rng() * Math.PI * 2;
    return {
      r, cosT: Math.cos(tilt), sinT: Math.sin(tilt), squash, ticks, nodeAng,
      accent: i % 3 === 0 ? pal.primary : i % 3 === 1 ? pal.secondary : pal.accent,
    };
  });
  const coreR = 0.052 + spread * 0.022;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      const n1 = fbm(u * 2.8 + 1.2, v * 3.2 - 0.5, seed + 11, 4);
      const n2 = fbm(u * 4.5 + n1 * 1.1, v * 4.5 - n1 * 0.9, seed + 29, 4);
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, 0.9, n1));
      addRgb(col, pal.mid, Math.pow(n2, 1.8) * 0.65);
      addRgb(col, pal.secondary, Math.exp(-dist * 2.8) * n2 * (0.55 + contrast * 0.3));
      addRgb(col, pal.primary, Math.pow(Math.abs(Math.cos(ang * 4)), 36) * Math.exp(-dist * 2.2) * 0.32);

      for (const ring of rings) {
        const rx = dx * ring.cosT - dy * ring.sinT;
        const ry = (dx * ring.sinT + dy * ring.cosT) / ring.squash;
        const er = Math.hypot(rx, ry);
        const eDist = Math.abs(er - ring.r);
        const line = Math.exp(-eDist * eDist * 75000);
        const glow = Math.exp(-eDist * eDist * 3200) * 0.18;
        const eAng = Math.atan2(ry, rx);
        const tickBand = Math.abs(er - ring.r) < 0.008 ? Math.pow(0.5 + 0.5 * Math.cos(eAng * ring.ticks), 22) * 0.55 : 0;
        addRgb(col, ring.accent, line * 0.95 + glow + tickBand * 0.65);
        addRgb(col, pal.highlight, line * 0.45);

        const nx = Math.cos(ring.nodeAng) * ring.r;
        const ny = Math.sin(ring.nodeAng) * ring.r;
        const nDist = Math.hypot(rx - nx, (ry - ny) * ring.squash);
        if (nDist < 0.04) {
          addRgb(col, pal.highlight, Math.exp(-nDist * nDist * 14000) * 1.25);
          addRgb(col, ring.accent, Math.exp(-nDist * nDist * 2200) * 0.6);
        }
      }

      const octDist = Math.max(Math.abs(dx) + Math.abs(dy), Math.max(Math.abs(dx), Math.abs(dy)) * 1.414);
      addRgb(col, pal.primary, Math.exp(-dist * 9.5) * 0.95);
      addRgb(col, pal.highlight, Math.exp(-octDist * octDist * 900) * 1.25);
      addRgb(col, pal.accent, Math.exp(-Math.pow(octDist - coreR, 2) * 18000) * 1.1);
      skyStars(u, v, seed, pal, col, 0.74);

      if (v > 0.6) {
        const gz = (v - 0.56) * 4.5;
        const gx = (u - 0.5) / Math.max(0.08, gz);
        const gridLine = Math.max(
          Math.pow(Math.abs(Math.cos(gx * Math.PI * 3)), 34),
          Math.pow(Math.abs(Math.cos(Math.log(Math.max(0.05, gz)) * Math.PI * 3)), 34),
        );
        addRgb(col, pal.primary, gridLine * smoothstep(0.6, 0.75, v) * (1 - smoothstep(0.76, 0.96, v)) * 0.25);
      }

      const scrim = smoothstep(0.62, 0.95, v) * 0.74;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 3. TOPOGRAPHY — Layered ridged alpine ranges & glowing elevation isolines
function renderTopography(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x303);
  const moonX = 0.5 + (rng() - 0.5) * 0.34;
  const moonY = 0.25 + (rng() - 0.5) * 0.06;
  const moonR = 0.08 + spread * 0.035;
  const layers = 6 + Math.floor(echo * 2);

  const ridges: Float32Array[] = [];
  for (let l = 0; l < layers; l++) {
    const arr = new Float32Array(w);
    const base = 0.38 + (l / layers) * 0.34;
    const amp = (0.14 + spread * 0.06) * (1 - l * 0.06);
    const freq = 2.4 + l * 0.75 + (1 - alignment) * 1.4;
    const phase = rng() * 12;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const centerPeak = l < 3 ? Math.exp(-Math.pow((u - 0.5) * 3.1, 2)) * 0.11 : -Math.exp(-Math.pow((u - 0.5) * 4.2, 2)) * 0.05;
      arr[x] = base - ridged(u * freq + phase, l * 2.1 + 0.3, seed + l * 71, 4) * amp - centerPeak;
    }
    ridges.push(arr);
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - moonX) * (w / h);
      const dy = v - moonY;
      const mDist = Math.hypot(dx, dy);

      const skyGrad = smoothstep(0.0, 0.58, v);
      const col = mixRgb(pal.deep, pal.mid, skyGrad * 0.85);
      const cloudField = fbm(u * 3.2 - v * 0.6, v * 5.2, seed + 53, 4);
      addRgb(col, pal.secondary, smoothstep(0.42, 0.74, cloudField) * (1 - smoothstep(0.45, 0.68, v)) * 0.38);
      addRgb(col, pal.primary, smoothstep(0.58, 0.84, cloudField) * (1 - skyGrad * 0.4) * 0.32);

      addRgb(col, pal.primary, Math.exp(-mDist * 4.2) * 0.55);
      addRgb(col, pal.accent, Math.exp(-mDist * 8.5) * 0.45);
      const mEdge = 1 - smoothstep(moonR - 0.004, moonR + 0.004, mDist);
      if (mEdge > 0.001) {
        const cres = Math.hypot(dx - moonR * 0.34, dy + moonR * 0.12);
        const lit = smoothstep(moonR * 0.82, moonR * 0.96, cres);
        const mCol = mixRgb(pal.deep, pal.highlight, 0.25 + lit * 0.75);
        col[0] = lerp(col[0], mCol[0], mEdge * 0.92);
        col[1] = lerp(col[1], mCol[1], mEdge * 0.92);
        col[2] = lerp(col[2], mCol[2], mEdge * 0.92);
      }
      skyStars(u, v, seed, pal, col, 0.42);

      for (let l = 0; l < layers; l++) {
        const ry = ridges[l][x];
        if (v < ry) continue;
        const depthT = l / Math.max(1, layers - 1);
        const slopeBase = mixRgb(pal.mid, pal.void, 0.38 + depthT * 0.58);
        const fog = Math.exp(-(v - ry) * 14) * (0.48 - depthT * 0.22);
        col[0] = lerp(slopeBase[0], pal.primary[0] * 0.35 + pal.deep[0] * 0.65, fog);
        col[1] = lerp(slopeBase[1], pal.primary[1] * 0.35 + pal.deep[1] * 0.65, fog);
        col[2] = lerp(slopeBase[2], pal.primary[2] * 0.35 + pal.deep[2] * 0.65, fog);

        const crest = Math.exp(-Math.pow((v - ry) * 210, 2));
        addRgb(col, l % 2 === 0 ? pal.primary : pal.secondary, crest * (0.65 + contrast * 0.45));

        const elev = (v - ry) * (24 + echo * 12) + fbm(u * 5, v * 5, seed + l * 19, 2) * 1.4;
        const isoline = Math.pow(Math.abs(Math.cos(elev * Math.PI)), 28);
        addRgb(col, l >= layers - 2 ? pal.accent : pal.primary, isoline * (0.24 + depthT * 0.24) * (1 - smoothstep(0.68, 0.92, v)));
      }

      const scrim = smoothstep(0.63, 0.96, v) * 0.78;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 4. LATTICE — Multi-shape faceted Voronoi glass (full-bleed mosaic, hexagon, diagonal shard, or crystal)
function renderLattice(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x404);
  const aspect = w / h;
  const cx = 0.5;
  const cy = 0.44;
  const shapeKind = Math.floor(rng() * 4); // 0: full-bleed mosaic, 1: hexagon, 2: diagonal shard, 3: diamond crystal
  const tilt = (rng() - 0.5) * 0.65;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const ptCount = shapeKind === 0 ? 40 + Math.floor(echo * 20) : 26 + Math.floor(echo * 18);
  const pts = Array.from({ length: ptCount }, (_, i) => {
    if (shapeKind === 0) {
      return { x: rng(), y: rng(), shade: rng(), tint: rng() };
    }
    const ring = i < 12 ? 0.14 + rng() * 0.14 : 0.24 + rng() * 0.36;
    const ang = (i / ptCount) * Math.PI * 2 + (rng() - 0.5) * (0.5 + (1 - alignment) * 0.6);
    return {
      x: cx + Math.cos(ang) * ring / aspect,
      y: cy + Math.sin(ang) * ring * 1.15,
      shade: rng(),
      tint: rng(),
    };
  });

  const crystalR = 0.25 + spread * 0.06;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const radial = Math.hypot(dx, dy);

      let d1 = 1e9, d2 = 1e9;
      let best = pts[0];
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const d = Math.hypot((u - pt.x) * aspect, v - pt.y);
        if (d < d1) { d2 = d1; d1 = d; best = pt; }
        else if (d < d2) d2 = d;
      }
      const seam = d2 - d1;

      // Varied silhouette distance field (no longer always a diamond!)
      let shapeDist = 0;
      if (shapeKind === 0) {
        shapeDist = -1; // Full-bleed stained-glass Voronoi mosaic!
      } else if (shapeKind === 1) {
        // Hexagon
        const ax = Math.abs(dx), ay = Math.abs(dy);
        shapeDist = Math.max(ax * 0.866025 + ay * 0.5, ay) - crystalR * 0.88;
      } else if (shapeKind === 2) {
        // Tilted architectural shard slab
        const rx = dx * cosT - dy * sinT;
        const ry = dx * sinT + dy * cosT;
        shapeDist = Math.max(Math.abs(rx) * 1.55, Math.abs(ry) * 0.78) - crystalR * 0.92;
      } else {
        // Diamond
        shapeDist = (Math.abs(dx) * 1.25 + Math.abs(dy) * 0.88) - crystalR;
      }

      const inside = shapeDist < 0;
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, 0.85, 1 - radial));
      addRgb(col, pal.secondary, Math.exp(-radial * 3.2) * 0.45);
      addRgb(col, pal.primary, Math.exp(-radial * 5.2) * 0.55);

      if (inside) {
        const falloff = shapeKind === 0 ? (1 - smoothstep(0.18, 0.65, radial) * 0.55) : 1;
        const facetBase = mixRgb(pal.void, pal.mid, (0.20 + best.shade * 0.75) * falloff);
        const facetAccent = best.tint > 0.62 ? pal.primary : best.tint > 0.28 ? pal.secondary : pal.accent;
        const dirLight = clamp01(0.55 - ((u - best.x) * 3.5 + (v - best.y) * 3.5));
        const specular = Math.pow(dirLight, 2.2) * (0.28 + contrast * 0.35) * falloff;
        col[0] = lerp(facetBase[0], facetAccent[0], 0.14 + specular * 0.5);
        col[1] = lerp(facetBase[1], facetAccent[1], 0.14 + specular * 0.5);
        col[2] = lerp(facetBase[2], facetAccent[2], 0.14 + specular * 0.5);

        addRgb(col, pal.highlight, Math.exp(-seam * 340) * 0.85 * falloff);
        addRgb(col, pal.primary, Math.exp(-seam * 95) * 0.35 * falloff);
        addRgb(col, pal.accent, Math.exp(-radial * 10.0) * 0.55);
      } else {
        addRgb(col, pal.primary, Math.exp(-seam * 320) * Math.exp(-Math.max(0, shapeDist) * 5.2) * 0.55);
        skyStars(u, v, seed, pal, col, 0.72);
      }

      if (shapeKind !== 0) {
        addRgb(col, pal.highlight, Math.exp(-Math.pow(shapeDist * 260, 2)) * 1.0);
        addRgb(col, pal.primary, Math.exp(-Math.pow(shapeDist * 55, 2)) * 0.38);
      }

      const scrim = smoothstep(0.64, 0.95, v) * 0.76;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 5. VORTEX — Sculptural silky domain-warped aurora ribbons
function renderVortex(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x505);
  const aspect = w / h;
  const cx = 0.5 + (rng() - 0.5) * 0.14;
  const cy = 0.42 + (rng() - 0.5) * 0.08;
  const dir = rng() > 0.5 ? 1 : -1;
  const swirlStrength = dir * (2.5 + spread * 2.4);
  const ribbonFreq = 4.2 + echo * 3.8;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      const twist = ang + swirlStrength * Math.exp(-r * 2.1);
      const sx = Math.cos(twist) * r * 3.2;
      const sy = Math.sin(twist) * r * 3.2;
      const qx = fbm(sx + 1.3, sy + 0.7, seed + 11, 3);
      const qy = fbm(sx - 1.7, sy + 2.1, seed + 37, 3);
      const warpAmt = 0.75 + (1 - alignment) * 0.85;
      const field = fbm(sx + qx * warpAmt, sy + qy * warpAmt, seed + 73, 4);

      const col = mixRgb(pal.void, pal.deep, smoothstep(0.15, 0.85, field));
      const ribbon = Math.pow(0.5 + 0.5 * Math.sin(field * Math.PI * ribbonFreq + r * 6), 5);
      const ribbon2 = Math.pow(0.5 + 0.5 * Math.cos(field * Math.PI * (ribbonFreq * 0.65) - twist * 2), 6);
      const envelope = Math.exp(-r * 1.85);

      addRgb(col, pal.mid, field * envelope * 0.85);
      addRgb(col, pal.primary, ribbon * envelope * (0.95 + contrast * 0.45));
      addRgb(col, pal.secondary, ribbon2 * envelope * (0.85 + contrast * 0.35));
      addRgb(col, pal.accent, Math.pow(ribbon * ribbon2, 0.7) * envelope * 1.1);
      addRgb(col, pal.highlight, Math.exp(-r * r * 110) * 1.35);
      addRgb(col, pal.primary, Math.exp(-Math.pow((r - 0.14) * 32, 2)) * 0.45);
      skyStars(u, v, seed, pal, col, 0.68);

      const scrim = smoothstep(0.63, 0.96, v) * 0.78;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 6. HORIZON — Ringed cyber-sun over reflective perspective grid waters
function renderHorizon(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const aspect = w / h;
  const horizonY = 0.56;
  const rng = makeRng(seed ^ 0x606);
  const sunX = 0.5 + (rng() - 0.5) * 0.16;
  const sunY = 0.37;
  const sunR = 0.16 + spread * 0.04;
  const ringTilt = (rng() - 0.5) * 0.48;
  const cosT = Math.cos(ringTilt);
  const sinT = Math.sin(ringTilt);

  const silhouette = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const u = x / w;
    const flanks = Math.pow(Math.abs(u - 0.5) * 2, 1.45);
    const crag = ridged(u * (5.2 + echo * 2.5) + 0.7, 1.3, seed + 88, 4);
    silhouette[x] = horizonY - (0.015 + flanks * 0.13) * (0.45 + crag * 0.85);
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, horizonY, v));

      if (v <= horizonY) {
        const dx = (u - sunX) * aspect;
        const dy = v - sunY;
        const dist = Math.hypot(dx, dy);

        const cloud = fbm(u * 3.6, v * 4.8, seed + 23, 4);
        addRgb(col, pal.mid, cloud * 0.55);
        addRgb(col, pal.secondary, Math.exp(-Math.abs(v - horizonY) * 7.5) * (0.55 + contrast * 0.25));
        addRgb(col, pal.primary, Math.exp(-dist * 3.6) * 0.55);

        const rx = dx * cosT - dy * sinT;
        const ry = (dx * sinT + dy * cosT) * 4.4;
        const rDist = Math.abs(Math.hypot(rx, ry) - sunR * 1.55);
        const ringGlow = Math.exp(-rDist * rDist * 3800);
        addRgb(col, pal.accent, ringGlow * 0.85);

        const sunEdge = 1 - smoothstep(sunR - 0.004, sunR + 0.004, dist);
        if (sunEdge > 0.001) {
          const sunT = clamp01((v - (sunY - sunR)) / (sunR * 2));
          const sliceWave = Math.sin(sunT * Math.PI * (14 + Math.floor(echo * 6)));
          const sliceThresh = -(1 - sunT) * 0.7;
          const sliceMask = sunT <= 0.52 ? 1 : smoothstep(sliceThresh - 0.08, sliceThresh + 0.08, sliceWave);
          const alpha = sunEdge * sliceMask;
          if (alpha > 0.001) {
            const sunCol = mixRgb(pal.highlight, pal.secondary, Math.pow(sunT, 1.15));
            const sunCol2 = mixRgb(sunCol, pal.primary, Math.pow(1 - sunT, 2.2) * 0.45);
            col[0] = lerp(col[0], sunCol2[0], alpha);
            col[1] = lerp(col[1], sunCol2[1], alpha);
            col[2] = lerp(col[2], sunCol2[2], alpha);
          }
        }
        addRgb(col, pal.primary, ringGlow * (dy > 0 ? 0.65 : 0.15));
        skyStars(u, v, seed, pal, col, horizonY - 0.08);

        const silMask = smoothstep(silhouette[x] - 0.003, silhouette[x] + 0.003, v);
        if (silMask > 0.001) {
          col[0] = lerp(col[0], pal.void[0] * 1.05, silMask);
          col[1] = lerp(col[1], pal.void[1] * 1.05, silMask);
          col[2] = lerp(col[2], pal.void[2] * 1.05, silMask);
          addRgb(col, pal.primary, Math.exp(-Math.pow((v - silhouette[x]) * 260, 2)) * 0.85);
        }
      } else {
        const depth = Math.max(0.008, v - horizonY);
        const gx = (u - 0.5) / depth;
        const gz = 1 / depth;
        const ripple = (vnoise(u * 18, gz * 0.9, seed + 41) - 0.5) * (0.04 + (1 - alignment) * 0.05);
        const reflWidth = 0.08 + depth * 0.32;
        const refl = Math.exp(-Math.pow((u - sunX + ripple) / reflWidth, 2));
        const sparkle = Math.pow(0.5 + 0.5 * Math.sin(gz * 3.2 + ripple * 40), 6);
        addRgb(col, pal.secondary, refl * (0.55 + sparkle * 0.45) * (1 - depth * 1.1));
        addRgb(col, pal.primary, refl * sparkle * 0.75 * (1 - depth * 0.9));

        const vxLine = Math.pow(Math.abs(Math.cos(gx * Math.PI * 0.65)), 38);
        const hzLine = Math.pow(Math.abs(Math.cos(gz * Math.PI * 0.45)), 34);
        const gridMask = smoothstep(0.0, 0.06, depth) * (1 - smoothstep(0.18, 0.42, depth));
        addRgb(col, pal.primary, Math.max(vxLine, hzLine) * gridMask * (0.65 + contrast * 0.3));
        addRgb(col, pal.accent, Math.exp(-depth * 32) * 0.7);
      }

      const scrim = smoothstep(0.64, 0.96, v) * 0.78;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 7. CIRCUIT — Cyberpunk silicon processor die & radiating octilinear PCB bus traces
function renderCircuit(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x707);
  const aspect = w / h;
  const cx = 0.5;
  const cy = 0.44;
  const dieHalf = 0.105 + spread * 0.025;

  // Build clean octilinear (orthogonal + 45-deg) PCB traces radiating from the central die
  interface TraceSeg { x0: number; y0: number; x1: number; y1: number; hot: number; width: number; }
  interface ViaPad { x: number; y: number; r: number; accent: number; }
  const segs: TraceSeg[] = [];
  const pads: ViaPad[] = [];
  const pinsPerSide = 6 + Math.floor(echo * 4);

  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < pinsPerSide; i++) {
      const t = ((i + 0.5) / pinsPerSide - 0.5) * 1.75;
      const hot = rng() > 0.65 ? 2 : rng() > 0.35 ? 1 : 0;
      const sw = 0.0022 + (hot === 2 ? 0.0014 : 0);
      let x0 = cx, y0 = cy;
      let dx = 0, dy = 0;
      if (side === 0) { x0 = cx + t * dieHalf / aspect; y0 = cy - dieHalf; dy = -1; }
      else if (side === 1) { x0 = cx + t * dieHalf / aspect; y0 = cy + dieHalf; dy = 1; }
      else if (side === 2) { x0 = cx - dieHalf / aspect; y0 = cy + t * dieHalf; dx = -1; }
      else { x0 = cx + dieHalf / aspect; y0 = cy + t * dieHalf; dx = 1; }

      const len1 = 0.045 + rng() * 0.095;
      const x1 = x0 + (dx * len1) / aspect;
      const y1 = y0 + dy * len1;
      segs.push({ x0, y0, x1, y1, hot, width: sw });

      // 45-degree chamfer dogleg
      const turn = (t >= 0 ? 1 : -1) * (0.04 + rng() * 0.09);
      const x2 = x1 + ((dx !== 0 ? dx * Math.abs(turn) : turn)) / aspect;
      const y2 = y1 + (dy !== 0 ? dy * Math.abs(turn) : turn);
      segs.push({ x0: x1, y0: y1, x1: x2, y1: y2, hot, width: sw });

      // Final bus run outward
      const len3 = 0.08 + rng() * 0.22;
      const x3 = x2 + (dx * len3) / aspect;
      const y3 = y2 + dy * len3;
      segs.push({ x0: x2, y0: y2, x1: x3, y1: y3, hot, width: sw });
      pads.push({ x: x3, y: y3, r: 0.009 + rng() * 0.006, accent: hot });
      if (rng() > 0.55) pads.push({ x: x2, y: y2, r: 0.006, accent: hot });
    }
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const r = Math.hypot(dx, dy);

      // Subtle silicon wafer substrate micro-grid
      const col = mixRgb(pal.void, pal.deep, Math.exp(-r * 2.1) * 0.85);
      const microX = Math.pow(Math.abs(Math.cos(u * 44 * Math.PI)), 28);
      const microY = Math.pow(Math.abs(Math.cos(v * 60 * Math.PI)), 28);
      addRgb(col, pal.primary, Math.max(microX, microY) * 0.08);
      addRgb(col, pal.secondary, Math.exp(-r * 3.4) * 0.35);

      // Traces & via pads
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const d = distToSeg(u * aspect, v, s.x0 * aspect, s.y0, s.x1 * aspect, s.y1);
        if (d > 0.022) continue;
        const c = s.hot === 2 ? pal.accent : s.hot === 1 ? pal.secondary : pal.primary;
        const core = 1 - smoothstep(s.width * 0.6, s.width * 1.8, d);
        const glow = Math.exp(-d * d * 9000) * (0.28 + contrast * 0.25);
        addRgb(col, c, core * 0.92 + glow);
        if (core > 0.5) addRgb(col, pal.highlight, core * 0.32);
      }
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        const d = Math.hypot((u - pad.x) * aspect, v - pad.y);
        if (d > pad.r * 3.2) continue;
        const c = pad.accent === 2 ? pal.accent : pad.accent === 1 ? pal.secondary : pal.primary;
        const ring = Math.exp(-Math.pow((d - pad.r) * 340, 2));
        const fill = 1 - smoothstep(pad.r * 0.45, pad.r * 0.65, d);
        addRgb(col, c, ring * 1.1 + Math.exp(-d * d * 4500) * 0.45);
        addRgb(col, pal.highlight, fill * 0.85);
      }

      // Central chamfered silicon processor die
      const dieBox = Math.max(Math.abs(dx), Math.abs(dy), (Math.abs(dx) + Math.abs(dy)) * 0.78);
      if (dieBox < dieHalf) {
        const dieBase = mixRgb(pal.void, pal.mid, 0.38 + (1 - dieBox / dieHalf) * 0.35);
        col[0] = dieBase[0]; col[1] = dieBase[1]; col[2] = dieBase[2];
        // Internal silicon core blocks
        const gx = Math.abs(Math.sin(dx * 65)) < 0.14 || Math.abs(Math.sin(dy * 65)) < 0.14;
        if (gx && dieBox < dieHalf * 0.78) addRgb(col, pal.primary, 0.35);
        addRgb(col, pal.accent, Math.exp(-r * 16) * 0.95);
        addRgb(col, pal.highlight, Math.exp(-r * 28) * 0.9);
      }
      addRgb(col, pal.primary, Math.exp(-Math.pow((dieBox - dieHalf) * 260, 2)) * 1.25);
      addRgb(col, pal.highlight, Math.exp(-Math.pow((dieBox - dieHalf * 0.82) * 320, 2)) * 0.75);

      const scrim = smoothstep(0.65, 0.96, v) * 0.78;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 8. WAVEFIELD — Joy Division / sculptural 3D harmonic interference ribbons
function renderWavefield(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x808);
  const waveCount = 15 + Math.floor(echo * 6);
  const phase = rng() * Math.PI * 2;
  const freq = 3.2 + (1 - alignment) * 3.0;
  const peakShift = (rng() - 0.5) * 0.24;

  // Precompute all wave heights across X
  const waves: Float32Array[] = [];
  for (let i = 0; i < waveCount; i++) {
    const arr = new Float32Array(w);
    const baseY = 0.20 + (i / (waveCount - 1)) * 0.62;
    const bell = Math.sin((i / (waveCount - 1)) * Math.PI);
    const amp = (0.045 + spread * 0.055) * (0.35 + bell * 0.95);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const env = Math.exp(-Math.pow((u - (0.5 + peakShift * Math.sin(i * 0.35))) * 3.0, 2));
      const n = fbm(u * freq + phase, i * 0.42 + 1.1, seed + 31, 3);
      const harm = 0.5 + 0.5 * Math.sin(u * Math.PI * (5 + i * 0.15) + phase + n * 4.2);
      arr[x] = baseY - env * (n * 0.65 + harm * 0.35) * amp;
    }
    waves.push(arr);
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, 0.7, v) * 0.75);
      addRgb(col, pal.mid, Math.exp(-Math.hypot(u - 0.5, v - 0.44) * 2.8) * 0.45);
      skyStars(u, v, seed, pal, col, 0.35);

      // Painter's order from back to front so each glowing ridge cleanly occludes waves behind it!
      for (let i = 0; i < waveCount; i++) {
        const wy = waves[i][x];
        const dy = v - wy;
        if (dy < -0.025) continue;
        const t = i / Math.max(1, waveCount - 1);
        const ridgeColor = t < 0.5
          ? mixRgb(pal.primary, pal.secondary, t * 2)
          : mixRgb(pal.secondary, pal.accent, (t - 0.5) * 2);

        if (dy >= 0) {
          // Dark shaded valley beneath the wave crest
          const shade = Math.exp(-dy * 18);
          const body = mixRgb(pal.void, pal.deep, 0.3 + shade * 0.55);
          col[0] = body[0]; col[1] = body[1]; col[2] = body[2];
          addRgb(col, ridgeColor, shade * (0.28 + contrast * 0.2));
        }
        // Crisp luminous ribbon crest
        const line = Math.exp(-Math.pow(dy * 250, 2));
        const halo = Math.exp(-Math.pow(dy * 65, 2)) * 0.32;
        addRgb(col, ridgeColor, line * 1.1 + halo);
        addRgb(col, pal.highlight, line * 0.55);
      }

      const scrim = smoothstep(0.68, 0.96, v) * 0.80;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 5;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 9. PORTAL — Infinite recursive perspective polygon tunnel
function renderPortal(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x909);
  const aspect = w / h;
  const cx = 0.5 + (rng() - 0.5) * 0.10;
  const cy = 0.43 + (rng() - 0.5) * 0.06;
  const sides = [3, 4, 5, 6, 8][Math.floor(rng() * 5)];
  const twistRate = (rng() > 0.5 ? 1 : -1) * (0.08 + (1 - alignment) * 0.24);
  const ringFreq = 6.5 + echo * 5.0;
  const baseRot = rng() * Math.PI * 2;
  const sector = (Math.PI * 2) / sides;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const r = Math.max(0.003, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);

      // Perspective depth Z = log(r) with rotating regular N-gon distance field
      const depth = -Math.log(r);
      const rotAng = ang + baseRot + depth * twistRate;
      const localA = ((rotAng % sector) + sector) % sector - sector * 0.5;
      const polyR = r * Math.cos(localA) / Math.cos(sector * 0.5);
      const polyDepth = -Math.log(Math.max(0.004, polyR));

      // Alternating corridor rings in perspective depth
      const ringCoord = polyDepth * ringFreq;
      const ringFrac = ringCoord - Math.floor(ringCoord);
      const ringIdx = Math.floor(ringCoord);
      const ringEdge = Math.exp(-Math.pow(Math.min(ringFrac, 1 - ringFrac) * 22, 2));

      // Glowing corner ribs extending into infinity
      const cornerDist = Math.abs(Math.abs(localA) - sector * 0.5) * r * 6.5;
      const rib = Math.exp(-cornerDist * cornerDist * 90);

      const wallCol = ringIdx % 2 === 0 ? pal.deep : pal.mid;
      const fog = Math.exp(-r * (2.4 - spread * 0.7));
      const col = mixRgb(pal.void, wallCol, 0.35 + fog * 0.55);

      const accent = ringIdx % 3 === 0 ? pal.primary : ringIdx % 3 === 1 ? pal.secondary : pal.accent;
      addRgb(col, accent, ringEdge * (0.95 + contrast * 0.45) * (0.35 + fog * 0.85));
      addRgb(col, pal.primary, rib * (0.65 + fog * 0.45));
      addRgb(col, pal.highlight, ringEdge * fog * 0.65);

      // Radiant vanishing core singularity
      addRgb(col, pal.highlight, Math.exp(-r * r * 360) * 1.5);
      addRgb(col, pal.accent, Math.exp(-r * 12) * 0.95);

      const scrim = smoothstep(0.65, 0.96, v) * 0.76;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 10. CONSTELLATION — Luminous network graph topology over deep-space nebula
function renderConstellation(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, contrast, echo } = p;
  const rng = makeRng(seed ^ 0xa0a);
  const aspect = w / h;
  const nodeCount = 22 + Math.floor(echo * 12);

  const nodes = Array.from({ length: nodeCount }, (_, i) => {
    const isHub = i < 4;
    const rad = isHub ? 0.08 + rng() * 0.14 : 0.14 + rng() * 0.34;
    const ang = rng() * Math.PI * 2;
    return {
      x: clamp01(0.5 + (Math.cos(ang) * rad) / aspect),
      y: clamp01(0.44 + Math.sin(ang) * rad * 1.15),
      hub: isHub,
      size: isHub ? 0.014 + rng() * 0.008 : 0.005 + rng() * 0.005,
      colorIdx: i % 3,
    };
  });

  // Connect each node to its 2-3 nearest neighbors for a clean crisp graph topology
  interface Edge { a: number; b: number; bright: boolean; }
  const edges: Edge[] = [];
  const edgeSeen = new Set<string>();
  const maxDist = 0.22 + spread * 0.08;
  for (let i = 0; i < nodes.length; i++) {
    const dists = nodes
      .map((n, j) => ({ j, d: i === j ? 1e9 : Math.hypot((nodes[i].x - n.x) * aspect, nodes[i].y - n.y) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, nodes[i].hub ? 4 : 2);
    for (const { j, d } of dists) {
      if (d > maxDist) continue;
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (edgeSeen.has(key)) continue;
      edgeSeen.add(key);
      edges.push({ a: i, b: j, bright: nodes[i].hub || nodes[j].hub });
    }
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n1 = fbm(u * 2.6 + 0.3, v * 3.0 - 0.2, seed + 19, 4);
      const n2 = fbm(u * 4.4 + n1, v * 4.6 - n1, seed + 47, 3);
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.15, 0.85, n1));
      addRgb(col, pal.mid, Math.pow(n2, 1.7) * 0.65);
      addRgb(col, pal.secondary, Math.exp(-Math.hypot((u - 0.5) * aspect, v - 0.44) * 2.5) * n2 * 0.45);
      skyStars(u, v, seed, pal, col, 0.80);

      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const na = nodes[e.a], nb = nodes[e.b];
        const d = distToSeg(u * aspect, v, na.x * aspect, na.y, nb.x * aspect, nb.y);
        if (d > 0.018) continue;
        const c = e.bright ? pal.primary : pal.secondary;
        addRgb(col, c, Math.exp(-d * d * 260000) * (e.bright ? 0.95 : 0.6) + Math.exp(-d * d * 8000) * 0.16);
      }

      for (let i = 0; i < nodes.length; i++) {
        const nd = nodes[i];
        const d = Math.hypot((u - nd.x) * aspect, v - nd.y);
        if (d > 0.09) continue;
        const c = nd.colorIdx === 0 ? pal.primary : nd.colorIdx === 1 ? pal.secondary : pal.accent;
        addRgb(col, c, Math.exp(-d * d / (nd.size * nd.size * 3.5)) * (0.8 + contrast * 0.4));
        addRgb(col, pal.highlight, Math.exp(-d * d / (nd.size * nd.size * 0.45)) * 1.4);
        if (nd.hub) {
          addRgb(col, pal.accent, Math.exp(-Math.pow((d - nd.size * 2.8) * 320, 2)) * 0.8);
        }
      }

      const scrim = smoothstep(0.65, 0.96, v) * 0.76;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 11. MONOLITH — Colossal brutalist floating slab with god-rays & etched glyph bands
function renderMonolith(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0xb0b);
  const aspect = w / h;
  const tilt = (rng() - 0.5) * (0.28 + (1 - alignment) * 0.22);
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const cx = 0.5;
  const cy = 0.45;
  const halfW = 0.115 + spread * 0.03;
  const halfH = 0.255 + spread * 0.035;
  const glyphCount = 5 + Math.floor(echo * 5);
  const glyphs = Array.from({ length: glyphCount }, (_, i) => ({
    y: -halfH * 0.72 + (i / Math.max(1, glyphCount - 1)) * halfH * 1.44,
    w: halfW * (0.35 + rng() * 0.45),
    accent: i % 2 === 0 ? pal.primary : pal.accent,
  }));

  // Floating debris shards orbiting the megalith
  const shards = Array.from({ length: 7 }, () => {
    const side = rng() > 0.5 ? 1 : -1;
    return {
      x: cx + (side * (halfW + 0.06 + rng() * 0.15)) / aspect,
      y: cy + (rng() - 0.5) * 0.44,
      r: 0.012 + rng() * 0.018,
    };
  });

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      // Dramatic moody sky + volumetric god-rays radiating from behind the monolith
      const mist = fbm(u * 2.8, v * 3.8, seed + 61, 4);
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.05, 0.78, v) * 0.85);
      addRgb(col, pal.mid, mist * 0.55);

      const rays = Math.pow(0.5 + 0.5 * Math.sin(ang * 9 + seed * 0.1), 4);
      addRgb(col, pal.secondary, Math.exp(-r * 2.6) * (0.45 + rays * 0.55) * (0.6 + contrast * 0.35));
      addRgb(col, pal.primary, Math.exp(-r * 4.5) * (0.55 + rays * 0.45));
      skyStars(u, v, seed, pal, col, 0.58);

      // Orbiting floating shards
      for (const sh of shards) {
        const sd = Math.abs((u - sh.x) * aspect) * 1.3 + Math.abs(v - sh.y);
        if (sd < sh.r) {
          col[0] = pal.void[0] + 10; col[1] = pal.void[1] + 14; col[2] = pal.void[2] + 22;
          addRgb(col, pal.primary, Math.exp(-Math.pow((sd - sh.r) * 300, 2)) * 0.9);
        }
      }

      // Colossal tilted obsidian monolith slab with chamfered bevels
      const rx = dx * cosT - dy * sinT;
      const ry = dx * sinT + dy * cosT;
      const boxD = Math.max(Math.abs(rx) - halfW, Math.abs(ry) - halfH, (Math.abs(rx) + Math.abs(ry) - (halfW + halfH - 0.022)) * 0.707);
      const mask = 1 - smoothstep(-0.003, 0.003, boxD);
      if (mask > 0.001) {
        const bevelShade = smoothstep(-halfW, halfW, rx);
        const slab = mixRgb(pal.void, pal.deep, 0.25 + bevelShade * 0.65);
        col[0] = lerp(col[0], slab[0], mask);
        col[1] = lerp(col[1], slab[1], mask);
        col[2] = lerp(col[2], slab[2], mask);

        // Specular diagonal glass reflection sweep across monolith face
        const sheen = Math.exp(-Math.pow((rx + ry * 0.4 - 0.03) * 18, 2)) * 0.22;
        addRgb(col, pal.highlight, sheen * mask);

        // Etched glowing glyph bars
        for (const g of glyphs) {
          if (Math.abs(rx) < g.w && Math.abs(ry - g.y) < 0.008) {
            const glow = Math.exp(-Math.pow((ry - g.y) * 420, 2));
            addRgb(col, g.accent, glow * 1.15 * mask);
          }
        }
      }

      // Blazing backlit rim light around monolith perimeter
      addRgb(col, pal.highlight, Math.exp(-Math.pow(boxD * 280, 2)) * 1.15);
      addRgb(col, pal.primary, Math.exp(-Math.pow(boxD * 42, 2)) * 0.55);

      // Atmospheric floor mist rising around base
      addRgb(col, pal.primary, smoothstep(0.54, 0.72, v) * (1 - smoothstep(0.72, 0.92, v)) * mist * 0.35);

      const scrim = smoothstep(0.65, 0.96, v) * 0.80;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

// 12. PRISM — Optical glass refraction beams & chromatic caustics
function renderPrism(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0xc0c);
  const aspect = w / h;
  const cx = 0.5;
  const cy = 0.44;
  const triR = 0.175 + spread * 0.04;
  const rot = (rng() - 0.5) * (0.45 - alignment * 0.2);
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const inAngle = -0.35 + (rng() - 0.5) * 0.3;
  const fanBase = 0.22 + (rng() - 0.5) * 0.25;
  const rayCount = 4 + Math.floor(echo * 2);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const r = Math.hypot(dx, dy);

      const col = mixRgb(pal.void, pal.deep, Math.exp(-r * 2.2) * 0.85);
      skyStars(u, v, seed, pal, col, 0.70);

      // Incoming crisp white light beam from left into prism
      if (dx < 0.02) {
        const beamY = dx * Math.tan(inAngle);
        const bd = Math.abs(dy - beamY);
        addRgb(col, pal.highlight, Math.exp(-bd * bd * 9000) * 1.15);
        addRgb(col, pal.primary, Math.exp(-bd * bd * 1400) * 0.45);
      }

      // Refracted spectral fan beams exiting right from prism!
      if (dx > -0.04) {
        const rayColors = [pal.primary, pal.accent, pal.secondary, pal.highlight, pal.primary, pal.secondary];
        for (let i = 0; i < rayCount; i++) {
          const frac = i / Math.max(1, rayCount - 1) - 0.5;
          const rAng = fanBase + frac * (0.58 + spread * 0.32);
          const rayY = dx * Math.tan(rAng);
          const spreadWidth = 0.012 + Math.max(0, dx) * 0.11;
          const bd = Math.abs(dy - rayY) / spreadWidth;
          const beam = Math.exp(-bd * bd * 2.2) * smoothstep(-0.04, 0.06, dx);
          addRgb(col, rayColors[i % rayColors.length], beam * (0.52 + contrast * 0.35));
        }
      }

      // Equilateral glass prism SDF (centered at cx, cy, rotated by rot)
      const rx = dx * cosR - dy * sinR;
      const ry = dx * sinR + dy * cosR + triR * 0.14;
      const k = Math.sqrt(3);
      let px = Math.abs(rx) - triR;
      let py = ry + triR / k;
      if (px + k * py > 0) {
        const nx = (px - k * py) / 2;
        const ny = (-k * px - py) / 2;
        px = nx; py = ny;
      }
      px -= clamp01(px / (-2 * triR)) * (-2 * triR);
      const triD = -Math.hypot(px, py) * Math.sign(py);

      const inGlass = 1 - smoothstep(-0.003, 0.003, triD);
      if (inGlass > 0.001) {
        const glassCol = mixRgb(pal.deep, pal.mid, 0.45 + smoothstep(-triR, triR, rx) * 0.45);
        col[0] = lerp(col[0], glassCol[0] + pal.primary[0] * 0.18, inGlass * 0.72);
        col[1] = lerp(col[1], glassCol[1] + pal.primary[1] * 0.18, inGlass * 0.72);
        col[2] = lerp(col[2], glassCol[2] + pal.primary[2] * 0.18, inGlass * 0.72);
        // Internal refraction caustic gleam
        addRgb(col, pal.highlight, Math.exp(-Math.pow((ry - rx * 0.3) * 18, 2)) * 0.55 * inGlass);
      }

      // Razor-sharp glowing prism edges
      addRgb(col, pal.highlight, Math.exp(-Math.pow(triD * 280, 2)) * 1.25);
      addRgb(col, pal.primary, Math.exp(-Math.pow(triD * 55, 2)) * 0.55);

      const scrim = smoothstep(0.65, 0.96, v) * 0.78;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);
      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

export function renderField(hero: Hero, width = W, height = H): Uint32Array {
  const pixels = new Uint32Array(width * height);
  const seed = hero.seed || 0x13579bdf;
  const pal = driftPalette(getPalette(hero.palette), seed);
  const params: RenderParams = {
    w: width,
    h: height,
    seed,
    pal,
    spread: clamp01((hero.art?.spread ?? 50) / 100),
    alignment: clamp01((hero.art?.alignment ?? 50) / 100),
    contrast: clamp01((hero.art?.contrast ?? 50) / 100),
    echo: clamp01((hero.art?.echo ?? 50) / 100),
  };

  const motif: ArtMotif = hero.motif ?? "cathedral";
  switch (motif) {
    case "cathedral": renderCathedral(params, pixels); break;
    case "astrolabe": renderAstrolabe(params, pixels); break;
    case "topography": renderTopography(params, pixels); break;
    case "lattice": renderLattice(params, pixels); break;
    case "vortex": renderVortex(params, pixels); break;
    case "horizon": renderHorizon(params, pixels); break;
    case "circuit": renderCircuit(params, pixels); break;
    case "wavefield": renderWavefield(params, pixels); break;
    case "portal": renderPortal(params, pixels); break;
    case "constellation": renderConstellation(params, pixels); break;
    case "monolith": renderMonolith(params, pixels); break;
    case "prism": renderPrism(params, pixels); break;
  }
  return pixels;
}

/**
 * Procedural 180-degree rotationally symmetric collector card-back artwork.
 * Cycles deterministically across 5 distinct TCG card-back architectures
 * (diagonal slashes, mandala rosette, armored chevrons, mirrored silicon bus,
 * and crystalline sunburst) seeded uniquely per user in the card's palette.
 */
export function renderBackField(hero: Hero, width = W, height = H): Uint32Array {
  const pixels = new Uint32Array(width * height);
  const baseSeed = hero.seed || 0x13579bdf;
  const pal = driftPalette(getPalette(hero.palette), baseSeed);
  const seed = (baseSeed ^ 0x5bd1e995) >>> 0;
  const rng = makeRng(seed);
  const spread = clamp01((hero.art?.spread ?? 50) / 100);
  const alignment = clamp01((hero.art?.alignment ?? 50) / 100);
  const contrast = clamp01((hero.art?.contrast ?? 50) / 100);
  const echo = clamp01((hero.art?.echo ?? 50) / 100);

  const style = Math.floor(rng() * 5); // 0: slashes, 1: mandala, 2: chevron, 3: circuit-back, 4: prism-back
  const aspect = width / height;
  const diagAngle = (rng() > 0.5 ? 1 : -1) * (0.58 + rng() * 0.24);
  const cosD = Math.cos(diagAngle);
  const sinD = Math.sin(diagAngle);
  const symmetryOrder = [6, 8, 10, 12][Math.floor(rng() * 4)];
  const waveFreq = 7 + Math.floor(echo * 7);
  const bandFreq = 4.5 + spread * 3.5;
  const phase = rng() * Math.PI * 2;
  const slashShift = 0.08 + rng() * 0.10;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const dx = (u - 0.5) * aspect;
      const dy = v - 0.5;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      const col = mixRgb(pal.void, pal.deep, Math.exp(-r * 1.9) * 0.85);

      if (style === 0) {
        // Style 0: Diagonal stepped cyberpunk slashes + crisp guilloche
        const rx = dx * cosD - dy * sinD;
        const ry = dx * sinD + dy * cosD;
        const absRx = Math.abs(rx);
        const absRy = Math.abs(ry);
        const gWave = Math.sin(r * Math.PI * waveFreq + Math.cos(ang * symmetryOrder + phase) * (0.65 + spread * 0.55));
        const guilloche = Math.pow(1 - Math.abs(gWave), 16);
        addRgb(col, pal.primary, guilloche * smoothstep(0.11, 0.22, r) * (1 - smoothstep(0.42, 0.66, r)) * (0.40 + contrast * 0.28));

        const stepOffset = Math.floor(absRy * bandFreq) * 0.032 * (0.5 + (1 - alignment) * 0.8);
        const slashCoord = absRx + stepOffset;
        const inMain = smoothstep(0.0565, 0.0595, slashCoord) * (1 - smoothstep(0.1825 + slashShift, 0.1855 + slashShift, slashCoord));
        const inOuter = smoothstep(0.2425 + slashShift, 0.2455 + slashShift, slashCoord) *
          (1 - smoothstep(0.3125 + slashShift, 0.3155 + slashShift, slashCoord));
        if (inMain > 0.005) {
          const pCol = mixRgb(pal.deep, pal.mid, 0.55 + 0.35 * Math.sin(absRy * 8 + phase));
          col[0] = lerp(col[0], pCol[0], inMain * 0.90);
          col[1] = lerp(col[1], pCol[1], inMain * 0.90);
          col[2] = lerp(col[2], pCol[2], inMain * 0.90);
        }
        if (inOuter > 0.005) {
          const aCol = mixRgb(pal.void, pal.secondary, 0.26 + contrast * 0.20);
          col[0] = lerp(col[0], aCol[0], inOuter * 0.86);
          col[1] = lerp(col[1], aCol[1], inOuter * 0.86);
          col[2] = lerp(col[2], aCol[2], inOuter * 0.86);
        }
        const dS1 = slashCoord - 0.058;
        const dS2 = slashCoord - (0.184 + slashShift);
        const dS3 = slashCoord - (0.244 + slashShift);
        // Razor-sharp edge cores + restrained tight neon glow
        addRgb(col, pal.highlight, Math.exp(-Math.pow(dS1 * 520, 2)) * 0.62 + Math.exp(-Math.pow(dS2 * 520, 2)) * 0.48);
        addRgb(col, pal.primary,
          Math.exp(-Math.pow(dS1 * 420, 2)) * 0.85 + Math.exp(-Math.pow(dS1 * 135, 2)) * 0.28 +
          Math.exp(-Math.pow(dS2 * 420, 2)) * 0.68 + Math.exp(-Math.pow(dS2 * 135, 2)) * 0.22);
        addRgb(col, pal.accent, Math.exp(-Math.pow(dS3 * 460, 2)) * 0.92 + Math.exp(-Math.pow(dS3 * 140, 2)) * 0.26);
      } else if (style === 1) {
        // Style 1: Sacred-circuit kaleidoscope mandala rosette
        const petals1 = Math.sin(ang * symmetryOrder + r * 10 + phase);
        const petals2 = Math.cos(ang * symmetryOrder - r * 10 - phase);
        const lace = Math.pow(1 - Math.abs(petals1 * petals2), 14);
        const laceCore = Math.pow(1 - Math.abs(petals1 * petals2), 42);
        const rings = Math.pow(0.5 + 0.5 * Math.cos(r * Math.PI * (10 + echo * 8)), 20);
        addRgb(col, pal.mid, (0.5 + 0.5 * petals1) * Math.exp(-r * 1.5) * 0.68);
        addRgb(col, pal.primary, lace * smoothstep(0.12, 0.25, r) * (0.72 + contrast * 0.35));
        addRgb(col, pal.highlight, laceCore * smoothstep(0.14, 0.28, r) * 0.45);
        addRgb(col, pal.secondary, rings * smoothstep(0.16, 0.48, r) * 0.72);
        addRgb(col, pal.accent, Math.pow(Math.abs(Math.cos(ang * symmetryOrder * 0.5)), 48) * Math.exp(-r * 1.8) * 0.78);
      } else if (style === 2) {
        // Style 2: Mirrored Art-Deco / Cyberpunk armored V-chevrons
        const chev = ay - ax * (1.15 + spread * 0.45);
        const chevBand = Math.abs(chev) * (10 + echo * 6);
        const frac = chevBand - Math.floor(chevBand);
        const idx = Math.floor(chevBand);
        const plate = idx % 2 === 0 ? pal.deep : pal.mid;
        col[0] = lerp(col[0], plate[0], 0.68);
        col[1] = lerp(col[1], plate[1], 0.68);
        col[2] = lerp(col[2], plate[2], 0.68);
        const seamDist = Math.min(frac, 1 - frac);
        const seamCore = Math.exp(-Math.pow(seamDist * 68, 2));
        const seamGlow = Math.exp(-Math.pow(seamDist * 20, 2)) * 0.28;
        const seamCol = idx % 3 === 0 ? pal.primary : idx % 3 === 1 ? pal.secondary : pal.accent;
        addRgb(col, seamCol, (seamCore + seamGlow) * (0.88 + contrast * 0.3));
        addRgb(col, pal.highlight, Math.exp(-Math.pow(seamDist * 110, 2)) * 0.35);
        // Vertical spine beams top & bottom
        const dSpine = ax - 0.045;
        const spine = (Math.exp(-Math.pow(dSpine * 480, 2)) * 0.95 + Math.exp(-Math.pow(dSpine * 135, 2)) * 0.28) * smoothstep(0.16, 0.24, ay);
        addRgb(col, pal.accent, spine);
      } else if (style === 3) {
        // Style 3: 4-way mirrored silicon bus routing into center
        const lane = Math.min(Math.abs(ax - ay * 0.72), Math.min(ax, ay));
        const busCoord = (ax + ay * 0.85) * (12 + echo * 6);
        const traceA = Math.pow(0.5 + 0.5 * Math.cos(ax * Math.PI * 22), 52) * smoothstep(0.14, 0.24, ay);
        const traceB = Math.pow(0.5 + 0.5 * Math.cos(ay * Math.PI * 28), 52) * smoothstep(0.14, 0.24, ax);
        const diagBus = Math.pow(0.5 + 0.5 * Math.cos(busCoord * Math.PI), 44) * Math.exp(-lane * 12);
        addRgb(col, pal.primary, Math.max(traceA, traceB) * 0.78);
        addRgb(col, pal.accent, diagBus * 0.95);
        const dBox = Math.max(ax, ay) - 0.28;
        addRgb(col, pal.secondary, Math.exp(-Math.pow(dBox * 460, 2)) * 0.95 + Math.exp(-Math.pow(dBox * 130, 2)) * 0.28);
        addRgb(col, pal.highlight, Math.exp(-Math.pow(dBox * 640, 2)) * 0.42);
      } else {
        // Style 4: Crystalline starburst refraction facets
        const rayA = Math.sin(ang * symmetryOrder + phase);
        const rayB = Math.cos(ang * (symmetryOrder * 2) - r * 6);
        const facet = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * symmetryOrder * 2);
        const facetShade = (facet % 2 === 0 ? 0.35 : 0.75) * Math.exp(-r * 1.4);
        const fCol = mixRgb(pal.void, pal.mid, facetShade);
        col[0] = lerp(col[0], fCol[0], 0.80);
        col[1] = lerp(col[1], fCol[1], 0.80);
        col[2] = lerp(col[2], fCol[2], 0.80);
        const rayLine = Math.pow(1 - Math.abs(rayA), 36);
        const burst = Math.pow(1 - Math.abs(rayB), 28);
        addRgb(col, pal.primary, rayLine * (0.90 + contrast * 0.35));
        addRgb(col, pal.secondary, burst * smoothstep(0.14, 0.55, r) * 0.72);
        const dDia = ax * 1.15 + ay * 0.88 - 0.36;
        addRgb(col, pal.accent, Math.exp(-Math.pow(dDia * 460, 2)) * 0.96 + Math.exp(-Math.pow(dDia * 130, 2)) * 0.28);
        addRgb(col, pal.highlight, Math.exp(-Math.pow(dDia * 640, 2)) * 0.45);
      }

      // Fine diamond engraving grid across all back styles
      const hexA = Math.abs(Math.sin((dx * 16 + dy * 9) * Math.PI));
      const hexB = Math.abs(Math.sin((dx * 16 - dy * 9) * Math.PI));
      addRgb(col, pal.primary, Math.max(Math.pow(1 - hexA, 48), Math.pow(1 - hexB, 48)) * smoothstep(0.18, 0.45, r) * 0.20);

      // Central precision orbital dial + razor-crisp geometric core (pure art, no text)
      const dRA = r - 0.195;
      const dRB = r - 0.235;
      const dRC = r - 0.115;
      const ringA = Math.exp(-Math.pow(dRA * 460, 2)) * 0.95 + Math.exp(-Math.pow(dRA * 135, 2)) * 0.26;
      const ringB = Math.exp(-Math.pow(dRB * 520, 2)) * 0.88 + Math.exp(-Math.pow(dRB * 150, 2)) * 0.22;
      const ringC = Math.exp(-Math.pow(dRC * 480, 2)) * 0.85 + Math.exp(-Math.pow(dRC * 140, 2)) * 0.22;
      const tickBand = 1 - smoothstep(0.0085, 0.0115, Math.abs(r - 0.215));
      const ticks = tickBand > 0.001 ? tickBand * Math.pow(0.5 + 0.5 * Math.cos(ang * symmetryOrder * 4), 38) : 0;
      const octCore = Math.max(ax * 1.1 + ay * 0.9, Math.max(ax, ay) * 1.32);
      const dOct = octCore - 0.088;
      const octEdge = Math.exp(-Math.pow(dOct * 520, 2)) * 1.0 + Math.exp(-Math.pow(dOct * 150, 2)) * 0.28;
      addRgb(col, pal.primary, ringA + ringC * 0.82 + ticks * 0.85);
      addRgb(col, pal.secondary, ringB * 0.85);
      addRgb(col, pal.accent, octEdge);
      addRgb(col, pal.highlight, Math.exp(-Math.pow(dRA * 660, 2)) * 0.42 + Math.exp(-Math.pow(dOct * 680, 2)) * 0.55 + Math.exp(-r * r * 520) * 1.25);
      addRgb(col, pal.primary, Math.exp(-r * 12) * 0.48);

      const vig = smoothstep(0.46, 0.76, r) * 0.45;
      col[0] = lerp(col[0], pal.void[0], vig);
      col[1] = lerp(col[1], pal.void[1], vig);
      col[2] = lerp(col[2], pal.void[2], vig);
      const grain = (hash2i(x, y, seed) - 0.5) * 2.5;
      pixels[y * width + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
  return pixels;
}
