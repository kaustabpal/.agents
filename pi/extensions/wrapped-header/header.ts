/**
 * Wrapped header — a compact Phosphor stats card shown as Pi's startup header.
 *
 * One card covering the rolling 30 days: local model health (cache hit,
 * throughput, latency percentiles, tool errors), generation time + total
 * tokens, and bulleted color-coded top projects.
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
  const topModel = mh?.modelName ?? stats.topModels[0]?.name ?? "local model";
  const lines: string[] = [
    sectionTitle(theme, "Model Health", `${topModel} · ${stats.scopeLabel}`),
  ];

  const promptTokens = mh
    ? mh.inputTokens + mh.cacheReadTokens + mh.cacheWriteTokens
    : stats.inputTokens + stats.cacheReadTokens + stats.cacheWriteTokens;
  const cacheReadTokens = mh?.cacheReadTokens ?? stats.cacheReadTokens;
  const cacheHitRate = mh?.cacheHitRate ?? stats.cacheHitRate;
  const outputTokens = mh?.outputTokens ?? stats.outputTokens;
  const generationMs = mh?.generationMs ?? stats.generationMs;
  const turns = mh?.turns ?? stats.assistantTurns;
  const avgTurnMs = mh?.avgTurnMs ?? stats.avgTurnMs;
  const medianTurnMs = mh?.medianTurnMs ?? stats.medianTurnMs;
  const p95TurnMs = mh?.p95TurnMs ?? stats.p95TurnMs;
  const maxTurnMs = mh?.maxTurnMs ?? stats.maxTurnMs;
  const avgTps = generationMs > 0 ? outputTokens / (generationMs / 1000) : 0;
  const tpsValue = avgTps > 0 ? `${avgTps.toFixed(1)} tok/s` : "n/a";
  const turnsLabel = `${formatCount(turns)} ${turns === 1 ? "turn" : "turns"}`;
  const avgTurn = avgTurnMs > 0 ? `${(avgTurnMs / 1000).toFixed(1)}s avg turn` : "no turn timing";
  const hasLatency = p95TurnMs > 0;
  const p95Value = hasLatency ? `${(p95TurnMs / 1000).toFixed(1)}s` : "n/a";
  const latencySub = hasLatency
    ? `median ${(medianTurnMs / 1000).toFixed(1)}s · max ${(maxTurnMs / 1000).toFixed(1)}s`
    : "no turn timing";

  lines.push(
    ...statGrid(
      theme,
      [
        {
          label: "cache hit",
          value: `${cacheHitRate.toFixed(1)}%`,
          sub: `${formatTokens(cacheReadTokens)} cached · ${formatTokens(promptTokens)} prompt`,
          tone: "success",
        },
        {
          label: "throughput",
          value: tpsValue,
          sub: `${avgTurn} · ${turnsLabel}`,
          tone: "accent",
        },
        {
          label: "p95 turn",
          value: p95Value,
          sub: latencySub,
          tone: "thinkingText",
        },
        {
          label: "tool errors",
          value: formatCount(stats.toolErrorsTotal),
          sub: `${stats.toolSuccessRate.toFixed(1)}% success · ${stats.compactions} compactions`,
          tone: stats.toolErrorsTotal > 0 ? "warning" : "success",
        },
      ],
      width,
    ),
  );

  const metaColW = Math.max(8, Math.floor((width - 4) / 2));
  const metaCells = [
    {
      value: formatDuration(generationMs),
      label: "generation time",
      tone: "accent" as ThemeColor,
    },
    {
      value: formatTokens(mh?.totalTokens ?? stats.totalTokens),
      label: "total tokens",
      tone: "warning" as ThemeColor,
    },
  ];
  lines.push(
    metaCells
      .map((it) => padRight(`${theme.fg(it.tone, theme.bold(it.value))}${theme.fg("muted", ` ${it.label}`)}`, metaColW))
      .join("    "),
  );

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
