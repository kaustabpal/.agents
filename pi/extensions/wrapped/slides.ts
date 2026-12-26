import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { day, quote } from "./insights.js";
import { H, portrait, W } from "./portrait.js";
import { renderShaderCanvas, type RGB, type ShaderKind, shaderRule, shimmerText } from "./shaders.js";
import type { Hero, WrappedStats, WrappedStory } from "./types.js";

export const SLIDE_TITLES = ["Print", "SWOT"] as const;

export const SLIDE_SHADERS: readonly ShaderKind[] = ["foil", "plasma"];

export const SLIDE_COUNT = SLIDE_TITLES.length;

export interface StoryLoadState {
  status: "loading" | "ready" | "fallback";
  story: WrappedStory;
  evidence?: boolean;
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

// Average the light in each half-cell to preserve fine strands at terminal scale.
const previews = new WeakMap<Hero, { cols: number; rows: number; colors: RGB[] }>();
function art(hero: Hero, cols: number, rows: number) {
  const saved = previews.get(hero);
  const colors: RGB[] = [];
  if (saved?.cols === cols && saved.rows === rows) {
    return (u: number, v: number) => saved.colors[Math.floor(v * rows) * cols + Math.floor(u * cols)];
  }
  const pixels = portrait(hero);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const x0 = Math.floor((x * W) / cols), y0 = Math.floor((y * H) / rows);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * W) / cols));
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * H) / rows));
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

function cardBody(opts: RenderSlideOptions, index: number) {
  const { stats, state, width, theme, timeSec } = opts;
  const card = state.story.cards[index];
  const lines: string[] = [];
  const centered = (text: string) => lines.push(centerLine(text, width));
  const paragraph = (text: string, tone: ThemeColor) => {
    for (const line of wrapTextWithAnsi(theme.fg(tone, text), Math.min(68, width - 4))) centered(line);
  };

  if (index === 0 && state.story.hero) {
    const h = state.story.hero;
    const tint = (rgb: string, text: string) => "\x1b[38;2;" + rgb + "m" + text + "\x1b[39m";
    centered(tint("207;255;50", theme.bold(h.name.toUpperCase())));
    paragraph(`${h.tier}  //  ${h.medium}  /  LV. ${h.level}`, "text");
    lines.push("");

    if (state.evidence) {
      paragraph(h.aiGenerated ? "Model art weights · 0 to 100" : "Local art weights · 0 to 100", "dim");
      const labels = ["Spread", "Alignment", "Contrast", "Echo"];
      const weights = [h.art.spread, h.art.alignment, h.art.contrast, h.art.echo];
      for (const [i, a] of h.attributes.entries()) {
        centered(
          theme.fg("muted", a.name.padEnd(13)) + " → " +
          theme.fg("accent", labels[i].padEnd(10) + String(weights[i]).padStart(3)),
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

    const suffix = h.aiGenerated ? "" : "%";
    paragraph(
      h.aiGenerated ? `Scored by ${state.story.modelName || "active model"} · 0 to 100` : `Share of ${h.sample} readable sessions`,
      "dim",
    );
    const colors = ["42;247;252", "255;73;149", "181;147;255", "207;255;50"];
    for (const [i, a] of h.attributes.entries()) {
      const bars = Math.max(5, Math.min(22, width - 21));
      const filled = Math.round((a.value * bars) / 100);
      const valText = h.aiGenerated || h.sample ? String(a.value).padStart(4) + suffix : "    -";
      centered(
        theme.fg("text", a.name.padEnd(14)) +
        tint(colors[i], "▰".repeat(filled)) +
        theme.fg("borderMuted", "▱".repeat(bars - filled)) +
        tint(colors[i], valText),
      );
    }
    lines.push("");
    centered(tint("42;247;252", "TYPE  //  " + h.personality.toUpperCase()));
    paragraph(h.tagline, "text");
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
      const score = h.aiGenerated ? `${a.value}/100` : `${a.hits} / ${h.sample}`;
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
  const safeIdx = ((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
  const shaderKind = SLIDE_SHADERS[safeIdx];

  const bannerRows = safeIdx === 0
    ? Math.max(4, Math.min(bodyHeight - 11, Math.round(width * 0.255)))
    : Math.max(2, Math.min(5, Math.floor(bodyHeight * 0.18)));
  const hero = state.story.hero;
  const banner = renderShaderCanvas(
    shaderKind,
    width,
    bannerRows,
    timeSec + ((hero?.seed ?? 0) % 20),
    wipeProgress,
    safeIdx === 0 && hero ? art(hero, width, 2 * bannerRows) : undefined,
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
  const unit = h.aiGenerated ? "/100" : "%";
  return [
    heading + " · #" + h.edition,
    h.name + " · " + h.tier + " · " + h.medium + " · LV " + h.level,
    ...h.attributes.map(a => a.name.padEnd(14) + (h.aiGenerated || h.sample ? a.value + unit : "n/a")),
    "Interaction type · " + h.personality + " — " + h.tagline,
    `${stats.sessions} sessions · ${stats.activeDays} days · ${stats.prompts.length} prompts`,
  ].join("\n");
}
