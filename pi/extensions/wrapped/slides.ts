import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { plate } from "../orbit.js";
import { renderShaderCanvas, type ShaderKind, shaderRule, shimmerText } from "./shaders.js";
import type { WrappedStats, WrappedStory } from "./types.js";

export const SLIDE_TITLES = [
  "Cover",
  "Archetype",
  "Eras",
  "Fun Facts",
  "Alter Ego",
  "Finale",
] as const;

export const SLIDE_SHADERS: readonly ShaderKind[] = [
  "plasma",
  "foil",
  "contours",
  "nebula",
  "harmonics",
  "prism",
];

export const SLIDE_COUNT = SLIDE_TITLES.length;

const LOADING_QUIPS = [
  "Reading your midnight terminal energy…",
  "Decoding hundreds of sessions into pure personality…",
  "Forging your holographic coding archetype…",
  "Curating affectionate roasts from your real habits…",
];

export interface StoryLoadState {
  status: "loading" | "ready" | "fallback";
  story: WrappedStory;
  note?: string;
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

function formatHour(h: number): string {
  const mod = ((h % 24) + 24) % 24;
  if (mod === 0) return "12 AM";
  if (mod < 12) return `${mod} AM`;
  if (mod === 12) return "12 PM";
  return `${mod - 12} PM`;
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

function chipRow(theme: Theme, items: string[], width: number, tones: ThemeColor[] = ["accent", "warning", "thinkingText"]): string[] {
  const rendered = items.map((item, i) =>
    theme.fg(tones[i % tones.length], "◆ ") + theme.fg("text", item),
  );
  const joined = rendered.join(theme.fg("borderMuted", "   ·   "));
  if (visibleWidth(joined) <= width) return [centerLine(joined, width)];
  return rendered.map((r) => "  " + truncateToWidth(r, Math.max(10, width - 2)));
}

// ─── Card 1: Cover ────────────────────────────────────────────────────────

function cardCover(stats: WrappedStats, state: StoryLoadState, theme: Theme, width: number, t: number): string[] {
  const s = state.story;
  const lines: string[] = [];
  const badge = plate((x) => theme.fg("accent", x), `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`);
  lines.push(centerLine(badge, width));
  lines.push("");
  lines.push(centerLine(shimmerText(s.headline.toUpperCase(), t), width));
  lines.push("");
  for (const l of wrapTextWithAnsi(theme.fg("text", s.subhead), Math.max(16, Math.min(width - 4, 68)))) {
    lines.push(centerLine(l, width));
  }
  lines.push("");

  const moodChips = [
    `${stats.sessions} sessions`,
    `${stats.longestStreak}-day streak`,
    `peak ${formatHour(stats.peakHour)}`,
  ];
  lines.push(...chipRow(theme, moodChips, width));

  if (state.status === "loading") {
    const quip = LOADING_QUIPS[Math.floor(t / 1.8) % LOADING_QUIPS.length];
    lines.push("");
    lines.push(centerLine(theme.fg("accent", "⬡ ") + theme.fg("dim", quip), width));
  } else if (s.modelName) {
    lines.push("");
    lines.push(centerLine(theme.fg("dim", `crafted with ${s.modelName}  ·  press → to enter`), width));
  } else {
    lines.push("");
    lines.push(centerLine(theme.fg("dim", "press → or Space to begin your story"), width));
  }
  return lines;
}

// ─── Card 2: Coding Archetype (Direction 2 — Archetype + 2 Punchy Tells) ──

function cardArchetype(state: StoryLoadState, theme: Theme, width: number, bodyHeight: number, t: number): string[] {
  const s = state.story;
  const lines: string[] = [];
  lines.push(centerLine(theme.fg("dim", "YOUR CODING ARCHETYPE"), width));
  lines.push("");
  lines.push(centerLine(shimmerText(s.archetypeTitle.toUpperCase(), t), width));
  lines.push("");

  const readWidth = Math.max(20, Math.min(width - 8, 60));
  for (const l of wrapTextWithAnsi(theme.fg("text", s.archetypeTagline), readWidth)) {
    lines.push(centerLine(l, width));
  }

  lines.push("");
  lines.push(centerLine(theme.fg("borderMuted", "─".repeat(Math.min(34, Math.max(14, width - 12)))), width));
  lines.push("");

  const known = s.archetypeTraits[0] ?? "tight shipping loops";
  const tell = s.archetypeTraits[1] ?? "never settling for rough drafts";
  const leftTell = theme.fg("accent", theme.bold("KNOWN FOR")) + "  " + theme.fg("text", known);
  const rightTell = theme.fg("thinkingText", theme.bold("DEAD GIVEAWAY")) + "  " + theme.fg("text", tell);
  const combined = leftTell + theme.fg("borderMuted", "   ·   ") + rightTell;

  if (visibleWidth(combined) <= width - 2) {
    lines.push(centerLine(combined, width));
  } else {
    lines.push(centerLine(leftTell, width));
    lines.push(centerLine(rightTell, width));
  }

  const avail = Math.max(lines.length, bodyHeight - 8);
  const topPad = Math.max(0, Math.floor((avail - lines.length) / 2));
  return [...Array.from({ length: topPad }, () => ""), ...lines];
}

// ─── Card 3: Your Eras ────────────────────────────────────────────────────

function cardEras(state: StoryLoadState, theme: Theme, width: number, t: number): string[] {
  const s = state.story;
  const lines: string[] = [];
  lines.push("  " + shimmerText("YOUR CODING ERAS", t) + "   " + theme.fg("dim", "the chapters that defined your year"));
  lines.push("");

  const tones: ThemeColor[] = ["accent", "warning", "thinkingText"];
  for (let i = 0; i < s.eras.length; i++) {
    const era = s.eras[i];
    const num = theme.fg(tones[i % tones.length], theme.bold(`0${i + 1}`));
    const title = theme.fg("text", theme.bold(era.name));
    const vibe = theme.fg("dim", `  ·  ${era.vibe}`);
    lines.push(`  ${num}  ${title}${vibe}`);
    lines.push(...wrapIndented(era.blurb, width, 6, (x) => theme.fg("muted", x)));
    if (i < s.eras.length - 1) lines.push("");
  }
  return lines;
}

// ─── Card 4: Fun Facts About You ──────────────────────────────────────────

function cardFunFacts(state: StoryLoadState, theme: Theme, width: number, t: number): string[] {
  const s = state.story;
  const lines: string[] = [];
  lines.push("  " + shimmerText("FUN FACTS ABOUT YOU", t) + "   " + theme.fg("dim", "unfiltered truths from your logs"));
  lines.push("");

  const tones: ThemeColor[] = ["accent", "thinkingText", "warning", "success"];
  for (let i = 0; i < s.funFacts.length; i++) {
    const item = s.funFacts[i];
    const badge = theme.fg(tones[i % tones.length], theme.bold(`⬢ ${item.label.toUpperCase()}`));
    lines.push(`  ${badge}`);
    lines.push(...wrapIndented(item.fact, width, 4, (x) => theme.fg("text", x)));
    if (i < s.funFacts.length - 1) lines.push("");
  }
  return lines;
}

// ─── Card 5: Alter Ego & Vibe ─────────────────────────────────────────────

function cardAlterEgo(state: StoryLoadState, theme: Theme, width: number, t: number): string[] {
  const s = state.story;
  const lines: string[] = [];
  lines.push("  " + shimmerText("YOUR CODING ALTER EGO", t) + "   " + theme.fg("dim", "mood, moves & guilty pleasures"));
  lines.push("");

  const rows: Array<{ k: string; v: string; tone: ThemeColor }> = [
    { k: "SOUNDTRACK VIBE", v: s.codingVibe, tone: "thinkingText" },
    { k: "SIGNATURE MOVE", v: s.signatureMove, tone: "accent" },
    { k: "GUILTY PLEASURE", v: s.guiltyPleasure, tone: "warning" },
    { k: "SPIRIT TOOL", v: s.spiritTool, tone: "success" },
  ];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    lines.push("  " + theme.fg(r.tone, theme.bold(`◆ ${r.k}`)));
    lines.push(...wrapIndented(r.v, width, 4, (x) => theme.fg("text", x)));
    if (i < rows.length - 1) lines.push("");
  }
  return lines;
}

// ─── Card 6: Finale / Collector Share Card ────────────────────────────────

function cardFinale(stats: WrappedStats, state: StoryLoadState, theme: Theme, width: number, t: number): string[] {
  const s = state.story;
  const lines: string[] = [];
  lines.push(centerLine(theme.fg("dim", `${stats.scopeLabel.toUpperCase()} COLLECTOR CARD`), width));
  lines.push("");
  lines.push(centerLine(shimmerText(s.archetypeTitle.toUpperCase(), t), width));
  lines.push(centerLine(theme.fg("thinkingText", s.codingVibe), width));
  lines.push("");
  lines.push(centerLine(theme.fg("accent", theme.bold("SUPERPOWER")), width));
  for (const l of wrapTextWithAnsi(theme.fg("text", s.superpower), Math.max(16, Math.min(width - 4, 68)))) {
    lines.push(centerLine(l, width));
  }
  lines.push("");
  for (const l of wrapTextWithAnsi(theme.fg("muted", `"${s.closingManifesto}"`), Math.max(16, Math.min(width - 4, 68)))) {
    lines.push(centerLine(l, width));
  }
  lines.push("");
  lines.push(centerLine(
    theme.fg("dim", "Press ") + theme.fg("accent", theme.bold("c")) +
    theme.fg("dim", " to copy share card  ·  ") +
    theme.fg("accent", theme.bold("r")) +
    theme.fg("dim", " for a fresh LLM spin"),
    width,
  ));
  return lines;
}

// ─── Public Deck Renderer & Share Card ────────────────────────────────────

export function renderSlide(opts: RenderSlideOptions): string[] {
  const { index, stats, state, theme, width, bodyHeight, timeSec, wipeProgress, revealProgress } = opts;
  const safeIdx = ((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
  const shaderKind = SLIDE_SHADERS[safeIdx];

  // Dynamic shader banner height — bigger on Cover/Archetype/Finale, balanced on content cards
  const desiredBanner = safeIdx === 0 || safeIdx === 1 || safeIdx === 5 ? 6 : 4;
  const bannerRows = Math.max(2, Math.min(desiredBanner, Math.floor(bodyHeight * 0.34)));
  const banner = renderShaderCanvas(shaderKind, width, bannerRows, timeSec, wipeProgress);
  const divider = shaderRule(width, timeSec, shaderKind);

  if (stats.sessions === 0) {
    return [
      ...banner,
      divider,
      "",
      centerLine(theme.fg("text", `No Pi sessions found for ${stats.scopeLabel}.`), width),
      stats.availableYears.length > 0
        ? centerLine(theme.fg("dim", `Try /wrapped ${stats.availableYears[0]} or /wrapped all`), width)
        : centerLine(theme.fg("dim", "Code with Pi and come back for your story."), width),
    ];
  }

  let content: string[];
  switch (safeIdx) {
    case 0: content = cardCover(stats, state, theme, width, timeSec); break;
    case 1: content = cardArchetype(state, theme, width, bodyHeight, timeSec); break;
    case 2: content = cardEras(state, theme, width, timeSec); break;
    case 3: content = cardFunFacts(state, theme, width, timeSec); break;
    case 4: content = cardAlterEgo(state, theme, width, timeSec); break;
    default: content = cardFinale(stats, state, theme, width, timeSec); break;
  }

  // Smooth staggered reveal of content lines when entering a new card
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
  const lines = [
    `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`,
    `${story.headline}`,
    "",
    `Archetype:      ${story.archetypeTitle} (${story.archetypeRarity})`,
    `Vibe:           ${story.codingVibe}`,
    `Signature Move: ${story.signatureMove}`,
    `Spirit Tool:    ${story.spiritTool}`,
    `Superpower:     ${story.superpower}`,
    "",
    "Fun Facts:",
    ...story.funFacts.map((f) => `- ${f.label}: ${f.fact}`),
    "",
    `"${story.closingManifesto}"`,
  ];
  return lines.join("\n");
}
