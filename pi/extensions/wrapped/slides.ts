import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { getPalette, type RGB3 } from "./avatar.js";
import { formatBorderStats } from "./export.js";
import { day, quote } from "./insights.js";
import { H, portrait, W } from "./portrait.js";
import { renderShaderCanvas, type RGB, type ShaderKind, shaderRule, shimmerText } from "./shaders.js";
import type { Hero, WrappedStats, WrappedStory } from "./types.js";

export const SLIDE_TITLES = ["Card", "SWOT"] as const;

export const SLIDE_SHADERS: readonly ShaderKind[] = ["foil", "plasma"];

export const SLIDE_COUNT = SLIDE_TITLES.length;

export interface StoryLoadState {
  status: "loading" | "ready" | "fallback";
  story: WrappedStory;
  evidence?: boolean;
  modelLabel?: string;
}

export interface RenderSlideOptions {
  index: number;
  stats: WrappedStats;
  state: StoryLoadState;
  theme: Theme;
  width: number;
  bodyHeight: number;
  timeSec: number;
  wipeProgress: number; // 0..1
  revealProgress: number; // 0..1
}

function centerLine(text: string, width: number): string {
  const clipped = truncateToWidth(text, width);
  const w = visibleWidth(clipped);
  const left = Math.max(0, Math.floor((width - w) / 2));
  return " ".repeat(left) + clipped;
}

function wrapIndented(text: string, width: number, indent = 2, colorFn?: (s: string) => string): string[] {
  const pad = " ".repeat(indent);
  const inner = Math.max(10, width - indent);
  const wrapped = wrapTextWithAnsi(colorFn ? colorFn(text) : text, inner);
  return wrapped.map((l) => pad + l);
}

function tintRgb(c: RGB3, text: string): string {
  return `\x1b[38;2;${c[0]};${c[1]};${c[2]}m${text}\x1b[39m`;
}

function bgPill(bg: RGB3, fg: RGB3, text: string): string {
  return `\x1b[48;2;${bg[0]};${bg[1]};${bg[2]};38;2;${fg[0]};${fg[1]};${fg[2]};1m${text}\x1b[22;39;49m`;
}

function renderGlimmerBar(barWidth: number, t: number): string {
  const w = Math.max(12, Math.min(36, barWidth));
  const head = (0.5 + 0.5 * Math.sin(t * 2.1)) * (w - 1);
  let out = "";
  for (let i = 0; i < w; i++) {
    const dist = Math.abs(i - head);
    const glow = Math.exp(-dist * dist * 0.18);
    const r = Math.round(34 + glow * 195);
    const g = Math.round(62 + glow * 188);
    const b = Math.round(98 + glow * 157);
    const ch = dist < 0.75 ? "◆" : dist < 2.2 ? "━" : "─";
    out += `\x1b[38;2;${r};${g};${b}m${ch}`;
  }
  return out + "\x1b[39m";
}

function renderLoadingSlide(opts: RenderSlideOptions): string[] {
  const { stats, state, theme, width, bodyHeight, timeSec } = opts;
  const bandRows = Math.max(2, Math.min(4, Math.floor((bodyHeight - 9) / 2)));
  const topBand = renderShaderCanvas("foil", width, bandRows, timeSec * 1.15, 1);
  const botBand = renderShaderCanvas("foil", width, bandRows, timeSec * 1.15 + 3.14, 1);
  const topRule = shaderRule(width, timeSec * 1.3, "foil");
  const botRule = shaderRule(width, timeSec * 1.3 + 1.8, "foil");

  const model = state.modelLabel || "your active model";
  const phases = [
    `Analyzing ${stats.sessions} sessions · ${stats.prompts.length.toLocaleString("en-US")} prompts`,
    `Synthesizing engineering archetype with ${model}`,
    `Composing procedural artwork & trading card`,
  ];
  const phaseIdx = Math.floor(timeSec / 2.4) % phases.length;
  const dots = ".".repeat((Math.floor(timeSec * 2.5) % 3) + 1).padEnd(3, " ");

  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
  const gemA = pulse > 0.5 ? "◆" : "◇";
  const gemB = pulse > 0.5 ? "◇" : "◆";
  const emblem = centerLine(
    tintRgb([24, 240, 255], gemB) + "   " +
    tintRgb([210, 255, 58], gemA) + "   " +
    tintRgb([255, 46, 136], gemB),
    width,
  );

  const headline = centerLine(shimmerText(`GENERATING YOUR ${stats.scopeLabel} CARD`, timeSec * 1.35, true), width);
  const bar = centerLine(renderGlimmerBar(width - 12, timeSec), width);
  const sub = centerLine(theme.fg("text", phases[phaseIdx] + dots), width);
  const meta = centerLine(
    theme.fg("dim", `${stats.activeDays} active days · ${stats.longestStreak}d streak · cached locally`),
    width,
  );

  const centerBlock = [emblem, "", headline, "", bar, "", sub, meta];
  const midHeight = Math.max(centerBlock.length, bodyHeight - bandRows * 2 - 2);
  const padTop = Math.max(0, Math.floor((midHeight - centerBlock.length) / 2));
  const padBot = Math.max(0, midHeight - centerBlock.length - padTop);

  const lines: string[] = [
    ...topBand,
    topRule,
    ...Array.from({ length: padTop }, () => ""),
    ...centerBlock,
    ...Array.from({ length: padBot }, () => ""),
    botRule,
    ...botBand,
  ];
  return lines.slice(0, bodyHeight).map(l => (visibleWidth(l) > width ? truncateToWidth(l, width) : l));
}

