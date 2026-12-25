/**
 * Compact, animated PI WRAPPED card rendered as Pi's startup header.
 *
 * Replaces the old boot panel: one border-framed card with clickable slide
 * tabs, a truecolor shader strip, and a shimmering headline. It auto-advances
 * through the wrapped story cards and cycles on demand from a global shortcut.
 */
import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { plate } from "../orbit.js";
import { renderShaderCanvas, shimmerText, type ShaderKind } from "../wrapped/shaders.js";
import { SLIDE_COUNT, SLIDE_SHADERS, SLIDE_TITLES } from "../wrapped/slides.js";
import type { WrappedStats, WrappedStory } from "../wrapped/types.js";

export const HEADER_CONTENT_ROWS = 5;
export const HEADER_AUTO_ADVANCE_MS = 6500;
const FRAME_MS = 120;
/** Shader strip row + content rows; rows 1..BODY_ROWS are clickable to advance. */
const BODY_ROWS = 1 + HEADER_CONTENT_ROWS;

function formatHour(h: number): string {
  const mod = ((h % 24) + 24) % 24;
  if (mod === 0) return "12 AM";
  if (mod < 12) return `${mod} AM`;
  if (mod === 12) return "12 PM";
  return `${mod - 12} PM`;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

export interface HeaderTabSpan {
  start: number;
  end: number;
  index: number;
}

export interface HeaderRenderInput {
  theme: Theme;
  stats: WrappedStats;
  story: WrappedStory;
  slide: number;
  width: number;
  timeSec: number;
}

export interface HeaderRenderResult {
  lines: string[];
  tabSpans: HeaderTabSpan[];
}

function chips(theme: Theme, items: string[], tones: ThemeColor[]): string {
  return items
    .map((item, i) => theme.fg(tones[i % tones.length], "◆ ") + theme.fg("text", item))
    .join(theme.fg("borderMuted", "   "));
}

function slideLines(
  theme: Theme,
  stats: WrappedStats,
  story: WrappedStory,
  safeSlide: number,
  timeSec: number,
): string[] {
  if (stats.sessions === 0) {
    return [
      shimmerText("NO SESSIONS YET", timeSec),
      theme.fg("text", `No Pi sessions found in ${stats.scopeLabel.toLowerCase()}.`),
      theme.fg("dim", "Run /wrapped all to see your full history."),
    ];
  }

  const tones: ThemeColor[] = ["accent", "warning", "thinkingText", "success"];
  const topProject = stats.topProjects[0]?.name;

  switch (safeSlide) {
    case 0:
      return [
        shimmerText(story.headline.toUpperCase(), timeSec),
        theme.fg("text", story.subhead),
        chips(
          theme,
          [
            `${stats.sessions} sessions`,
            `${stats.longestStreak}-day streak`,
            `peak ${formatHour(stats.peakHour)}`,
          ],
          tones,
        ),
        chips(
          theme,
          [
            `${formatTokens(stats.totalTokens)} tokens`,
            `${stats.toolCallsTotal.toLocaleString("en-US")} tools`,
            ...(topProject ? [topProject] : []),
          ],
          ["thinkingText", "success", "accent"],
        ),
        theme.fg(
          "dim",
          stats.firstDate && stats.lastDate
            ? `${stats.firstDate} → ${stats.lastDate} · ${stats.activeDays} active days`
            : `${stats.activeDays} active days`,
        ),
      ];
    case 1:
      return [
        shimmerText(story.archetypeTitle.toUpperCase(), timeSec),
        theme.fg("thinkingText", `✦  ${story.archetypeRarity}  ✦`),
        theme.fg("text", `"${story.archetypeTagline}"`),
        chips(theme, story.archetypeTraits.slice(0, 3), tones),
        theme.fg(
          "dim",
          `${stats.sessions} sessions · ${stats.activeDays} active days · peak ${formatHour(stats.peakHour)}`,
        ),
      ];
    case 2: {
      const out = [shimmerText("YOUR CODING ERAS", timeSec)];
      story.eras.slice(0, 3).forEach((era, i) => {
        const num = theme.fg(tones[i % tones.length], theme.bold(`0${i + 1}`));
        const title = theme.fg("text", theme.bold(era.name));
        const vibe = theme.fg("dim", `  ·  ${era.vibe}`);
        const blurb = theme.fg("muted", ` — ${era.blurb}`);
        out.push(`${num}  ${title}${vibe}${blurb}`);
      });
      out.push(
        theme.fg(
          "dim",
          `top workspaces: ${stats.topProjects.slice(0, 3).map((p) => p.name).join(" · ") || "n/a"}`,
        ),
      );
      return out;
    }
    case 3: {
      const out = [shimmerText("FUN FACTS ABOUT YOU", timeSec)];
      story.funFacts.slice(0, 4).forEach((fact, i) => {
        const tone = tones[i % tones.length];
        out.push(`${theme.fg(tone, "⬢ ")}${theme.fg(tone, theme.bold(fact.label.toUpperCase()))}  ${theme.fg("text", fact.fact)}`);
      });
      return out;
    }
    case 4: {
      const row = (label: string, value: string, tone: ThemeColor) =>
        `${theme.fg(tone, theme.bold(label.padEnd(15)))} ${theme.fg("text", value)}`;
      return [
        shimmerText("YOUR CODING ALTER EGO", timeSec),
        row("SOUNDTRACK", story.codingVibe, "thinkingText"),
        row("SIGNATURE MOVE", story.signatureMove, "accent"),
        row("SPIRIT TOOL", story.spiritTool, "success"),
        row("GUILTY PLEASURE", story.guiltyPleasure, "warning"),
      ];
    }
    default:
      return [
        shimmerText(story.archetypeTitle.toUpperCase(), timeSec),
        theme.fg("thinkingText", story.codingVibe),
        `${theme.fg("accent", theme.bold("SUPERPOWER"))}  ${theme.fg("text", story.superpower)}`,
        theme.fg("muted", `"${story.closingManifesto}"`),
        theme.fg("dim", `${stats.sessions} sessions · ${formatTokens(stats.totalTokens)} tokens · /wrapped for the AI story`),
      ];
  }
}

/** Pure header renderer: used by the live component and by tests. */
export function renderHeaderCard(input: HeaderRenderInput): HeaderRenderResult {
  const { theme, stats, story, slide, width, timeSec } = input;
  const W = Math.max(0, Math.floor(width));
  const safeSlide = SLIDE_COUNT > 0 ? ((slide % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT : 0;
  if (W < 28 || SLIDE_COUNT === 0) return { lines: [], tabSpans: [] };

  const edge = (s: string) => theme.fg("border", s);

  let badgeText = `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`;
  if (badgeText.length + 6 + 2 + 2 > W) badgeText = "PI WRAPPED";
  const prefixW = badgeText.length + 6; // "┏━ " + " badge " + " "
  const close = edge("━┓");
  const closeW = 2;
  if (prefixW + closeW + 2 > W) return { lines: [], tabSpans: [] };

  const tabBudget = W - prefixW - closeW - 2;
  const chosen: Array<{ index: number; label: string }> = [];
  let tabsW = 0;
  for (let i = 0; i < SLIDE_TITLES.length; i++) {
    const label = `${i + 1} ${SLIDE_TITLES[i]}`;
    const sep = chosen.length > 0 ? 2 : 0;
    if (tabsW + sep + label.length > tabBudget) break;
    chosen.push({ index: i, label });
    tabsW += sep + label.length;
  }

  const prefix = edge("┏━ ") + plate((x) => theme.fg("accent", theme.bold(x)), badgeText) + edge(" ");
  const fillW = Math.max(0, W - prefixW - closeW - tabsW);
  let top = prefix + edge("━".repeat(fillW));
  const tabSpans: HeaderTabSpan[] = [];
  let cursorX = prefixW + fillW;
  for (let i = 0; i < chosen.length; i++) {
    const { index, label } = chosen[i];
    if (i > 0) {
      top += edge("  ");
      cursorX += 2;
    }
    const active = index === safeSlide;
    top += active ? theme.fg("accent", theme.bold(label)) : theme.fg("dim", label);
    tabSpans.push({ start: cursorX, end: cursorX + label.length, index });
    cursorX += label.length;
  }
  top += close;

  const inner = W - 4;
  const bodyRow = (content: string) => {
    const clipped = truncateToWidth(content, inner, "…");
    const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
    return `${edge("│")} ${clipped}${pad} ${edge("│")}`;
  };

  const shaderKind = (SLIDE_SHADERS[safeSlide] ?? "plasma") as ShaderKind;
  const strip = renderShaderCanvas(shaderKind, inner, 1, timeSec, 1)[0] ?? " ".repeat(inner);

  const content = slideLines(theme, stats, story, safeSlide, timeSec).slice(0, HEADER_CONTENT_ROWS);
  while (content.length < HEADER_CONTENT_ROWS) content.push("");

  const hint =
    theme.fg("muted", "click tab / card") +
    theme.fg("dim", " · ") +
    theme.fg("muted", "ctrl+shift+w") +
    theme.fg("dim", " next · ") +
    theme.fg("muted", "/wrapped") +
    theme.fg("dim", " full deck");
  const counter = theme.fg("dim", `${safeSlide + 1}/${SLIDE_COUNT}`);
  const middle = W - 6;
  let bottom: string;
  const hintW = visibleWidth(hint);
  const counterW = visibleWidth(counter);
  if (hintW + counterW + 4 <= middle) {
    const fill = middle - hintW - counterW - 2;
    bottom = `${edge("┗━ ")}${hint} ${edge("━".repeat(fill))} ${counter}${edge(" ━┛")}`;
  } else {
    const shown = truncateToWidth(hint, middle, "…");
    bottom = edge("┗━ ") + shown + " ".repeat(Math.max(0, middle - visibleWidth(shown))) + edge(" ━┛");
  }

  const lines = [top, bodyRow(strip), ...content.map(bodyRow), bottom].map((l) =>
    truncateToWidth(l, W, ""),
  );
  return { lines, tabSpans };
}

export interface HeaderTui {
  requestRender(): void;
}

export interface HeaderMouseEvent {
  type: string;
  button: string;
  x: number;
  y: number;
}

export interface WrappedHeaderComponent {
  render(width: number): string[];
  invalidate(): void;
  handleMouse(event: HeaderMouseEvent): { handled: boolean; render: boolean } | undefined;
  dispose(): void;
  next(): void;
}

export function createWrappedHeader(
  tui: HeaderTui,
  theme: Theme,
  stats: WrappedStats,
  story: WrappedStory,
): WrappedHeaderComponent {
  const startedAt = Date.now();
  let lastAdvanceAt = startedAt;
  let slide = 0;
  let tabSpans: HeaderTabSpan[] = [];
  let disposed = false;

  const goTo = (index: number) => {
    if (SLIDE_COUNT <= 0) return;
    slide = ((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
    lastAdvanceAt = Date.now();
    tui.requestRender();
  };

  const timer = setInterval(() => {
    if (disposed) return;
    const now = Date.now();
    if (now - lastAdvanceAt >= HEADER_AUTO_ADVANCE_MS) {
      slide = (slide + 1) % SLIDE_COUNT;
      lastAdvanceAt = now;
    }
    tui.requestRender();
  }, FRAME_MS);

  return {
    render(width: number): string[] {
      const result = renderHeaderCard({
        theme,
        stats,
        story,
        slide,
        width,
        timeSec: (Date.now() - startedAt) / 1000,
      });
      tabSpans = result.tabSpans;
      return result.lines;
    },
    invalidate() {},
    handleMouse(event: HeaderMouseEvent) {
      if (event.type !== "click" || event.button !== "left") return undefined;
      if (event.y === 0) {
        const hit = tabSpans.find((span) => event.x >= span.start && event.x < span.end);
        if (hit) {
          goTo(hit.index);
          return { handled: true, render: true };
        }
        return undefined;
      }
      if (event.y >= 1 && event.y <= BODY_ROWS) {
        goTo(slide + 1);
        return { handled: true, render: true };
      }
      return undefined;
    },
    dispose() {
      disposed = true;
      clearInterval(timer);
    },
    next() {
      goTo(slide + 1);
    },
  };
}
