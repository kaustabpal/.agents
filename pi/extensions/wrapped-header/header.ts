/**
 * Wrapped header — a compact Phosphor stats card shown as Pi's startup header.
 *
 * One card covering the rolling 30 days: local model health (cache hit,
 * throughput, input/output tokens, thinking/tool reliability), bulleted
 * color-coded top projects, and the token / active-coding stats below.
 */
import { VERSION, type Theme, type ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { lattice, plate } from "../orbit.js";
import type { WrappedStats } from "./types.js";

export const HEADER_CONTENT_ROWS = 11;

export function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

export function formatCount(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatDuration(ms: number): string {
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= 24) {
    const days = Math.floor(h / 24);
    const remH = h % 24;
    return `${h}h (${days}d ${remH}h)`;
  }
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function padRight(text: string, width: number): string {
  const clipped = truncateToWidth(text, width, "…");
  const pad = Math.max(0, width - visibleWidth(clipped));
  return clipped + " ".repeat(pad);
}

function sectionTitle(theme: Theme, title: string, subtitle?: string): string {
  return theme.fg("accent", theme.bold(title)) + (subtitle ? `  ${theme.fg("dim", subtitle)}` : "");
}

interface StatItem {
  label: string;
  value: string;
  sub?: string;
  tone?: ThemeColor;
}

function statGrid(theme: Theme, items: StatItem[], width: number): string[] {
  const colW = Math.max(8, Math.floor((width - 4) / 2));
  const lines: string[] = [];

  for (let i = 0; i < items.length; i += 2) {
    const rowItems = items.slice(i, i + 2);
    const valLine = rowItems
      .map((it) => {
        const value = theme.fg(it.tone ?? "text", theme.bold(it.value));
        const label = theme.fg("muted", ` ${it.label}`);
        return padRight(`${value}${label}`, colW);
      })
      .join("    ");
    const subLine = rowItems
      .map((it) => padRight(theme.fg("dim", it.sub ?? ""), colW))
      .join("    ");
    lines.push(valLine, subLine);
  }
  return lines;
}

function projectsLine(stats: WrappedStats, theme: Theme, width: number): string {
  const maxProject = Math.max(...stats.topProjects.map((p) => p.tokens || p.sessions), 1);
  const label = "Top Projects  ";
  let line = theme.fg("muted", label);
  let used = label.length;
  let count = 0;

  for (const p of stats.topProjects) {
    const value = p.tokens || p.sessions;
    const ratio = value / maxProject;
    let tone: ThemeColor = "muted";
    if (ratio >= 0.65) tone = "accent";
    else if (ratio >= 0.3) tone = "warning";
    else if (ratio >= 0.1) tone = "thinkingText";
    const gap = count > 0 ? 2 : 0;
    if (count > 0 && used + gap + 2 + p.name.length > width) break;
    line += `${" ".repeat(gap)}${theme.fg(tone, "◆")} ${theme.fg(tone, p.name)}`;
    used += gap + 2 + p.name.length;
    count++;
  }
  if (count === 0) line += theme.fg("dim", "none");
  return line;
}

export interface ModelInfoLike {
  id?: string;
  name?: string;
  provider?: string;
}

/** Replace raw model ids with the display names configured in Pi's model registry. */
export function withModelDisplayNames(stats: WrappedStats, models: readonly ModelInfoLike[]): WrappedStats {
  const byId = new Map<string, string>();
  for (const model of models) {
    if (!model?.id || !model.name) continue;
    byId.set(model.id, model.name);
    if (model.provider) byId.set(`${model.provider}/${model.id}`, model.name);
  }
  if (!stats.topModels.some((m) => byId.has(m.name))) return stats;
  return {
    ...stats,
    topModels: stats.topModels.map((m) => ({ ...m, name: byId.get(m.name) ?? m.name })),
  };
}

function modelHealthCard(stats: WrappedStats, theme: Theme, width: number): string[] {
  const topModel = stats.topModels[0]?.name ?? "local model";
  const lines: string[] = [
    sectionTitle(theme, "Model Health", `${topModel} · ${stats.scopeLabel}`),
  ];

  const promptTokens = stats.inputTokens + stats.cacheReadTokens + stats.cacheWriteTokens;
  const avgTps = stats.generationMs > 0 ? stats.outputTokens / (stats.generationMs / 1000) : 0;
  const tpsValue = avgTps > 0 ? `${avgTps.toFixed(1)} tok/s` : "n/a";
  const turnsLabel = `${formatCount(stats.assistantTurns)} ${stats.assistantTurns === 1 ? "turn" : "turns"}`;
  const avgTurn = stats.avgTurnMs > 0 ? `${(stats.avgTurnMs / 1000).toFixed(1)}s avg turn` : "no turn timing";
  const outPerTurn = stats.assistantTurns > 0 ? Math.round(stats.outputTokens / stats.assistantTurns) : 0;

  lines.push(
    ...statGrid(
      theme,
      [
        {
          label: "cache hit",
          value: `${stats.cacheHitRate.toFixed(1)}%`,
          sub: `${formatTokens(stats.cacheReadTokens)} cached · ${formatTokens(promptTokens)} prompt`,
          tone: "success",
        },
        {
          label: "throughput",
          value: tpsValue,
          sub: `${avgTurn} · ${turnsLabel}`,
          tone: "accent",
        },
        {
          label: "input tokens",
          value: formatTokens(promptTokens),
          sub: `${formatTokens(stats.inputTokens)} uncached · ${formatTokens(stats.cacheReadTokens)} cached`,
          tone: "warning",
        },
        {
          label: "output tokens",
          value: formatTokens(stats.outputTokens),
          sub: `${formatCount(outPerTurn)} per turn · ${formatTokens(stats.reasoningTokens)} reasoning`,
          tone: "text",
        },
      ],
      width,
    ),
  );

  const thinkSummary = stats.thinkingLevels
    .slice(0, 3)
    .map((t) => `${t.level} ${formatCount(t.count)}`)
    .join(" · ");
  lines.push(
    `${theme.fg("muted", "Thinking  ")}${theme.fg("thinkingText", formatCount(stats.thinkingBlocks))}` +
      (thinkSummary ? `${theme.fg("dim", ` (${thinkSummary})`)}` : "") +
      `  ${theme.fg("dim", "·")}  ${theme.fg("muted", "Tools  ")}${theme.fg("text", `${stats.toolSuccessRate.toFixed(1)}%`)}` +
      `${theme.fg("dim", ` (${formatCount(stats.toolErrorsTotal)} errors) · ${stats.compactions} compactions`)}`,
  );

  lines.push(theme.fg("borderMuted", "─".repeat(Math.max(1, width))));
  lines.push(projectsLine(stats, theme, width));
  lines.push(theme.fg("borderMuted", "─".repeat(Math.max(1, width))));
  lines.push(
    ...statGrid(
      theme,
      [
        {
          label: "total tokens",
          value: formatTokens(stats.totalTokens),
          sub: `${formatTokens(stats.outputTokens)} output · ${stats.cacheHitRate.toFixed(1)}% cached`,
          tone: "warning",
        },
        {
          label: "active coding",
          value: formatDuration(stats.activeMs),
          tone: "accent",
        },
      ],
      width,
    ),
  );
  return lines;
}

function cardContent(stats: WrappedStats, theme: Theme, width: number): string[] {
  if (stats.sessions === 0) {
    return [
      sectionTitle(theme, `Pi Wrapped · ${stats.scopeLabel}`),
      "",
      theme.fg("muted", `No Pi sessions found for ${stats.scopeLabel}.`),
      stats.availableYears.length > 0
        ? theme.fg("dim", `Available years: ${stats.availableYears.join(", ")}  (try /wrapped ${stats.availableYears[0]} or /wrapped all)`)
        : theme.fg("dim", "Start coding with Pi and come back later."),
    ];
  }
  return modelHealthCard(stats, theme, width);
}

export interface HeaderRenderInput {
  theme: Theme;
  stats: WrappedStats;
  width: number;
}

export function renderHeaderCard(input: HeaderRenderInput): string[] {
  const { theme, stats, width } = input;
  const W = Math.max(0, Math.floor(width));
  if (W < 28) return [];

  const edge = (s: string) => theme.fg("border", s);
  const fullBadge = `PI v${VERSION}`;
  let badgeText = fullBadge;
  if (badgeText.length + 6 + 2 > W) badgeText = "PI";
  const withLattice = W >= badgeText.length + 6 + 13 + 2;
  const badge = plate((x) => theme.fg("accent", x), badgeText);
  const prefix = `${edge("┏━ ")}${badge} ${withLattice ? `${lattice(theme)} ` : ""}`;
  const prefixW = badgeText.length + 6 + (withLattice ? 13 : 0);
  const fillW = Math.max(0, W - prefixW - 2);
  const top = `${prefix}${edge("━".repeat(fillW))}${edge("━┓")}`;

  const inner = W - 4;
  const bodyRow = (content: string) => {
    const clipped = truncateToWidth(content, inner, "…");
    const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
    return `${edge("│")} ${clipped}${pad} ${edge("│")}`;
  };

  const content = cardContent(stats, theme, inner).slice(0, HEADER_CONTENT_ROWS);
  while (content.length < HEADER_CONTENT_ROWS) content.push("");

  const bottom = `${edge("┗")}${edge("━".repeat(Math.max(0, W - 2)))}${edge("┛")}`;

  return [top, ...content.map(bodyRow), bottom].map((l) => truncateToWidth(l, W, ""));
}

export interface WrappedHeaderComponent {
  render(width: number): string[];
  invalidate(): void;
  dispose(): void;
}

export function createWrappedHeader(theme: Theme, stats: WrappedStats): WrappedHeaderComponent {
  return {
    render(width: number): string[] {
      return renderHeaderCard({ theme, stats, width });
    },
    invalidate() {},
    dispose() {},
  };
}