// Sample the exact same focal crop (12%..76%) used in the saved PNG artwork window.
const previews = new WeakMap<Hero, { cols: number; rows: number; colors: RGB[] }>();
function artSampler(hero: Hero, cols: number, rows: number) {
  const saved = previews.get(hero);
  if (saved?.cols === cols && saved.rows === rows) {
    return (u: number, v: number) => saved.colors[Math.floor(v * rows) * cols + Math.floor(u * cols)];
  }
  const pixels = portrait(hero);
  const colors: RGB[] = [];
  const vStart = 0.12;
  const vSpan = 0.64;
  for (let y = 0; y < rows; y++) {
    const y0 = Math.floor((vStart + (y / rows) * vSpan) * H);
    const y1 = Math.max(y0 + 1, Math.min(H, Math.floor((vStart + ((y + 1) / rows) * vSpan) * H)));
    for (let x = 0; x < cols; x++) {
      const x0 = Math.floor((x * W) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * W) / cols));
      let r = 0, g = 0, b = 0;
      for (let j = y0; j < y1; j++) {
        for (let i = x0; i < x1; i++) {
          const c = pixels[j * W + i];
          r += (c >> 16) ** 2;
          g += ((c >> 8) & 255) ** 2;
          b += (c & 255) ** 2;
        }
      }
      const n = (x1 - x0) * (y1 - y0);
      colors.push([Math.sqrt(r / n), Math.sqrt(g / n), Math.sqrt(b / n)]);
    }
  }
  previews.set(hero, { cols, rows, colors });
  return (u: number, v: number) => colors[Math.floor(v * rows) * cols + Math.floor(u * cols)];
}

function renderFrontSlide(opts: RenderSlideOptions): string[] {
  const { stats, state, theme, width, bodyHeight, timeSec, wipeProgress } = opts;
  const h = state.story.hero!;
  const pal = getPalette(h.palette);
  const title = (h.personality || h.name).toUpperCase();

  // Exact 1-to-1 layout matching the saved PNG:
  // Top breathing row -> Title + Subtitle -> Inset artwork window -> PROFILE tag + description -> Bottom breathing row
  const headerLines = [
    "",
    centerLine(shimmerText(title, timeSec, true), width),
    centerLine(theme.fg("dim", `ENGINEERING ARCHETYPE // ${stats.scopeLabel}`), width),
  ];

  const desc = h.description || h.tagline;
  const textWidth = Math.max(18, width - 6);
  const wrappedDesc = wrapTextWithAnsi(theme.fg("text", desc), textWidth);
  const tagLine = "  " + tintRgb(pal.primary, "▌") + bgPill(pal.deep, pal.primary, " PROFILE ");
  const footerLines = [
    tagLine,
    "",
    ...wrappedDesc.map(l => "  " + l),
    "",
  ];

  // Keep artwork compact enough (~52% max) so the description ALWAYS fits completely with generous bottom breathing room.
  const chromeRows = headerLines.length + footerLines.length + 2; // +2 gaps around artwork
  const maxArtRows = Math.max(6, Math.floor(bodyHeight * 0.52));
  const availArtRows = Math.max(5, bodyHeight - chromeRows);
  const artRows = Math.min(maxArtRows, availArtRows);

  const artPad = width >= 44 ? 2 : 0;
  const artWidth = Math.max(16, width - artPad * 2);
  const rawBanner = renderShaderCanvas(
    "foil",
    artWidth,
    artRows,
    timeSec + (h.seed % 20),
    wipeProgress,
    artSampler(h, artWidth, 2 * artRows),
  );
  const artBanner = rawBanner.map(line => " ".repeat(artPad) + line);

  return [
    ...headerLines,
    "",
    ...artBanner,
    "",
    ...footerLines,
  ].map(l => (visibleWidth(l) > width ? truncateToWidth(l, width) : l));
}

