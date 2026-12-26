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
};

export function getPalette(id: ArtPalette | undefined): PaletteSpec {
  return (id && PALETTES[id]) || PALETTES.cyberpunk;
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

function packColor(r: number, g: number, b: number): number {
  // Subtle ACES-like soft highlight compression so bright neon blooms stay velvety.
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

function renderCathedral(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x101);
  const sunX = 0.5 + (rng() - 0.5) * 0.14;
  const sunY = 0.34 + (rng() - 0.5) * 0.05;
  const sunR = 0.13 + spread * 0.06;

  // Procedurally build 3 depth layers of monolithic brutalist spires framing the focal eclipse.
  interface Spire {
    x0: number;
    x1: number;
    top: number;
    slope: number;
    layer: number;
    slitFreq: number;
    slitSeed: number;
    litSide: number;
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
      // Cathedral silhouette: tall soaring center cathedral + dramatic flanking buttresses.
      const archProfile = Math.exp(-distCenter * distCenter * 10) * 0.32 + Math.exp(-Math.pow(distCenter - 0.34, 2) * 28) * 0.14;
      const width = (0.032 + rng() * 0.052) * (1 + layer * 0.25);
      const top = 0.54 + layer * 0.09 - archProfile * (1.15 - layer * 0.22) - rng() * 0.09;
      spires.push({
        x0: cx - width * 0.5,
        x1: cx + width * 0.5,
        top: Math.max(0.16, top),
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

      // Rich twilight gradient + subtle volumetric clouds.
      const cloud = fbm(u * 3.4 + 0.4, v * 3.2, seed + 17, 4);
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, 0.72, v));
      addRgb(col, pal.mid, cloud * (0.55 - v * 0.22));

      // Volumetric light rays behind monoliths.
      const rays = Math.pow(0.5 + 0.5 * Math.sin(ang * (7 + Math.floor(echo * 5)) + seed * 0.01), 3);
      const halo = Math.exp(-dist * 3.4);
      addRgb(col, pal.secondary, halo * (0.55 + rays * 0.45) * (0.55 + contrast * 0.35));
      addRgb(col, pal.primary, Math.exp(-dist * 6.5) * (0.75 + rays * 0.35));

      // Glowing celestial eclipse ring.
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
      addRgb(col, pal.primary, (ring * 0.7 + outerRing));
      skyStars(u, v, seed, pal, col, 0.55);

      // Composite depth-layered spires with anti-aliased edges.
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
        const sr = lerp(litColor[0], pal.deep[0], mist);
        const sg = lerp(litColor[1], pal.deep[1], mist);
        const sb = lerp(litColor[2], pal.deep[2], mist);
        col[0] = lerp(col[0], sr, mask);
        col[1] = lerp(col[1], sg, mask);
        col[2] = lerp(col[2], sb, mask);

        // Razor-sharp rim light on roof and lit edge.
        const roofEdge = Math.exp(-Math.pow((v - roofY) * 240, 2)) * edgeX;
        const sideEdge = (s.litSide > 0 ? Math.exp(-Math.pow((1 - frac) * 34, 2)) : Math.exp(-Math.pow(frac * 34, 2))) * edgeY;
        const rimColor = s.layer === 2 ? pal.primary : s.layer === 1 ? pal.secondary : pal.accent;
        addRgb(col, rimColor, (roofEdge * 0.95 + sideEdge * 0.65) * (1 - depthFog * 0.55));

        // Etched architectural neon slits along facade.
        if (mask > 0.8 && frac > 0.18 && frac < 0.82 && v > roofY + 0.015 && v < 0.78) {
          const row = Math.floor(v * s.slitFreq);
          const rowFrac = (v * s.slitFreq) - row;
          if (rowFrac < 0.15 && hash2i(row, s.slitSeed, seed) > 0.58) {
            const slitGlow = (1 - depthFog) * (0.35 + contrast * 0.45);
            addRgb(col, s.layer === 2 ? pal.accent : pal.primary, slitGlow);
          }
        }
      }

      // Soft bottom atmospheric scrim for nameplate & paragraph legibility.
      const scrim = smoothstep(0.62, 0.96, v) * 0.78;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);

      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

function renderAstrolabe(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x202);
  const cx = 0.5;
  const cy = 0.39;
  const aspect = w / h;

  const ringCount = 5 + Math.floor(echo * 4);
  const rings = Array.from({ length: ringCount }, (_, i) => {
    const r = 0.11 + (i / ringCount) * (0.28 + spread * 0.08);
    const tilt = (rng() - 0.5) * Math.PI * (0.9 - alignment * 0.45);
    const squash = 0.34 + rng() * 0.58;
    const ticks = 18 + Math.floor(rng() * 36);
    const nodeAng = rng() * Math.PI * 2;
    return {
      r,
      cosT: Math.cos(tilt),
      sinT: Math.sin(tilt),
      squash,
      ticks,
      nodeAng,
      accent: i % 3 === 0 ? pal.primary : i % 3 === 1 ? pal.secondary : pal.accent,
    };
  });

  const coreR = 0.055 + spread * 0.02;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      // Deep astral nebula backdrop.
      const n1 = fbm(u * 2.8 + 1.2, v * 3.2 - 0.5, seed + 11, 4);
      const n2 = fbm(u * 4.5 + n1 * 1.1, v * 4.5 - n1 * 0.9, seed + 29, 4);
      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, 0.9, n1));
      addRgb(col, pal.mid, Math.pow(n2, 1.8) * 0.65);
      addRgb(col, pal.secondary, Math.exp(-dist * 2.8) * n2 * (0.55 + contrast * 0.3));

      // Subtle compass meridian lines radiating from the astrolabe center.
      const meridian = Math.pow(Math.abs(Math.cos(ang * 4)), 36) * Math.exp(-dist * 2.2) * 0.32;
      addRgb(col, pal.primary, meridian);

      // Tilted precision orbital rings + engraved ticks + glowing orbital nodes.
      for (const ring of rings) {
        const rx = dx * ring.cosT - dy * ring.sinT;
        const ry = (dx * ring.sinT + dy * ring.cosT) / ring.squash;
        const er = Math.hypot(rx, ry);
        const eDist = Math.abs(er - ring.r);
        const line = Math.exp(-eDist * eDist * 75000);
        const glow = Math.exp(-eDist * eDist * 3200) * 0.18;
        const eAng = Math.atan2(ry, rx);

        // Engraved degree ticks along ring
        const tickBand = Math.abs(er - ring.r) < 0.008 ? Math.pow(0.5 + 0.5 * Math.cos(eAng * ring.ticks), 22) * 0.55 : 0;
        addRgb(col, ring.accent, line * 0.95 + glow + tickBand * 0.65);
        addRgb(col, pal.highlight, line * 0.45);

        // Glowing planetary node on the ring
        const nx = Math.cos(ring.nodeAng) * ring.r;
        const ny = Math.sin(ring.nodeAng) * ring.r;
        const nDist = Math.hypot(rx - nx, (ry - ny) * ring.squash);
        if (nDist < 0.04) {
          addRgb(col, pal.highlight, Math.exp(-nDist * nDist * 14000) * 1.25);
          addRgb(col, ring.accent, Math.exp(-nDist * nDist * 2200) * 0.6);
        }
      }

      // Faceted geometric diamond core at center.
      const octDist = Math.max(Math.abs(dx) + Math.abs(dy), Math.max(Math.abs(dx), Math.abs(dy)) * 1.414);
      const coreGlow = Math.exp(-dist * 9.5);
      addRgb(col, pal.primary, coreGlow * 0.95);
      addRgb(col, pal.highlight, Math.exp(-octDist * octDist * 900) * 1.25);
      const coreEdge = Math.exp(-Math.pow(octDist - coreR, 2) * 18000);
      addRgb(col, pal.accent, coreEdge * 1.1);

      skyStars(u, v, seed, pal, col, 0.74);

      // Subtle architectural horizon grid fading near bottom.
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

