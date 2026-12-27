/**
 * Wrapped header — a compact Phosphor stats card shown as Pi's startup header.
 *
 * Covers the rolling 30 days: active-model health (cache hit, throughput,
 * latency percentiles, model-scoped tool errors & compactions; rates and
 * latencies are recency-weighted with a 7-day half-life), generation
 * volume, and calm tier-badged top projects.
 */
import { VERSION, type Theme, type ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { lattice, plate } from "../orbit.js";
import type { WrappedStats } from "./types.js";

export const HEADER_CONTENT_ROWS = 8;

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
    return `${h}h ${m}m (${days}d ${remH}h)`;
  }
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function formatLatency(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 3600) {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(totalSec / 3600);
  const m = Math.round((totalSec % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function padRight(text: string, width: number): string {
  const clipped = truncateToWidth(text, width, "…");
  const pad = Math.max(0, width - visibleWidth(clipped));
  return clipped + " ".repeat(pad);
}

function sectionTitle(theme: Theme, title: string, subtitle?: string, rightMeta?: string, width = 0): string {
  const left = theme.fg("accent", theme.bold(title)) + (subtitle ? `  ${theme.fg("dim", subtitle)}` : "");
  if (!rightMeta || width <= 0) return left;
  const gap = width - visibleWidth(left) - visibleWidth(rightMeta);
  if (gap < 2) return left;
  return `${left}${" ".repeat(gap)}${rightMeta}`;
}

interface StatItem {
  label: string;
  value: string;
  sub: string;
  tone: ThemeColor;
}

function renderStatRow(theme: Theme, items: readonly StatItem[], colW: number, gutter: number): [string, string] {
  const sep = " ".repeat(gutter);
  const valLine = items
    .map((it) => {
      const value = theme.fg(it.tone, theme.bold(it.value));
      const label = theme.fg("muted", ` ${it.label}`);
      return padRight(`${value}${label}`, colW);
    })
    .join(sep);
  const subLine = items.map((it) => padRight(theme.fg("dim", it.sub), colW)).join(sep);
  return [valLine, subLine];
}

function cacheHitTone(rate: number, promptTokens: number): ThemeColor {
  if (promptTokens <= 0) return "dim";
  if (rate >= 75) return "toolDiffAdded";
  if (rate >= 40) return "warning";
  return "error";
}

function throughputTone(tps: number): ThemeColor {
  if (tps <= 0) return "dim";
  if (tps >= 25) return "toolDiffAdded";
  if (tps >= 10) return "warning";
  return "error";
}

function latencyTone(p95Ms: number): ThemeColor {
  if (p95Ms <= 0) return "dim";
  if (p95Ms <= 30_000) return "toolDiffAdded";
  if (p95Ms <= 90_000) return "warning";
  return "error";
}

function toolHealthTone(successRate: number, toolErrors: number, toolCalls: number): ThemeColor {
  if (toolCalls <= 0 && toolErrors <= 0) return "dim";
  if (toolErrors === 0 || successRate >= 97) return "toolDiffAdded";
  if (successRate >= 90) return "warning";
  return "error";
}

function projectsLine(stats: WrappedStats, theme: Theme, width: number): string {
  const maxProject = Math.max(...stats.topProjects.map((p) => p.tokens || p.sessions), 1);
  const label = "Top Projects  ";
  let line = theme.fg("muted", label);
  let used = visibleWidth(label);
  let count = 0;

  for (const p of stats.topProjects) {
    if (count >= 5) break;
    const value = p.tokens || p.sessions;
    const ratio = value / maxProject;
    let glyphTone: ThemeColor = "muted";
    let nameTone: ThemeColor = "dim";
    if (ratio >= 0.65) {
      glyphTone = "accent";
      nameTone = p.name === "~" ? "muted" : "text";
    } else if (ratio >= 0.3) {
      glyphTone = "warning";
      nameTone = p.name === "~" ? "dim" : "muted";
    } else if (ratio >= 0.1) {
      glyphTone = "thinkingText";
      nameTone = p.name === "~" ? "dim" : "muted";
    }

    const gap = count > 0 ? 2 : 0;
    const nameW = visibleWidth(p.name);
    if (count > 0 && used + gap + 2 + nameW > width) break;
    line += `${" ".repeat(gap)}${theme.fg(glyphTone, "◆")} ${theme.fg(nameTone, p.name)}`;
    used += gap + 2 + nameW;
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
  const mapName = (name: string) => byId.get(name) ?? name;
  const hasTop = stats.topModels.some((m) => byId.has(m.name));
  const hasHealth = stats.modelHealth ? byId.has(stats.modelHealth.modelName) : false;
  if (!hasTop && !hasHealth) return stats;
  return {
    ...stats,
    topModels: hasTop ? stats.topModels.map((m) => ({ ...m, name: mapName(m.name) })) : stats.topModels,
    modelHealth: stats.modelHealth ? { ...stats.modelHealth, modelName: mapName(stats.modelHealth.modelName) } : null,
  };
}

function modelHealthCard(stats: WrappedStats, theme: Theme, width: number): string[] {
  const mh = stats.modelHealth;
  const topModel = mh?.modelName ?? "All Models";
  const threeCol = width >= 104;
  const gutter = 4;
  const colW = threeCol
    ? Math.min(38, Math.floor((width - gutter * 2) / 3))
    : Math.min(44, Math.max(8, Math.floor((width - gutter) / 2)));
  const compact = colW < 30;

  const inputTokens = mh?.inputTokens ?? stats.inputTokens;
  const outputTokens = mh?.outputTokens ?? stats.outputTokens;
  const cacheReadTokens = mh?.cacheReadTokens ?? stats.cacheReadTokens;
  const cacheWriteTokens = mh?.cacheWriteTokens ?? stats.cacheWriteTokens;
  const promptTokens = inputTokens + cacheReadTokens + cacheWriteTokens;
  const totalTokens = mh?.totalTokens ?? stats.totalTokens;
  const cacheHitRate = mh?.cacheHitRate ?? stats.cacheHitRate;
  const generationMs = mh?.generationMs ?? stats.generationMs;
  const sessionsCount = mh?.sessions ?? stats.sessions;
  const turns = mh?.turns ?? stats.assistantTurns;
  const avgTurnMs = mh?.avgTurnMs ?? stats.avgTurnMs;
  const medianTurnMs = mh?.medianTurnMs ?? stats.medianTurnMs;
  const p95TurnMs = mh?.p95TurnMs ?? stats.p95TurnMs;
  const maxTurnMs = mh?.maxTurnMs ?? stats.maxTurnMs;
  const toolCallsTotal = mh?.toolCallsTotal ?? stats.toolCallsTotal;
  const toolErrorsTotal = mh?.toolErrorsTotal ?? stats.toolErrorsTotal;
  const toolSuccessRate = mh?.toolSuccessRate ?? stats.toolSuccessRate;
  const compactions = mh?.compactions ?? stats.compactions;

  const avgTps = mh ? mh.avgTps : generationMs > 0 ? outputTokens / (generationMs / 1000) : 0;
  const tpsValue = avgTps > 0 ? `${avgTps.toFixed(1)} tok/s` : "n/a";
  const hasLatency = p95TurnMs > 0;
  const p95Value = hasLatency ? formatLatency(p95TurnMs) : "n/a";

  const turnsLabel = `${formatCount(turns)} ${turns === 1 ? "turn" : "turns"}`;
  const sessionsLabel = `${formatCount(sessionsCount)} ${sessionsCount === 1 ? "session" : "sessions"}`;
  const compactionsLabel = `${formatCount(compactions)} ${compactions === 1 ? "compaction" : "compactions"}`;
  const errorLabel = toolErrorsTotal === 1 ? "tool error" : "tool errors";

  const cacheSub = compact
    ? `${formatTokens(cacheReadTokens)} / ${formatTokens(promptTokens)}`
    : `${formatTokens(cacheReadTokens)} cached · ${formatTokens(promptTokens)} prompt`;
  const throughputSub = compact
    ? `${avgTurnMs > 0 ? formatLatency(avgTurnMs) : "n/a"} · ${formatCount(turns)}t`
    : `${avgTurnMs > 0 ? `${formatLatency(avgTurnMs)} avg` : "no timing"} · ${turnsLabel}`;
  const latencySub = hasLatency
    ? compact
      ? `m ${formatLatency(medianTurnMs)} · max ${formatLatency(maxTurnMs)}`
      : `med ${formatLatency(medianTurnMs)} · max ${formatLatency(maxTurnMs)}`
    : "no turn timing";
  const toolSub = compact
    ? `${toolSuccessRate.toFixed(1)}% · ${formatCount(compactions)} comp`
    : `${toolSuccessRate.toFixed(1)}% success · ${compactionsLabel}`;

  const cacheItem: StatItem = {
    label: "cache hit",
    value: `${cacheHitRate.toFixed(1)}%`,
    sub: cacheSub,
    tone: cacheHitTone(cacheHitRate, promptTokens),
  };
  const throughputItem: StatItem = {
    label: "throughput",
    value: tpsValue,
    sub: throughputSub,
    tone: throughputTone(avgTps),
  };
  const latencyItem: StatItem = {
    label: "p95 latency",
    value: p95Value,
    sub: latencySub,
    tone: latencyTone(p95TurnMs),
  };
  const toolItem: StatItem = {
    label: errorLabel,
    value: formatCount(toolErrorsTotal),
    sub: toolSub,
    tone: toolHealthTone(toolSuccessRate, toolErrorsTotal, toolCallsTotal),
  };

  let headerMeta: string | undefined;
  if (!threeCol) {
    const fullMeta = `${theme.fg("muted", formatDuration(generationMs))}${theme.fg("dim", " gen · ")}${theme.fg("muted", formatTokens(totalTokens))}${theme.fg("dim", " tok")}`;
    const shortMeta = `${theme.fg("muted", formatTokens(totalTokens))}${theme.fg("dim", " tok")}`;
    const leftW = visibleWidth(`Model Health  ${topModel} · ${stats.scopeLabel}`);
    if (leftW + 2 + visibleWidth(fullMeta) <= width) headerMeta = fullMeta;
    else if (leftW + 2 + visibleWidth(shortMeta) <= width) headerMeta = shortMeta;
  }

  const lines: string[] = [
    sectionTitle(theme, "Model Health", `${topModel} · ${stats.scopeLabel}`, headerMeta, width),
  ];

  if (threeCol) {
    const genItem: StatItem = {
      label: "generation",
      value: formatDuration(generationMs),
      sub: `${sessionsLabel} · ${formatCount(toolCallsTotal)} tools`,
      tone: "text",
    };
    const tokItem: StatItem = {
      label: "total tokens",
      value: formatTokens(totalTokens),
      sub: `${formatTokens(inputTokens)} in · ${formatTokens(outputTokens)} out`,
      tone: "text",
    };
    lines.push(...renderStatRow(theme, [cacheItem, throughputItem, genItem], colW, gutter));
    lines.push("");
    lines.push(...renderStatRow(theme, [latencyItem, toolItem, tokItem], colW, gutter));
  } else {
    lines.push(...renderStatRow(theme, [cacheItem, throughputItem], colW, gutter));
    lines.push("");
    lines.push(...renderStatRow(theme, [latencyItem, toolItem], colW, gutter));
  }

  lines.push(theme.fg("borderMuted", "─".repeat(Math.max(1, width))));
  lines.push(projectsLine(stats, theme, width));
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
  const prefixW = visibleWidth(prefix);
  const fillW = Math.max(0, W - prefixW - 2);
  const top = `${prefix}${edge("━".repeat(fillW))}${edge("━┓")}`;

  const inner = W - 4;
  const bodyRow = (content: string) => {
    const clipped = truncateToWidth(content, inner, "…");
    const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
    return `${edge("┃")} ${clipped}${pad} ${edge("┃")}`;
  };

  const content = cardContent(stats, theme, inner).slice(0, HEADER_CONTENT_ROWS);
  while (content.length < HEADER_CONTENT_ROWS) content.push("");

  const bottom = `${edge("┗")}${edge("━".repeat(Math.max(0, W - 2)))}${edge("┛")}`;

  return [top, ...content.map(bodyRow), bottom];
}

export interface WrappedHeaderComponent {
  render(width: number): string[];
  update(nextStats: WrappedStats): void;
  invalidate(): void;
  dispose(): void;
}

export function createWrappedHeader(theme: Theme, initialStats: WrappedStats): WrappedHeaderComponent {
  let stats = initialStats;
  let cachedWidth = -1;
  let cachedLines: string[] | null = null;

  return {
    render(width: number): string[] {
      const normalizedWidth = Math.max(0, Math.floor(width));
      if (cachedLines !== null && cachedWidth === normalizedWidth) {
        return cachedLines;
      }
      cachedWidth = normalizedWidth;
      cachedLines = renderHeaderCard({ theme, stats, width: normalizedWidth });
      return cachedLines;
    },
    update(nextStats: WrappedStats): void {
      stats = nextStats;
      cachedWidth = -1;
      cachedLines = null;
    },
    invalidate(): void {
      cachedWidth = -1;
      cachedLines = null;
    },
    dispose(): void {
      cachedWidth = -1;
      cachedLines = null;
    },
  };
}
