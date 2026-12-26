/**
 * Procedural 24-bit truecolor terminal fragment shaders.
 * Renders at 2x vertical pixel resolution using Unicode upper half-blocks (▀),
 * where foreground = top pixel RGB and background = bottom pixel RGB.
 */

export type ShaderKind = "plasma" | "foil" | "contours" | "nebula" | "harmonics" | "prism";
export type RGB = readonly [number, number, number];

function clamp255(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function mix(a: RGB, b: RGB, t: number): RGB {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function palette3(c0: RGB, c1: RGB, c2: RGB, c3: RGB, t: number): RGB {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  if (x < 0.333) return mix(c0, c1, x * 3);
  if (x < 0.666) return mix(c1, c2, (x - 0.333) * 3);
  return mix(c2, c3, (x - 0.666) * 3);
}

const OBSIDIAN: RGB = [16, 15, 20];
const DUSK: RGB = [42, 31, 48];
const PHOSPHOR: RGB = [232, 126, 82];
const GOLD: RGB = [235, 190, 118];
const VIOLET: RGB = [166, 148, 214];
const CORAL: RGB = [242, 118, 108];
const CYAN: RGB = [110, 204, 212];
const SAGE: RGB = [166, 214, 168];

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function samplePlasma(u: number, v: number, t: number): RGB {
  const x = u * 3.2 - 1.6;
  const y = v * 2.0 - 1.0;
  const w1 = Math.sin(x * 2.1 + t * 1.15 + Math.cos(y * 2.4 - t * 0.7));
  const w2 = Math.cos(y * 3.1 - t * 0.95 + Math.sin(x * 1.9 + t * 0.8));
  const w3 = Math.sin((x + y) * 2.3 + t * 0.6);
  const val = 0.5 + 0.5 * ((w1 + w2 + w3) / 3);
  const ribbon = Math.pow(Math.max(0, Math.sin(val * Math.PI * 2.2)), 2);
  const base = palette3(OBSIDIAN, DUSK, VIOLET, PHOSPHOR, val);
  return mix(base, GOLD, ribbon * 0.48);
}

function sampleFoil(u: number, v: number, t: number): RGB {
  // Holographic trading-card diagonal iridescent sweep
  const diag = u * 1.35 + v * 0.65;
  const sweep = (diag - t * 0.45) * 4.2;
  const shimmer = Math.pow(0.5 + 0.5 * Math.sin(sweep), 3);
  const hue = 0.5 + 0.5 * Math.sin(diag * 5.0 - t * 0.9 + Math.sin(v * 6.0 + t) * 0.35);
  const foilColor = palette3(VIOLET, CYAN, GOLD, CORAL, hue);
  const darkBase = mix(OBSIDIAN, DUSK, 0.45 + 0.35 * Math.sin(u * 3 - v * 2 + t * 0.3));
  const fineGrain = 0.06 * Math.sin((u * 40 + v * 20) + t * 2);
  return mix(darkBase, foilColor, Math.min(1, 0.28 + shimmer * 0.65 + fineGrain));
}

function sampleContours(u: number, v: number, t: number): RGB {
  // Flowing topographic elevation contour lines
  const x = u * 3.4 - 1.7;
  const y = v * 2.2 - 1.1;
  const field =
    Math.sin(x * 1.8 + t * 0.55) * Math.cos(y * 1.7 - t * 0.4) +
    0.55 * Math.sin(Math.hypot(x - 0.4 * Math.sin(t * 0.4), y) * 4.2 - t * 1.2);
  const bands = Math.abs(Math.sin(field * 6.5));
  const lineGlow = Math.pow(1 - bands, 7);
  const terrain = palette3(OBSIDIAN, [28, 25, 34], [52, 38, 36], PHOSPHOR, 0.5 + 0.35 * field);
  const accent = mix(PHOSPHOR, GOLD, 0.5 + 0.5 * Math.sin(u * 4 + t * 0.8));
  return mix(terrain, accent, lineGlow * 0.92);
}

function sampleNebula(u: number, v: number, t: number): RGB {
  // Drifting bioluminescent nebula + twinkling stars
  const cx = u - 0.5;
  const cy = v - 0.5;
  const cloud =
    0.5 +
    0.5 *
      Math.sin(cx * 5.0 + t * 0.45 + Math.cos(cy * 4.2 - t * 0.35)) *
      Math.cos(cy * 4.8 + t * 0.3);
  const base = palette3(OBSIDIAN, [26, 20, 42], VIOLET, CORAL, cloud * 0.78);

  // Star grid
  const gx = Math.floor(u * 46);
  const gy = Math.floor(v * 18);
  const seed = hash2(gx, gy);
  if (seed > 0.945) {
    const twinkle = Math.pow(0.5 + 0.5 * Math.sin(t * (2.5 + seed * 6) + seed * 40), 4);
    const starCol = seed > 0.975 ? GOLD : seed > 0.96 ? CYAN : [250, 244, 236] as const;
    return mix(base, starCol, twinkle * 0.95);
  }
  return base;
}

function sampleHarmonics(u: number, v: number, t: number): RGB {
  // Multi-band glowing sine harmonics (audio-wave aesthetic)
  let accum: RGB = [15, 14, 19];
  const env = Math.sin(Math.PI * u) ** 1.3;
  const waveColors: RGB[] = [PHOSPHOR, GOLD, VIOLET, CYAN, CORAL];

  for (let i = 0; i < 5; i++) {
    const freq = 2.2 + i * 0.65;
    const speed = (i % 2 === 0 ? 1 : -1) * (1.2 + i * 0.25);
    const phase = i * 1.15;
    const waveY = 0.5 + 0.34 * env * Math.sin(u * Math.PI * 2 * freq + t * speed + phase);
    const dist = Math.abs(v - waveY);
    const glow = Math.exp(-dist * dist * 68);
    accum = [
      accum[0] + waveColors[i][0] * glow * 0.62,
      accum[1] + waveColors[i][1] * glow * 0.62,
      accum[2] + waveColors[i][2] * glow * 0.62,
    ];
  }
  return [clamp255(accum[0]), clamp255(accum[1]), clamp255(accum[2])];
}

function samplePrism(u: number, v: number, t: number): RGB {
  // Rotating radial iridescent aura for the finale collector card
  const dx = (u - 0.5) * 1.8;
  const dy = (v - 0.5) * 1.2;
  const angle = Math.atan2(dy, dx);
  const radius = Math.hypot(dx, dy);
  const swirl = 0.5 + 0.5 * Math.sin(angle * 3 - t * 1.3 + radius * 4.5);
  const ring = Math.pow(0.5 + 0.5 * Math.cos(radius * 7.5 - t * 1.8), 3);
  const aura = palette3(DUSK, VIOLET, PHOSPHOR, GOLD, swirl);
  const withSage = mix(aura, SAGE, ring * 0.28);
  const vignette = Math.max(0.28, 1 - radius * 0.55);
  return mix(OBSIDIAN, withSage, vignette);
}

export function sampleShader(kind: ShaderKind, u: number, v: number, t: number): RGB {
  switch (kind) {
    case "plasma": return samplePlasma(u, v, t);
    case "foil": return sampleFoil(u, v, t);
    case "contours": return sampleContours(u, v, t);
    case "nebula": return sampleNebula(u, v, t);
    case "harmonics": return sampleHarmonics(u, v, t);
    case "prism": return samplePrism(u, v, t);
  }
}

/**
 * Renders a width x rows animated truecolor shader banner using half-block pixels (▀).
 * Optional `wipeProgress` (0..1) sweeps a bright phosphor curtain across on slide change.
 */
export function renderShaderCanvas(
  kind: ShaderKind,
  width: number,
  rows: number,
  t: number,
  wipeProgress = 1,
  artwork?: (u: number, v: number) => RGB,
): string[] {
  const safeW = Math.max(1, width);
  const safeRows = Math.max(1, rows);
  const pixH = safeRows * 2;
  const lines: string[] = [];

  for (let row = 0; row < safeRows; row++) {
    const vTop = (row * 2 + 0.5) / pixH;
    const vBot = (row * 2 + 1.5) / pixH;
    let line = "";

    for (let col = 0; col < safeW; col++) {
      const u = (col + 0.5) / safeW;
      let top = sampleShader(kind, u, vTop, t);
      let bot = sampleShader(kind, u, vBot, t);

      if (artwork) {
        const gleam = 0.08 + 0.3 * Math.pow(Math.max(0, Math.cos(u * 4 - t * 1.5)), 18);
        top = mix(artwork(u, vTop), top, gleam);
        bot = mix(artwork(u, vBot), bot, gleam);
      }
      if (wipeProgress < 1) {
        const edge = wipeProgress * 1.25 - 0.1;
        const dist = Math.abs(u - edge);
        if (dist < 0.08) {
          const flash = (1 - dist / 0.08) * 0.85;
          top = mix(top, GOLD, flash);
          bot = mix(bot, PHOSPHOR, flash);
        } else if (u > edge) {
          top = mix(OBSIDIAN, top, 0.25);
          bot = mix(OBSIDIAN, bot, 0.25);
        }
      }

      const tr = clamp255(top[0]), tg = clamp255(top[1]), tb = clamp255(top[2]);
      const br = clamp255(bot[0]), bg = clamp255(bot[1]), bb = clamp255(bot[2]);
      line += `\x1b[38;2;${tr};${tg};${tb};48;2;${br};${bg};${bb}m▀`;
    }
    lines.push(line + "\x1b[0m");
  }
  return lines;
}

/** Sweeping iridescent truecolor shimmer across headline text. */
export function shimmerText(text: string, t: number, bold = true): string {
  const chars = Array.from(text);
  const len = Math.max(1, chars.length);
  let out = bold ? "\x1b[1m" : "";
  for (let i = 0; i < chars.length; i++) {
    const u = i / len;
    const wave = 0.5 + 0.5 * Math.sin(u * 5.2 - t * 2.8);
    const col = palette3(GOLD, PHOSPHOR, VIOLET, [248, 240, 230], wave);
    out += `\x1b[38;2;${clamp255(col[0])};${clamp255(col[1])};${clamp255(col[2])}m${chars[i]}`;
  }
  return out + "\x1b[0m";
}

/** Glowing 1-line gradient rule that drifts gently with time. */
export function shaderRule(width: number, t: number, kind: ShaderKind): string {
  const safeW = Math.max(1, width);
  let out = "";
  for (let i = 0; i < safeW; i++) {
    const u = (i + 0.5) / safeW;
    const rgb = sampleShader(kind, u, 0.5, t);
    out += `\x1b[38;2;${clamp255(rgb[0])};${clamp255(rgb[1])};${clamp255(rgb[2])}m━`;
  }
  return out + "\x1b[0m";
}