function renderTopography(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x303);
  const moonX = 0.5 + (rng() - 0.5) * 0.26;
  const moonY = 0.24 + (rng() - 0.5) * 0.05;
  const moonR = 0.085 + spread * 0.03;
  const layers = 6 + Math.floor(echo * 2);

  // Precompute ridge heights across X for each depth layer for razor-fast rendering!
  const ridges: Float32Array[] = [];
  for (let l = 0; l < layers; l++) {
    const arr = new Float32Array(w);
    const base = 0.38 + (l / layers) * 0.34;
    const amp = (0.14 + spread * 0.06) * (1 - l * 0.06);
    const freq = 2.4 + l * 0.75 + (1 - alignment) * 1.4;
    const phase = rng() * 12;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      // Central valley/peak drama framing the card centerpiece
      const centerPeak = l < 3 ? Math.exp(-Math.pow((u - 0.5) * 3.1, 2)) * 0.11 : -Math.exp(-Math.pow((u - 0.5) * 4.2, 2)) * 0.05;
      const r = ridged(u * freq + phase, l * 2.1 + 0.3, seed + l * 71, 4);
      arr[x] = base - r * amp - centerPeak;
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

      // Luminous layered twilight cloud sky (echoes lush card sky depth).
      const skyGrad = smoothstep(0.0, 0.58, v);
      const col = mixRgb(pal.deep, pal.mid, skyGrad * 0.85);
      const cloudField = fbm(u * 3.2 - v * 0.6, v * 5.2, seed + 53, 4);
      const cloudBands = smoothstep(0.42, 0.74, cloudField) * (1 - smoothstep(0.45, 0.68, v));
      addRgb(col, pal.secondary, cloudBands * 0.38);
      addRgb(col, pal.primary, smoothstep(0.58, 0.84, cloudField) * (1 - skyGrad * 0.4) * 0.32);

      // Glowing moon + crescent shadow + atmospheric halo.
      addRgb(col, pal.primary, Math.exp(-mDist * 4.2) * 0.55);
      addRgb(col, pal.accent, Math.exp(-mDist * 8.5) * 0.45);
      if (mDist < moonR) {
        const cres = Math.hypot(dx - moonR * 0.34, dy + moonR * 0.12);
        const lit = smoothstep(moonR * 0.82, moonR * 0.96, cres);
        const mCol = mixRgb(pal.deep, pal.highlight, 0.25 + lit * 0.75);
        col[0] = lerp(col[0], mCol[0], 0.92);
        col[1] = lerp(col[1], mCol[1], 0.92);
        col[2] = lerp(col[2], mCol[2], 0.92);
      }
      skyStars(u, v, seed, pal, col, 0.42);

      // Composite layered craggy mountain ridges + topographic contour isolines.
      for (let l = 0; l < layers; l++) {
        const ry = ridges[l][x];
        if (v < ry) continue;
        const depthT = l / Math.max(1, layers - 1);
        const slopeBase = mixRgb(pal.mid, pal.void, 0.38 + depthT * 0.58);
        const fog = Math.exp(-(v - ry) * 14) * (0.48 - depthT * 0.22);
        col[0] = lerp(slopeBase[0], pal.primary[0] * 0.35 + pal.deep[0] * 0.65, fog);
        col[1] = lerp(slopeBase[1], pal.primary[1] * 0.35 + pal.deep[1] * 0.65, fog);
        col[2] = lerp(slopeBase[2], pal.primary[2] * 0.35 + pal.deep[2] * 0.65, fog);

        // Glowing ridge crest line
        const crest = Math.exp(-Math.pow((v - ry) * 210, 2));
        const crestCol = l % 2 === 0 ? pal.primary : pal.secondary;
        addRgb(col, crestCol, crest * (0.65 + contrast * 0.45));

        // Etched topographic elevation contours along mountain slopes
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

function renderLattice(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const rng = makeRng(seed ^ 0x404);
  const aspect = w / h;
  const cx = 0.5;
  const cy = 0.40;

  // Generate Voronoi crystal seed points clustered with sculptural density around center.
  const ptCount = 26 + Math.floor(echo * 18);
  const pts = Array.from({ length: ptCount }, (_, i) => {
    const ring = i < 12 ? 0.14 + rng() * 0.14 : 0.24 + rng() * 0.36;
    const ang = (i / ptCount) * Math.PI * 2 + (rng() - 0.5) * (0.5 + (1 - alignment) * 0.6);
    return {
      x: cx + Math.cos(ang) * ring / aspect,
      y: cy + Math.sin(ang) * ring * 1.15,
      shade: rng(),
      tint: rng(),
    };
  });

  const crystalR = 0.24 + spread * 0.06;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const radial = Math.hypot(dx, dy);

      // Find nearest & second-nearest Voronoi sites for crisp faceted crystal seams.
      let d1 = 1e9, d2 = 1e9;
      let best = pts[0];
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const px = (u - pt.x) * aspect;
        const py = v - pt.y;
        const d = Math.hypot(px, py);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          best = pt;
        } else if (d < d2) {
          d2 = d;
        }
      }

      const seam = d2 - d1;
      // Diamond-shaped outer silhouette for the main floating prism monolith!
      const monolithDist = Math.abs(dx) * 1.25 + Math.abs(dy) * 0.88;
      const inside = monolithDist < crystalR;

      const col = mixRgb(pal.void, pal.deep, smoothstep(0.0, 0.85, 1 - radial));
      addRgb(col, pal.secondary, Math.exp(-radial * 3.2) * 0.45);
      addRgb(col, pal.primary, Math.exp(-radial * 5.2) * 0.55);

      if (inside) {
        // Rich jewel-cut iridescent Voronoi facets with high depth contrast
        const facetBase = mixRgb(pal.void, pal.mid, 0.25 + best.shade * 0.75);
        const facetAccent = best.tint > 0.62 ? pal.primary : best.tint > 0.28 ? pal.secondary : pal.accent;
        const dirLight = clamp01(0.55 - ((u - best.x) * 3.5 + (v - best.y) * 3.5));
        const specular = Math.pow(dirLight, 2.2) * (0.28 + contrast * 0.35);
        col[0] = lerp(facetBase[0], facetAccent[0], 0.14 + specular * 0.5);
        col[1] = lerp(facetBase[1], facetAccent[1], 0.14 + specular * 0.5);
        col[2] = lerp(facetBase[2], facetAccent[2], 0.14 + specular * 0.5);

        // Razor-sharp glowing crystal edge seams
        const seamGlow = Math.exp(-seam * 340);
        addRgb(col, pal.highlight, seamGlow * 0.85);
        addRgb(col, pal.primary, Math.exp(-seam * 95) * 0.35);

        // Subtle inner core refraction
        addRgb(col, pal.accent, Math.exp(-radial * 11.0) * 0.55);
      } else {
        // Faint geometric lattice lines extending into space outside the crystal
        const outerSeam = Math.exp(-seam * 320) * Math.exp(-Math.max(0, monolithDist - crystalR) * 5.2);
        addRgb(col, pal.primary, outerSeam * 0.55);
        skyStars(u, v, seed, pal, col, 0.72);
      }

      // Crisp luminous silhouette rim around the monolith
      const borderGlow = Math.exp(-Math.pow((monolithDist - crystalR) * 260, 2));
      addRgb(col, pal.highlight, borderGlow * 1.0);
      addRgb(col, pal.primary, Math.exp(-Math.pow((monolithDist - crystalR) * 55, 2)) * 0.38);

      const scrim = smoothstep(0.64, 0.95, v) * 0.76;
      col[0] = lerp(col[0], pal.void[0], scrim);
      col[1] = lerp(col[1], pal.void[1], scrim);
      col[2] = lerp(col[2], pal.void[2], scrim);

      const grain = (hash2i(x, y, seed) - 0.5) * 6;
      pixels[y * w + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
}

function renderVortex(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const aspect = w / h;
  const cx = 0.5;
  const cy = 0.39;
  const swirlStrength = 2.6 + spread * 2.4;
  const ribbonFreq = 4.2 + echo * 3.8;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      // Sculptural domain-warped spiral coordinates for silky aurora folds.
      const twist = ang + swirlStrength * Math.exp(-r * 2.1);
      const sx = Math.cos(twist) * r * 3.2;
      const sy = Math.sin(twist) * r * 3.2;
      const qx = fbm(sx + 1.3, sy + 0.7, seed + 11, 3);
      const qy = fbm(sx - 1.7, sy + 2.1, seed + 37, 3);
      const warpAmt = 0.75 + (1 - alignment) * 0.85;
      const field = fbm(sx + qx * warpAmt, sy + qy * warpAmt, seed + 73, 4);

      const col = mixRgb(pal.void, pal.deep, smoothstep(0.15, 0.85, field));
      // Silky layered caustics & aurora ribbons
      const ribbon = Math.pow(0.5 + 0.5 * Math.sin(field * Math.PI * ribbonFreq + r * 6), 5);
      const ribbon2 = Math.pow(0.5 + 0.5 * Math.cos(field * Math.PI * (ribbonFreq * 0.65) - twist * 2), 6);
      const envelope = Math.exp(-r * 1.9);

      addRgb(col, pal.mid, field * envelope * 0.85);
      addRgb(col, pal.primary, ribbon * envelope * (0.95 + contrast * 0.45));
      addRgb(col, pal.secondary, ribbon2 * envelope * (0.85 + contrast * 0.35));
      addRgb(col, pal.accent, Math.pow(ribbon * ribbon2, 0.7) * envelope * 1.1);

      // Luminous singularity core & halo ring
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

function renderHorizon(p: RenderParams, pixels: Uint32Array): void {
  const { w, h, seed, pal, spread, alignment, contrast, echo } = p;
  const aspect = w / h;
  const horizonY = 0.56;
  const sunX = 0.5;
  const sunY = 0.37;
  const sunR = 0.165 + spread * 0.04;
  const rng = makeRng(seed ^ 0x606);
  const ringTilt = (rng() - 0.5) * 0.42;
  const cosT = Math.cos(ringTilt);
  const sinT = Math.sin(ringTilt);

  // Precompute dramatic twin distant mountain/spire silhouette along the horizon.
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
        // Dramatic sky + nebula glow + ringed synthwave sun.
        const dx = (u - sunX) * aspect;
        const dy = v - sunY;
        const dist = Math.hypot(dx, dy);

        const cloud = fbm(u * 3.6, v * 4.8, seed + 23, 4);
        addRgb(col, pal.mid, cloud * 0.55);
        addRgb(col, pal.secondary, Math.exp(-Math.abs(v - horizonY) * 7.5) * (0.55 + contrast * 0.25));
        addRgb(col, pal.primary, Math.exp(-dist * 3.6) * 0.55);

        // Planetary orbital ring behind/around the sun
        const rx = dx * cosT - dy * sinT;
        const ry = (dx * sinT + dy * cosT) * 4.4;
        const rDist = Math.abs(Math.hypot(rx, ry) - sunR * 1.55);
        const ringGlow = Math.exp(-rDist * rDist * 3800);
        addRgb(col, pal.accent, ringGlow * 0.85);

        // Anti-aliased sun disc with crisp retro-cyberpunk horizontal scanline slices in lower half.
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

        // Anti-aliased dark silhouetted spires/peaks resting on the horizon
        const silMask = smoothstep(silhouette[x] - 0.003, silhouette[x] + 0.003, v);
        if (silMask > 0.001) {
          col[0] = lerp(col[0], pal.void[0] * 1.05, silMask);
          col[1] = lerp(col[1], pal.void[1] * 1.05, silMask);
          col[2] = lerp(col[2], pal.void[2] * 1.05, silMask);
          const rim = Math.exp(-Math.pow((v - silhouette[x]) * 260, 2));
          addRgb(col, pal.primary, rim * 0.85);
        }
      } else {
        // Reflective liquid-chrome grid waters beneath the horizon!
        const depth = Math.max(0.008, v - horizonY);
        const gx = (u - 0.5) / depth;
        const gz = 1 / depth;
        const ripple = (vnoise(u * 18, gz * 0.9, seed + 41) - 0.5) * (0.04 + (1 - alignment) * 0.05);

        // Shimmering sun reflection column on the water
        const reflWidth = 0.08 + depth * 0.32;
        const refl = Math.exp(-Math.pow((u - sunX + ripple) / reflWidth, 2));
        const sparkle = Math.pow(0.5 + 0.5 * Math.sin(gz * 3.2 + ripple * 40), 6);
        addRgb(col, pal.secondary, refl * (0.55 + sparkle * 0.45) * (1 - depth * 1.1));
        addRgb(col, pal.primary, refl * sparkle * 0.75 * (1 - depth * 0.9));

        // Crisp perspective cyber grid receding to horizon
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

export function renderField(hero: Hero, width = W, height = H): Uint32Array {
  const pixels = new Uint32Array(width * height);
  const pal = getPalette(hero.palette);
  const params: RenderParams = {
    w: width,
    h: height,
    seed: hero.seed || 0x13579bdf,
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
  }
  return pixels;
}

/**
 * Procedural 180-degree rotationally symmetric collector card-back artwork.
 * Visually distinct from the scenic front: combines bold diagonal cyberpunk
 * slash monoliths, precision radial guilloche/circuit symmetry, and a faceted
 * central crest seeded uniquely per user in the card's palette.
 */
export function renderBackField(hero: Hero, width = W, height = H): Uint32Array {
  const pixels = new Uint32Array(width * height);
  const pal = getPalette(hero.palette);
  const seed = ((hero.seed || 0x13579bdf) ^ 0x5bd1e995) >>> 0;
  const rng = makeRng(seed);
  const spread = clamp01((hero.art?.spread ?? 50) / 100);
  const alignment = clamp01((hero.art?.alignment ?? 50) / 100);
  const contrast = clamp01((hero.art?.contrast ?? 50) / 100);
  const echo = clamp01((hero.art?.echo ?? 50) / 100);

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
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      // 180-degree rotationally symmetric rotated coordinates (exact TCG card-back symmetry!)
      const rx = dx * cosD - dy * sinD;
      const ry = dx * sinD + dy * cosD;
      const absRx = Math.abs(rx);
      const absRy = Math.abs(ry);

      // Rich deep matte backdrop with subtle radial luminescence
      const col = mixRgb(pal.void, pal.deep, Math.exp(-r * 1.9) * 0.85);

      // Subtle precision radial guilloche interference pattern (unique per user seed)
      const gWave = Math.sin(r * Math.PI * waveFreq + Math.cos(ang * symmetryOrder + phase) * (0.65 + spread * 0.55));
      const guilloche = Math.pow(1 - Math.abs(gWave), 9);
      const radialMask = smoothstep(0.11, 0.22, r) * (1 - smoothstep(0.42, 0.66, r));
      addRgb(col, pal.primary, guilloche * radialMask * (0.34 + contrast * 0.24));

      // Bold Cyberpunk diagonal stepped kinetic slash plates (symmetric across origin!)
      const stepOffset = Math.floor(absRy * bandFreq) * 0.032 * (0.5 + (1 - alignment) * 0.8);
      const slashCoord = absRx + stepOffset;
      const inMainSlash = smoothstep(0.055, 0.062, slashCoord) * (1 - smoothstep(0.18 + slashShift, 0.188 + slashShift, slashCoord));
      const inOuterSlash = smoothstep(0.24 + slashShift, 0.248 + slashShift, slashCoord) *
        (1 - smoothstep(0.31 + slashShift, 0.318 + slashShift, slashCoord));

      // Carve bold architectural dark/accent contrast panels
      if (inMainSlash > 0.005) {
        const panelCol = mixRgb(pal.deep, pal.mid, 0.55 + 0.35 * Math.sin(absRy * 8 + phase));
        col[0] = lerp(col[0], panelCol[0], inMainSlash * 0.88);
        col[1] = lerp(col[1], panelCol[1], inMainSlash * 0.88);
        col[2] = lerp(col[2], panelCol[2], inMainSlash * 0.88);
      }
      if (inOuterSlash > 0.005) {
        const accPanel = mixRgb(pal.void, pal.secondary, 0.24 + contrast * 0.18);
        col[0] = lerp(col[0], accPanel[0], inOuterSlash * 0.82);
        col[1] = lerp(col[1], accPanel[1], inOuterSlash * 0.82);
        col[2] = lerp(col[2], accPanel[2], inOuterSlash * 0.82);
      }

      // Razor-sharp glowing neon seam lines tracing the slash edges
      const edge1 = Math.exp(-Math.pow((slashCoord - 0.058) * 190, 2));
      const edge2 = Math.exp(-Math.pow((slashCoord - (0.184 + slashShift)) * 180, 2));
      const edge3 = Math.exp(-Math.pow((slashCoord - (0.244 + slashShift)) * 180, 2));
      addRgb(col, pal.primary, (edge1 * 0.95 + edge2 * 0.72) * (1 - smoothstep(0.46, 0.68, r) * 0.45));
      addRgb(col, pal.accent, edge3 * 0.82 * (1 - smoothstep(0.46, 0.68, r) * 0.5));

      // Fine symmetric circuit/hex grid texture in the outer field
      const hexA = Math.abs(Math.sin((dx * 16 + dy * 9) * Math.PI));
      const hexB = Math.abs(Math.sin((dx * 16 - dy * 9) * Math.PI));
      const grid = Math.max(Math.pow(1 - hexA, 24), Math.pow(1 - hexB, 24));
      addRgb(col, pal.primary, grid * smoothstep(0.18, 0.45, r) * 0.16);

      // Central precision geometric seal halo (frames the crisp SVG crest at center)
      const octR = Math.max(Math.abs(dx) * 1.05 + Math.abs(dy) * 0.92, Math.max(Math.abs(dx), Math.abs(dy)) * 1.32);
      const ringA = Math.exp(-Math.pow((r - 0.195) * 160, 2));
      const ringB = Math.exp(-Math.pow((r - 0.235) * 200, 2));
      const ticks = Math.abs(r - 0.215) < 0.011 ? Math.pow(0.5 + 0.5 * Math.cos(ang * symmetryOrder * 4), 18) : 0;
      addRgb(col, pal.primary, ringA * 0.9 + ticks * 0.65);
      addRgb(col, pal.secondary, ringB * 0.65);
      addRgb(col, pal.primary, Math.exp(-Math.pow((octR - 0.16) * 140, 2)) * 0.75);

      // Dark velvet core medallion behind central emblem for razor-high contrast
      const coreMask = 1 - smoothstep(0.115, 0.145, r);
      if (coreMask > 0.001) {
        const coreCol = mixRgb(pal.void, pal.deep, r * 3.5);
        col[0] = lerp(col[0], coreCol[0], coreMask * 0.94);
        col[1] = lerp(col[1], coreCol[1], coreMask * 0.94);
        col[2] = lerp(col[2], coreCol[2], coreMask * 0.94);
      }

      // Subtle radiating focal glow behind the center seal
      addRgb(col, pal.primary, Math.exp(-Math.pow((r - 0.145) * 14, 2)) * 0.24);
      addRgb(col, pal.secondary, Math.exp(-Math.pow((r - 0.24) * 9, 2)) * 0.16);

      // Gentle outer edge vignette so corners frame cleanly
      const vig = smoothstep(0.46, 0.76, r) * 0.45;
      col[0] = lerp(col[0], pal.void[0], vig);
      col[1] = lerp(col[1], pal.void[1], vig);
      col[2] = lerp(col[2], pal.void[2], vig);

      const grain = (hash2i(x, y, seed) - 0.5) * 5;
      pixels[y * width + x] = packColor(col[0] + grain, col[1] + grain, col[2] + grain);
    }
  }
  return pixels;
}
