/**
 * Wrapped header — a compact Phosphor stats card shown as Pi's startup header.
 *
 * One card: 24h histogram, weekday sparkline, streak/busiest day, bulleted
 * top-project names color-coded by usage, and the token/active-coding stats.
 * Framed with the plate() badge + orbital lattice motif.
 */
import { VERSION, type Theme, type ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { lattice, plate } from "../orbit.js";
import type { WrappedStats } from "./types.js";

export const HEADER_CONTENT_ROWS = 11;

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const BLOCKS = [" ", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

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

export function formatHour(h: number): string {
  const mod = ((h % 24) + 24) % 24;
  if (mod === 0) return "12 AM";
  if (mod < 12) return `${mod} AM`;
  if (mod === 12) return "12 PM";
  return `${mod - 12} PM`;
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
  const cols = 2;
  const colW = Math.max(8, Math.floor((width - 4) / 2));
  const lines: string[] = [];

  for (let i = 0; i < items.length; i += cols) {
    const rowItems = items.slice(i, i + cols);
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
    if (i + cols < items.length) lines.push("");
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

function rhythmLines(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [
    sectionTitle(theme, "Coding Rhythm", `Local time · peak ${formatHour(stats.peakHour)}`),
  ];

  // Full-width 24h histogram (3 rows).
  const maxH = Math.max(...stats.hourlyActivity, 1);
  const chartHeight = 3;
  const chartPrefix = width >= 27 ? "  " : "";
  const avail = Math.max(24, width - chartPrefix.length);
  const baseCell = Math.max(1, Math.floor(avail / 24));
  const extraCells = Math.max(0, avail - baseCell * 24);
  for (let row = chartHeight - 1; row >= 0; row--) {
    let line = chartPrefix;
    for (let h = 0; h < 24; h++) {
      const v = stats.hourlyActivity[h] ?? 0;
      const scaled = (v / maxH) * chartHeight;
      const cellFill = scaled - row;
      let glyph = " ";
      if (cellFill >= 1) glyph = "█";
      else if (cellFill > 0) glyph = BLOCKS[Math.min(7, Math.max(1, Math.round(cellFill * 7)))];

      const isPeak = h === stats.peakHour;
      const isNight = h >= 22 || h <= 4;
      let color: ThemeColor = "warning";
      if (isPeak) color = "accent";
      else if (isNight) color = "thinkingText";
      const cellW = baseCell + (h < extraCells ? 1 : 0);
      const ch = glyph.repeat(cellW);
      line += glyph === " " ? ch : theme.fg(color, ch);
    }
    lines.push(line);
  }

  // Full-width Mon..Sun sparkline.
  const maxW = Math.max(...stats.weekdayActivity, 1);
  const weekOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const weekItems = weekOrder.map((d) => {
    const v = stats.weekdayActivity[d] ?? 0;
    const lvl = v === 0 ? 0 : Math.min(7, Math.max(1, Math.round((v / maxW) * 7)));
    let barChar = theme.fg("borderMuted", "·");
    if (lvl > 0) {
      barChar = theme.fg(v === maxW ? "accent" : "warning", BLOCKS[lvl]);
    }
    return `${theme.fg("dim", DAYS[d])} ${barChar}`;
  });
  const weekPrefix = "Weekdays   ";
  const weekTotalW = weekItems.reduce((sum, item) => sum + visibleWidth(item), 0);
  const gaps = weekItems.length - 1;
  const gapBase = Math.max(1, Math.floor((width - weekPrefix.length - weekTotalW) / gaps));
  const gapExtra = Math.max(0, width - weekPrefix.length - weekTotalW - gapBase * gaps);
  let weekStr = weekItems[0];
  for (let i = 1; i < weekItems.length; i++) {
    const gap = gapBase + (i <= gapExtra ? 1 : 0);
    weekStr += `${" ".repeat(gap)}${weekItems[i]}`;
  }
  lines.push(`${theme.fg("muted", weekPrefix)}${weekStr}`);

  const streakRange = stats.longestStreakRange ? `${stats.longestStreakRange[0]} → ${stats.longestStreakRange[1]}` : "";
  const streakPart =
    `${theme.fg("muted", "Longest streak  ")}${theme.fg("accent", theme.bold(`${stats.longestStreak} ${stats.longestStreak === 1 ? "day" : "days"}`))}` +
    (streakRange ? `${theme.fg("dim", `  (${streakRange})`)}` : "");
  const busiestPart = stats.peakDay
    ? `${theme.fg("muted", "Busiest day  ")}${theme.fg("text", theme.bold(stats.peakDay.date))}${theme.fg("dim", `  ·  ${stats.peakDay.sessions} sessions · ${formatTokens(stats.peakDay.tokens)} tokens`)}`
    : `${theme.fg("muted", "Busiest day  ")}${theme.fg("dim", "n/a")}`;
  lines.push(`${streakPart}  ${theme.fg("dim", "·")}  ${busiestPart}`);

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
  return rhythmLines(stats, theme, width);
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

  const hint = `${theme.fg("muted", "/wrapped")}${theme.fg("dim", " for the full animated deck")}`;
  const middle = W - 6;
  const shownHint = truncateToWidth(hint, middle, "…");
  const hintFill = Math.max(0, middle - visibleWidth(shownHint) - 1);
  const bottom = `${edge("┗━ ")}${shownHint} ${edge("━".repeat(hintFill))}${edge(" ━┛")}`;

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
