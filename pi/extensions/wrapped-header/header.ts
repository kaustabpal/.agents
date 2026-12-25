/**
 * Wrapped header — a compact Phosphor stats card shown as Pi's startup header.
 *
 * Six read-only data tabs (Overview, Models, Projects, Toolbox, Rhythm,
 * Calendar) drawn in the original /wrapped stats-card style: plate() badge
 * with the orbital-lattice motif, 2x2 stat grid, ranked horizontal blocks,
 * 24h histogram and a contribution heatmap.
 *
 * Tabs are clickable in fullscreen mode, clicking the card body advances,
 * Ctrl+Shift+W flips the card, and a slow timer rotates tabs automatically.
 */
import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { lattice, plate } from "../orbit.js";
import type { WrappedStats } from "./types.js";

export const HEADER_CONTENT_ROWS = 9;
export const HEADER_AUTO_ADVANCE_MS = 7000;

export const SLIDE_TITLES = ["Overview", "Models", "Projects", "Toolbox", "Rhythm", "Calendar"] as const;
export const SLIDE_COUNT = SLIDE_TITLES.length;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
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

export function formatCost(cost: number): string {
  if (cost <= 0) return "";
  if (cost >= 100) return `$${cost.toFixed(0)}`;
  if (cost >= 1) return `$${cost.toFixed(2)}`;
  return `$${cost.toFixed(3)}`;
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

function padLeft(text: string, width: number): string {
  const clipped = truncateToWidth(text, width, "…");
  const pad = Math.max(0, width - visibleWidth(clipped));
  return " ".repeat(pad) + clipped;
}

function bar(value: number, max: number, width: number, theme: Theme, color: ThemeColor = "accent"): string {
  if (width <= 0) return "";
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const filled = value > 0 ? Math.max(1, Math.round(ratio * width)) : 0;
  const empty = Math.max(0, width - filled);
  return theme.fg(color, "█".repeat(filled)) + theme.fg("borderMuted", "░".repeat(empty));
}

function twoCol(left: string, right: string, width: number): string {
  const rightW = visibleWidth(right);
  const leftBudget = Math.max(0, width - rightW - 2);
  const clippedLeft = truncateToWidth(left, leftBudget, "…");
  const gap = Math.max(1, width - visibleWidth(clippedLeft) - rightW);
  return `${clippedLeft}${" ".repeat(gap)}${right}`;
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

function renderRankedBars(
  theme: Theme,
  rows: Array<{ label: string; value: number; right: string; color?: ThemeColor }>,
  width: number,
  maxRows: number,
): string[] {
  const shown = rows.slice(0, maxRows);
  if (shown.length === 0) return [theme.fg("dim", "No data recorded in this period.")];

  const maxVal = Math.max(...shown.map((r) => r.value), 1);
  let labelW = Math.min(26, Math.max(10, Math.floor(width * 0.28)));
  let rightW = Math.min(24, Math.max(10, ...shown.map((r) => visibleWidth(r.right))));
  let barW = width - 3 - labelW - rightW - 4;
  if (barW < 6) {
    const excess = labelW + rightW - (width - 13);
    if (excess > 0) {
      const cutRight = Math.min(excess, Math.floor(rightW / 3));
      rightW = Math.max(8, rightW - cutRight);
      labelW = Math.max(6, labelW - (excess - cutRight));
    }
    barW = Math.max(4, width - 3 - labelW - rightW - 4);
  }

  return shown.map((r, idx) => {
    const rank = theme.fg("dim", `${String(idx + 1).padStart(2)} `);
    const name = padRight(theme.fg(idx === 0 ? "text" : "muted", r.label), labelW);
    const gauge = bar(r.value, maxVal, barW, theme, r.color ?? (idx === 0 ? "accent" : "warning"));
    const meta = padLeft(theme.fg("dim", r.right), rightW);
    return `${rank}${name}  ${gauge}  ${meta}`;
  });
}

// ─── 1 · Overview ─────────────────────────────────────────────────────────

function slideOverview(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [];
  const span = stats.firstDate && stats.lastDate ? `${stats.firstDate} → ${stats.lastDate}` : "No sessions";
  lines.push(twoCol(sectionTitle(theme, "Overview", stats.scopeLabel), theme.fg("dim", span), width));
  lines.push(
    ...statGrid(
      theme,
      [
        {
          label: "sessions",
          value: formatCount(stats.sessions),
          sub: `${stats.activeDays} active days · ${formatCount(stats.userMessages)} prompts`,
          tone: "accent",
        },
        {
          label: "total tokens",
          value: formatTokens(stats.totalTokens),
          sub: `${formatTokens(stats.outputTokens)} output · ${stats.cacheHitRate.toFixed(1)}% cached`,
          tone: "warning",
        },
        {
          label: "tool calls",
          value: formatCount(stats.toolCallsTotal),
          sub: `${stats.topTools.length} tools · ${stats.toolSuccessRate.toFixed(1)}% success`,
          tone: "text",
        },
        {
          label: "active coding",
          value: formatDuration(stats.activeMs),
          sub: `${formatCount(stats.assistantTurns)} turns${stats.totalCost > 0 ? ` · ${formatCost(stats.totalCost)}` : ""}`,
          tone: "text",
        },
      ],
      width,
    ),
  );
  lines.push(theme.fg("borderMuted", "─".repeat(Math.max(1, width))));
  const arch = stats.archetype;
  lines.push(
    truncateToWidth(
      `${theme.fg("accent", theme.bold(arch.title))}  ${theme.fg("muted", `— ${arch.tagline}`)}`,
      width,
      "…",
    ),
  );
  return lines;
}

// ─── 2 · Models ───────────────────────────────────────────────────────────

function slideModels(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [sectionTitle(theme, "Top Models", `${stats.topModels.length} distinct models used`)];
  const totalTok = stats.totalTokens || 1;
  lines.push(
    ...renderRankedBars(
      theme,
      stats.topModels.map((m, i) => {
        const pct = ((m.tokens / totalTok) * 100).toFixed(0);
        let color: ThemeColor = "thinkingText";
        if (i === 0) color = "accent";
        else if (i === 1) color = "warning";
        return {
          label: m.name,
          value: m.tokens || m.count,
          right: `${formatTokens(m.tokens)} (${pct}%) · ${formatCount(m.count)}t`,
          color,
        };
      }),
      width,
      5,
    ),
  );
  lines.push(theme.fg("borderMuted", "─".repeat(Math.max(1, width))));

  const cacheW = Math.max(8, Math.min(28, width - 34));
  lines.push(
    `${theme.fg("muted", "Prompt cache hit   ")}${bar(stats.cacheHitRate, 100, cacheW, theme, "success")}  ${theme.fg("text", theme.bold(`${stats.cacheHitRate.toFixed(1)}%`))}`,
  );

  const avgTurn = stats.avgTurnMs > 0 ? `${(stats.avgTurnMs / 1000).toFixed(1)}s avg turn` : "";
  const pace = [avgTurn, stats.compactions > 0 ? `${stats.compactions} compactions` : ""].filter(Boolean).join("  ·  ");
  const thinkSummary = stats.thinkingLevels
    .slice(0, 4)
    .map((t) => `${t.level} ${formatCount(t.count)}`)
    .join(" · ");
  lines.push(
    `${theme.fg("muted", "Thinking blocks    ")}${theme.fg("thinkingText", formatCount(stats.thinkingBlocks))}` +
      (pace ? `${theme.fg("dim", `  ·  ${pace}`)}` : "") +
      (thinkSummary ? `${theme.fg("dim", `  (${thinkSummary})`)}` : ""),
  );
  return lines;
}

// ─── 3 · Projects ─────────────────────────────────────────────────────────

function slideProjects(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [sectionTitle(theme, "Top Projects", `${stats.topProjects.length} workspaces`)];
  lines.push(
    ...renderRankedBars(
      theme,
      stats.topProjects.map((p, i) => ({
        label: p.name,
        value: p.tokens || p.sessions,
        right: `${p.sessions}s · ${formatTokens(p.tokens)}`,
        color: i === 0 ? "accent" : "warning",
      })),
      width,
      5,
    ),
  );
  lines.push(theme.fg("borderMuted", "─".repeat(Math.max(1, width))));

  if (stats.marathonSession) {
    const m = stats.marathonSession;
    lines.push(theme.fg("dim", "MARATHON SESSION"));
    const details = [
      m.date,
      `${formatCount(m.turns)} turns`,
      `${formatTokens(m.tokens)} tokens`,
      formatDuration(m.activeMs),
      m.compactions > 0 ? `${m.compactions} compactions` : "",
    ].filter(Boolean);
    lines.push(
      `${theme.fg("text", theme.bold(m.title))}  ${theme.fg("accent", m.project)}  ${theme.fg("dim", `·  ${details.join("  ·  ")}`)}`,
    );
  } else {
    lines.push(theme.fg("dim", "No marathon session recorded in this period."));
  }
  return lines;
}

// ─── 4 · Toolbox ──────────────────────────────────────────────────────────

function slideToolbox(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [sectionTitle(theme, "Your Toolbox", `${formatCount(stats.toolCallsTotal)} calls across ${stats.topTools.length} tools`)];
  const totalCalls = stats.toolCallsTotal || 1;
  lines.push(
    ...renderRankedBars(
      theme,
      stats.topTools.map((t, i) => {
        const pct = ((t.calls / totalCalls) * 100).toFixed(0);
        let color: ThemeColor = "muted";
        if (i === 0) color = "accent";
        else if (i < 3) color = "warning";
        return {
          label: t.name,
          value: t.calls,
          right: `${formatCount(t.calls)} (${pct}%)`,
          color,
        };
      }),
      width,
      5,
    ),
  );
  lines.push(theme.fg("borderMuted", "─".repeat(Math.max(1, width))));

  const rateW = Math.max(8, Math.min(28, width - 38));
  lines.push(
    `${theme.fg("muted", "Tool reliability   ")}${bar(stats.toolSuccessRate, 100, rateW, theme, "success")}  ${theme.fg("text", theme.bold(`${stats.toolSuccessRate.toFixed(1)}%`))}${theme.fg("dim", `  (${formatCount(stats.toolErrorsTotal)} errors)`)}`,
  );
  const toolsPerTurn = stats.assistantTurns > 0 ? (stats.toolCallsTotal / stats.assistantTurns).toFixed(2) : "0";
  lines.push(
    `${theme.fg("muted", "Automation ratio   ")}${theme.fg("text", `${toolsPerTurn} tools / turn`)}${theme.fg("dim", `  ·  ${stats.compactions} context compactions`)}`,
  );
  return lines;
}

// ─── 5 · Rhythm ───────────────────────────────────────────────────────────

function slideRhythm(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [sectionTitle(theme, "Coding Rhythm", `Local time · peak at ${formatHour(stats.peakHour)}`)];

  // Compact 24-hour histogram (4 rows high, 2 chars per hour when width allows).
  const maxH = Math.max(...stats.hourlyActivity, 1);
  const chartHeight = 4;
  const cellW = width >= 52 ? 2 : 1;
  for (let row = chartHeight - 1; row >= 0; row--) {
    let line = "  ";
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
      const ch = glyph.repeat(cellW);
      line += glyph === " " ? ch : theme.fg(color, ch);
    }
    lines.push(line);
  }
  const axis = cellW === 2
    ? "  00    03    06    09    12    15    18    21  23"
    : "  0  3  6  9 12 15 18 21";
  lines.push(theme.fg("dim", axis));

  const maxW = Math.max(...stats.weekdayActivity, 1);
  const weekOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const weekStr = weekOrder
    .map((d) => {
      const v = stats.weekdayActivity[d] ?? 0;
      const lvl = v === 0 ? 0 : Math.min(7, Math.max(1, Math.round((v / maxW) * 7)));
      const barChar = lvl === 0 ? theme.fg("borderMuted", "·") : theme.fg(v === maxW ? "accent" : "warning", BLOCKS[lvl]);
      return `${theme.fg("dim", DAYS[d])} ${barChar}`;
    })
    .join("  ");
  lines.push(`${theme.fg("muted", "Weekdays   ")}${weekStr}`);

  const streakRange = stats.longestStreakRange ? `${stats.longestStreakRange[0]} → ${stats.longestStreakRange[1]}` : "";
  lines.push(
    `${theme.fg("muted", "Longest streak   ")}${theme.fg("accent", theme.bold(`${stats.longestStreak} ${stats.longestStreak === 1 ? "day" : "days"}`))}` +
      (streakRange ? `${theme.fg("dim", `  (${streakRange})`)}` : ""),
  );
  lines.push(
    `${theme.fg("muted", "Busiest day      ")}${
      stats.peakDay
        ? `${theme.fg("text", theme.bold(stats.peakDay.date))}${theme.fg("dim", `  ·  ${stats.peakDay.sessions} sessions · ${formatTokens(stats.peakDay.tokens)} tokens`)}`
        : theme.fg("dim", "n/a")
    }`,
  );
  return lines;
}

// ─── 6 · Calendar ─────────────────────────────────────────────────────────

function localIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function slideCalendar(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [];
  const legend = [
    theme.fg("borderMuted", "·"),
    theme.fg("dim", "░"),
    theme.fg("muted", "▒"),
    theme.fg("warning", "▓"),
    theme.fg("accent", "█"),
  ].join(" ");
  lines.push(
    twoCol(sectionTitle(theme, "Activity Calendar", `${stats.activeDays} active days`), legend, width),
  );

  const maxWeeks = Math.max(4, Math.min(26, Math.floor((width - 8) / 2)));
  const endRef = stats.lastDate ? new Date(`${stats.lastDate}T12:00:00`) : new Date();
  const endDow = (endRef.getDay() + 6) % 7; // Mon=0..Sun=6
  const endSunday = new Date(endRef.getTime() + (6 - endDow) * 86_400_000);
  const startMonday = new Date(endSunday.getTime() - (maxWeeks * 7 - 1) * 86_400_000);

  const maxDayTok = Math.max(...Object.values(stats.dailyActivity).map((d) => d.tokens), 1);
  const rowLabels = ["Mon", "   ", "Wed", "   ", "Fri", "   ", "Sun"];

  for (let r = 0; r < 7; r++) {
    let row = theme.fg("dim", `${rowLabels[r]}  `);
    for (let w = 0; w < maxWeeks; w++) {
      const cellDate = new Date(startMonday.getTime() + (w * 7 + r) * 86_400_000);
      const act = stats.dailyActivity[localIso(cellDate)];
      if (!act || act.tokens <= 0) {
        row += theme.fg("borderMuted", "· ");
      } else {
        const ratio = act.tokens / maxDayTok;
        if (ratio >= 0.7) row += theme.fg("accent", "█ ");
        else if (ratio >= 0.35) row += theme.fg("warning", "▓ ");
        else if (ratio >= 0.12) row += theme.fg("muted", "▒ ");
        else row += theme.fg("dim", "░ ");
      }
    }
    lines.push(row);
  }

  const activeMonths = MONTHS
    .map((label, idx) => ({ label, tokens: stats.monthlyTokens[idx] ?? 0, sessions: stats.monthlySessions[idx] ?? 0 }))
    .filter((m) => m.tokens > 0 || m.sessions > 0);
  const monthsSummary = activeMonths.length > 0
    ? activeMonths
        .slice(-6)
        .map((m) => `${theme.fg("muted", m.label)} ${theme.fg("text", `${m.sessions}s`)} ${theme.fg("dim", `(${formatTokens(m.tokens)})`)}`)
        .join("  ·  ")
    : theme.fg("dim", "none yet");
  lines.push(`${theme.fg("dim", "Active months  ")}${monthsSummary}`);

  return lines;
}

function slideContent(stats: WrappedStats, slide: number, theme: Theme, width: number): string[] {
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
  switch (slide) {
    case 0: return slideOverview(stats, theme, width);
    case 1: return slideModels(stats, theme, width);
    case 2: return slideProjects(stats, theme, width);
    case 3: return slideToolbox(stats, theme, width);
    case 4: return slideRhythm(stats, theme, width);
    default: return slideCalendar(stats, theme, width);
  }
}

// ─── Card frame & tabs ───────────────────────────────────────────────────

export interface HeaderTabSpan {
  start: number;
  end: number;
  index: number;
}

export interface HeaderRenderInput {
  theme: Theme;
  stats: WrappedStats;
  slide: number;
  width: number;
}

export interface HeaderRenderResult {
  lines: string[];
  tabSpans: HeaderTabSpan[];
}

interface TabLayout {
  badgeText: string;
  withLattice: boolean;
  prefixW: number;
  chosen: Array<{ index: number; label: string }>;
  tabsW: number;
}

function pickTabLayout(stats: WrappedStats, W: number): TabLayout | undefined {
  const fullBadge = `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`;
  const defs = [
    { badgeText: fullBadge, withLattice: true, numericTabs: false },
    { badgeText: fullBadge, withLattice: false, numericTabs: false },
    { badgeText: "PI WRAPPED", withLattice: true, numericTabs: false },
    { badgeText: "PI WRAPPED", withLattice: false, numericTabs: false },
    { badgeText: "PI WRAPPED", withLattice: true, numericTabs: true },
    { badgeText: "PI WRAPPED", withLattice: false, numericTabs: true },
  ];

  const evaluated: Array<TabLayout & { numericTabs: boolean }> = [];
  for (const def of defs) {
    const prefixW = 3 + (def.badgeText.length + 2) + 1 + (def.withLattice ? 13 : 0);
    const budget = W - prefixW - 2 - 1; // close "━┓" + at least one fill rule
    if (budget <= 0) continue;

    const chosen: Array<{ index: number; label: string }> = [];
    let tabsW = 0;
    for (let i = 0; i < SLIDE_TITLES.length; i++) {
      const label = def.numericTabs ? `${i + 1}` : `${i + 1} ${SLIDE_TITLES[i]}`;
      const sep = chosen.length > 0 ? 2 : 0;
      if (tabsW + sep + label.length > budget) break;
      chosen.push({ index: i, label });
      tabsW += sep + label.length;
    }
    evaluated.push({ ...def, prefixW, chosen, tabsW });
  }
  if (evaluated.length === 0) return undefined;

  const fullLabels = evaluated.find((e) => !e.numericTabs && e.chosen.length === SLIDE_TITLES.length);
  const allTabs = evaluated.find((e) => e.chosen.length === SLIDE_TITLES.length);
  const best = fullLabels ?? allTabs ?? evaluated.reduce((a, b) => (b.chosen.length > a.chosen.length ? b : a));
  return { badgeText: best.badgeText, withLattice: best.withLattice, prefixW: best.prefixW, chosen: best.chosen, tabsW: best.tabsW };
}

export function renderHeaderCard(input: HeaderRenderInput): HeaderRenderResult {
  const { theme, stats, slide, width } = input;
  const W = Math.max(0, Math.floor(width));
  const safeSlide = ((slide % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
  if (W < 28) return { lines: [], tabSpans: [] };

  const layout = pickTabLayout(stats, W);
  if (!layout) return { lines: [], tabSpans: [] };

  const edge = (s: string) => theme.fg("border", s);
  const badge = plate((x) => theme.fg("accent", x), layout.badgeText);
  const prefix = `${edge("┏━ ")}${badge} ${layout.withLattice ? `${lattice(theme)} ` : ""}`;
  const close = edge("━┓");
  const fillW = Math.max(0, W - layout.prefixW - 2 - layout.tabsW);

  let top = `${prefix}${edge("━".repeat(fillW))}`;
  const tabSpans: HeaderTabSpan[] = [];
  let cursorX = layout.prefixW + fillW;
  for (let i = 0; i < layout.chosen.length; i++) {
    const { index, label } = layout.chosen[i];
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

  const content = slideContent(stats, safeSlide, theme, inner).slice(0, HEADER_CONTENT_ROWS);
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
  const hintW = visibleWidth(hint);
  const counterW = visibleWidth(counter);
  let bottom: string;
  if (hintW + counterW + 4 <= middle) {
    const fill = middle - hintW - counterW - 2;
    bottom = `${edge("┗━ ")}${hint} ${edge("━".repeat(fill))} ${counter}${edge(" ━┛")}`;
  } else {
    const shown = truncateToWidth(hint, middle, "…");
    bottom = `${edge("┗━ ")}${shown}${" ".repeat(Math.max(0, middle - visibleWidth(shown)))}${edge(" ━┛")}`;
  }

  const lines = [top, ...content.map(bodyRow), bottom].map((l) => truncateToWidth(l, W, ""));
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
): WrappedHeaderComponent {
  let slide = 0;
  let tabSpans: HeaderTabSpan[] = [];
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    if (disposed) return;
    timer = setTimeout(() => {
      if (disposed) return;
      slide = (slide + 1) % SLIDE_COUNT;
      tui.requestRender();
      schedule();
    }, HEADER_AUTO_ADVANCE_MS);
  };
  const resetTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    schedule();
  };
  schedule();

  const goTo = (index: number) => {
    slide = ((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
    resetTimer();
    tui.requestRender();
  };

  return {
    render(width: number): string[] {
      const result = renderHeaderCard({ theme, stats, slide, width });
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
      if (event.y >= 1 && event.y <= HEADER_CONTENT_ROWS) {
        goTo(slide + 1);
        return { handled: true, render: true };
      }
      return undefined;
    },
    dispose() {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
    next() {
      goTo(slide + 1);
    },
  };
}
