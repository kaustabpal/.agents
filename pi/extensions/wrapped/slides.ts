import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { getPalette, type RGB3 } from "./avatar.js";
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

function formatTokens(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

function tintRgb(c: RGB3, text: string): string {
  return `\x1b[38;2;${c[0]};${c[1]};${c[2]}m${text}\x1b[39m`;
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
  return out + "\x1b[0m";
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
    `Synthesizing archetype with ${model}`,
    `Composing procedural artwork & card profile`,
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

// Average the light in each half-cell over the hero focal window (upper ~70% of full-art portrait).
const previews = new WeakMap<Hero, { cols: number; rows: number; colors: RGB[] }>();
function artSampler(hero: Hero, cols: number, rows: number) {
  const saved = previews.get(hero);
  if (saved?.cols === cols && saved.rows === rows) {
    return (u: number, v: number) => saved.colors[Math.floor(v * rows) * cols + Math.floor(u * cols)];
  }
  const pixels = portrait(hero);
  const colors: RGB[] = [];
  const vStart = 0.03;
  const vSpan = 0.67;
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

function cardBody(opts: RenderSlideOptions, index: number): string[] {
  const { stats, state, width, theme, timeSec } = opts;
  const card = state.story.cards[index];
  const lines: string[] = [];
  const centered = (text: string) => lines.push(centerLine(text, width));
  const paragraph = (text: string, tone: ThemeColor) => {
    for (const line of wrapTextWithAnsi(theme.fg(tone, text), Math.min(62, width - 4))) centered(line);
  };

  if (index === 0 && state.story.hero) {
    const h = state.story.hero;
    const pal = getPalette(h.palette);
    const title = (h.personality || h.name).toUpperCase();

    if (state.evidence) {
      centered(tintRgb(pal.accent, theme.bold(`◆  ${title}  ◆`)));
      paragraph(`${h.tier} · LV. ${h.level} · ${h.motif} / ${h.palette}`, "dim");
      lines.push("");
      const barColors: RGB3[] = [pal.primary, pal.secondary, pal.accent, pal.highlight];
      for (const [i, a] of h.attributes.entries()) {
        const bars = Math.max(5, Math.min(20, width - 21));
        const filled = Math.round((a.value * bars) / 100);
        centered(
          theme.fg("text", a.name.padEnd(13)) +
          tintRgb(barColors[i], "▰".repeat(filled)) +
          theme.fg("borderMuted", "▱".repeat(bars - filled)) +
          tintRgb(barColors[i], String(a.value).padStart(4)),
        );
      }
      const meta = stats.metadata;
      if (meta) {
        lines.push("");
        const topModel = meta.topModels[0]?.name ?? "n/a";
        const topProj = meta.topProjects[0]?.name ?? "n/a";
        paragraph(
          `${formatTokens(meta.tokens.total)} tokens · ${meta.toolCalls.toLocaleString("en-US")} tools (${meta.toolSuccessRate}% ok) · ${stats.longestStreak}d streak`,
          "text",
        );
        paragraph(`Top model: ${topModel} · Top project: ${topProj}`, "dim");
      }
      return lines;
    }

    // Reference-inspired Full-Art Front Card:
    // Archetype nameplate -> personal paragraph -> 4 diamond stats -> collector footer
    centered(tintRgb(pal.primary, "◆ ") + shimmerText(title, timeSec, true) + tintRgb(pal.primary, " ◆"));
    paragraph(`${h.tier.toUpperCase()}  ·  LV. ${h.level}  ·  ${h.motif.toUpperCase()} / ${h.palette.toUpperCase()}`, "dim");
    lines.push("");
    paragraph(h.description || h.tagline, "text");
    lines.push("");

    const codes = ["CUR", "PRC", "ART", "ITR"];
    const statCols: RGB3[] = [pal.primary, pal.secondary, pal.accent, pal.primary];
    const statBadges = h.attributes.slice(0, 4).map((a, i) =>
      tintRgb(statCols[i], "◆ ") + theme.fg("dim", codes[i] + " ") + tintRgb(pal.highlight, theme.bold(String(a.value))),
    );
    centered(statBadges.join("   "));
    lines.push("");
    const tokenPart = stats.metadata?.tokens.total ? ` · ${formatTokens(stats.metadata.tokens.total)} tok` : "";
    paragraph(`${stats.sessions} sessions · ${stats.activeDays} days · ${stats.prompts.length} prompts${tokenPart}`, "dim");
    return lines;
  }

  if (index === 1 && state.evidence && state.story.hero) {
    const h = state.story.hero;
    centered(theme.fg("accent", h.aiGenerated ? "ATTRIBUTE NOTES" : "HOW TO READ YOUR STATS"));
    paragraph(
      h.aiGenerated
        ? "Grounded in your cached 2026 prompts and session metadata."
        : "Share of readable sessions with at least one matching prompt.",
      "muted",
    );
    for (const a of h.attributes) {
      const score = h.aiGenerated ? `${a.value}/99` : `${a.hits} / ${h.sample}`;
      lines.push("", "  " + theme.bold(a.name) + "  ·  " + score);
      lines.push(...wrapIndented(a.meaning, width, 4));
    }
    lines.push("");
  }

  if (!state.evidence) centered(theme.fg("dim", card.eyebrow.toUpperCase()));
  lines.push("");
  for (const line of wrapTextWithAnsi(card.title.toUpperCase(), width - 4)) centered(shimmerText(line, timeSec));
  if (card.intro) {
    lines.push("");
    paragraph(card.intro, "text");
  }
  const tones: ThemeColor[] = ["accent", "thinkingText", "warning"];
  for (const [i, row] of card.rows.entries()) {
    lines.push("");
    const tone = tones[i % tones.length];
    const p = row.example;
    if (state.evidence && p) {
      lines.push("  " + theme.fg(tone, theme.bold(`◆ ${row.label} · ${day(p)} · ${p.project}`)));
      lines.push(...wrapIndented(p.text ? quote(p, 240) : "No excerpt available.", width, 4, t => theme.fg("text", t)));
    } else {
      lines.push("  " + theme.fg(tone, theme.bold("◆ " + row.label.toUpperCase())));
      lines.push(...wrapIndented(row.text, width, 4, t => theme.fg("text", t)));
    }
  }
  return lines;
}

export function renderSlide(opts: RenderSlideOptions): string[] {
  const { index, stats, state, theme, width, bodyHeight, timeSec, wipeProgress, revealProgress } = opts;

  // Full-card stylized glimmer loading view while generating with the active model.
  if (state.status === "loading") {
    return renderLoadingSlide(opts);
  }

  const safeIdx = ((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
  const shaderKind = SLIDE_SHADERS[safeIdx];

  const bannerRows = safeIdx === 0
    ? Math.max(6, Math.min(bodyHeight - 10, Math.round(bodyHeight * 0.52)))
    : Math.max(2, Math.min(5, Math.floor(bodyHeight * 0.18)));
  const hero = state.story.hero;
  const banner = renderShaderCanvas(
    shaderKind,
    width,
    bannerRows,
    timeSec + ((hero?.seed ?? 0) % 20),
    wipeProgress,
    safeIdx === 0 && hero ? artSampler(hero, width, 2 * bannerRows) : undefined,
  );
  const divider = shaderRule(width, timeSec, shaderKind);

  if (stats.sessions === 0) {
    return [
      ...banner,
      divider,
      "",
      centerLine(theme.fg("text", `No Pi sessions found for ${stats.scopeLabel}.`), width),
      centerLine(theme.fg("dim", "Code with Pi and come back for your card."), width),
    ];
  }

  const content = cardBody(opts, safeIdx);
  for (let i = content.length - 1; i >= 0 && content.length + bannerRows + 2 > bodyHeight; i--) {
    if (content[i] === "") content.splice(i, 1);
  }

  const clampedReveal = Math.max(0, Math.min(1, revealProgress));
  const visibleContentCount = clampedReveal >= 1
    ? content.length
    : Math.max(1, Math.ceil(content.length * clampedReveal));
  const revealed = content.slice(0, visibleContentCount);

  return [
    ...banner,
    divider,
    "",
    ...revealed.map((l) => (visibleWidth(l) > width ? truncateToWidth(l, width) : l)),
  ];
}

export function buildShareCard(stats: WrappedStats, story: WrappedStory): string {
  const heading = `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`;
  const h = story.hero;
  if (!h) return heading + "\nNo prompts yet.";
  return [
    heading + " · #" + h.edition,
    `${h.personality} · ${h.tier} · LV ${h.level}`,
    h.description || h.tagline,
    h.attributes.map(a => `${a.name.slice(0, 3).toUpperCase()} ${a.value}`).join(" · "),
    `${stats.sessions} sessions · ${stats.activeDays} days · ${stats.prompts.length} prompts`,
  ].join("\n");
}