function renderBackSlide(opts: RenderSlideOptions): string[] {
  const { stats, state, width, bodyHeight, theme, timeSec, wipeProgress, revealProgress } = opts;
  const card = state.story.cards[1];
  const bannerRows = Math.max(2, Math.min(4, Math.floor(bodyHeight * 0.14)));
  const banner = renderShaderCanvas("plasma", width, bannerRows, timeSec, wipeProgress);
  const divider = shaderRule(width, timeSec, "plasma");

  const lines: string[] = [];
  const centered = (text: string) => lines.push(centerLine(text, width));
  const paragraph = (text: string, tone: ThemeColor) => {
    for (const line of wrapTextWithAnsi(theme.fg(tone, text), Math.min(58, width - 4))) centered(line);
  };

  for (const line of wrapTextWithAnsi(card.title.toUpperCase(), width - 4)) centered(shimmerText(line, timeSec));
  if (card.intro) {
    lines.push("");
    paragraph(card.intro, "dim");
  }

  const tones: ThemeColor[] = ["accent", "thinkingText", "warning"];
  for (const [i, row] of card.rows.entries()) {
    lines.push("");
    const tone = tones[i % tones.length];
    const p = row.example;
    if (state.evidence && p) {
      lines.push("  " + theme.fg(tone, theme.bold(`▌ ${row.label} · ${day(p)} · ${p.project}`)));
      lines.push(...wrapIndented(p.text ? quote(p, 240) : "No excerpt available.", width, 4, t => theme.fg("text", t)));
    } else {
      lines.push("  " + theme.fg(tone, theme.bold("▌ " + row.label.toUpperCase())));
      lines.push(...wrapIndented(row.text, width, 4, t => theme.fg("text", t)));
    }
  }

  const clampedReveal = Math.max(0, Math.min(1, revealProgress));
  const visibleCount = clampedReveal >= 1 ? lines.length : Math.max(1, Math.ceil(lines.length * clampedReveal));
  void stats;
  return [
    ...banner,
    divider,
    "",
    ...lines.slice(0, visibleCount).map(l => (visibleWidth(l) > width ? truncateToWidth(l, width) : l)),
  ];
}

export function renderSlide(opts: RenderSlideOptions): string[] {
  const { index, stats, state, theme, width, bodyHeight, timeSec, wipeProgress } = opts;

  if (state.status === "loading") {
    return renderLoadingSlide(opts);
  }

  if (stats.sessions === 0 || !state.story.hero) {
    const banner = renderShaderCanvas("foil", width, Math.max(4, Math.floor(bodyHeight * 0.35)), timeSec, wipeProgress);
    return [
      ...banner,
      shaderRule(width, timeSec, "foil"),
      "",
      centerLine(theme.fg("text", `No Pi sessions found for ${stats.scopeLabel}.`), width),
      centerLine(theme.fg("dim", "Code with Pi and come back for your card."), width),
    ];
  }

  const safeIdx = ((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
  return safeIdx === 0 ? renderFrontSlide(opts) : renderBackSlide(opts);
}

export function buildShareCard(stats: WrappedStats, story: WrappedStory): string {
  const heading = `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`;
  const h = story.hero;
  if (!h) return heading + "\nNo prompts yet.";
  return [
    heading + " · #" + h.edition,
    (h.personality || h.name).toUpperCase(),
    h.description || h.tagline,
    formatBorderStats(stats),
  ].join("\n");
}
