import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { lattice, plate } from "../orbit.js";
import type { AiSummaryState } from "./ai-summary.js";
import type { WrappedStats } from "./types.js";

export const SLIDE_TITLES = [
  "Overview",
  "Models",
  "Projects",
  "Toolbox",
  "Rhythm",
  "Calendar",
  "Summary",
] as const;

export const SLIDE_COUNT = SLIDE_TITLES.length;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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
  const clipped = truncateToWidth(text, width);
  const pad = Math.max(0, width - visibleWidth(clipped));
  return clipped + " ".repeat(pad);
}

function padLeft(text: string, width: number): string {
  const clipped = truncateToWidth(text, width);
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
  const clippedLeft = truncateToWidth(left, leftBudget);
  const gap = Math.max(1, width - visibleWidth(clippedLeft) - rightW);
  return clippedLeft + " ".repeat(gap) + right;
}

function sectionTitle(theme: Theme, title: string, subtitle?: string): string {
  return theme.fg("accent", theme.bold(title)) + (subtitle ? "  " + theme.fg("dim", subtitle) : "");
}

function statGrid(
  theme: Theme,
  items: Array<{ label: string; value: string; sub?: string; tone?: ThemeColor }>,
  width: number,
): string[] {
  const cols = width >= 54 ? 2 : 1;
  const colW = cols === 2 ? Math.floor((width - 4) / 2) : width;
  const lines: string[] = [];

  for (let i = 0; i < items.length; i += cols) {
    const rowItems = items.slice(i, i + cols);
    const valLine = rowItems.map((it) => {
      const v = theme.fg(it.tone ?? "text", theme.bold(it.value));
      const l = theme.fg("muted", ` ${it.label}`);
      return padRight(v + l, colW);
    }).join("    ");
    const subLine = rowItems.map((it) =>
      padRight(theme.fg("dim", it.sub ?? ""), colW),
    ).join("    ");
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
  const labelW = Math.min(26, Math.max(12, Math.floor(width * 0.30)));
  const rightW = Math.min(24, Math.max(12, ...shown.map((r) => visibleWidth(r.right))));
  const barW = Math.max(8, width - labelW - rightW - 7);

  return shown.map((r, idx) => {
    const rank = theme.fg("dim", `${String(idx + 1).padStart(2)} `);
    const name = padRight(theme.fg(idx === 0 ? "text" : "muted", r.label), labelW);
    const gauge = bar(r.value, maxVal, barW, theme, r.color ?? (idx === 0 ? "accent" : "warning"));
    const meta = padLeft(theme.fg("dim", r.right), rightW);
    return `${rank}${name}  ${gauge}  ${meta}`;
  });
}

// ─── Slide 1: Overview ────────────────────────────────────────────────────

function slideOverview(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [];
  const badge = plate((s) => theme.fg("accent", s), `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`);
  const span = stats.firstDate && stats.lastDate ? `${stats.firstDate} → ${stats.lastDate}` : "No sessions";
  lines.push(twoCol(`${badge}  ${lattice(theme)}`, theme.fg("dim", span), width));
  lines.push("");

  lines.push(...statGrid(theme, [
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
  ], width));

  lines.push("");
  lines.push(theme.fg("borderMuted", "─".repeat(width)));
  lines.push("");

  const arch = stats.archetype;
  lines.push(theme.fg("dim", "YOUR CODING ARCHETYPE"));
  lines.push(...wrapTextWithAnsi(
    theme.fg("accent", theme.bold(arch.title)) + "  " + theme.fg("muted", "— " + arch.tagline),
    width,
  ));
  if (arch.reasons.length > 0) {
    lines.push(...wrapTextWithAnsi(theme.fg("dim", arch.reasons.join("  ·  ")), width));
  }

  return lines;
}

// ─── Slide 2: Models & Thinking ───────────────────────────────────────────

function slideModels(stats: WrappedStats, theme: Theme, width: number, maxRows: number): string[] {
  const lines: string[] = [];
  lines.push(sectionTitle(theme, "Top Models", `${stats.topModels.length} distinct models used`));
  lines.push("");

  const totalTok = stats.totalTokens || 1;
  const modelLimit = Math.max(3, Math.min(6, maxRows - 10));
  lines.push(...renderRankedBars(
    theme,
    stats.topModels.map((m, i) => {
      const pct = ((m.tokens / totalTok) * 100).toFixed(0);
      return {
        label: m.name,
        value: m.tokens || m.count,
        right: `${formatTokens(m.tokens)} (${pct}%) · ${formatCount(m.count)}t`,
        color: i === 0 ? "accent" : i === 1 ? "warning" : "thinkingText",
      };
    }),
    width,
    modelLimit,
  ));

  lines.push("");
  lines.push(theme.fg("borderMuted", "─".repeat(width)));
  lines.push("");

  // Cache hit rate + Thinking distribution
  const cacheW = Math.max(10, Math.min(28, width - 34));
  lines.push(
    theme.fg("muted", "Prompt cache hit   ") +
    bar(stats.cacheHitRate, 100, cacheW, theme, "success") +
    "  " + theme.fg("text", theme.bold(`${stats.cacheHitRate.toFixed(1)}%`)),
  );

  const avgTurn = stats.avgTurnMs > 0 ? `${(stats.avgTurnMs / 1000).toFixed(1)}s avg turn` : "";
  const thinkSummary = stats.thinkingLevels.slice(0, 4)
    .map((t) => `${t.level} ${formatCount(t.count)}`)
    .join(" · ");
  lines.push(
    theme.fg("muted", "Thinking blocks    ") +
    theme.fg("thinkingText", formatCount(stats.thinkingBlocks)) +
    (thinkSummary ? theme.fg("dim", `  (${thinkSummary})`) : ""),
  );
  if (avgTurn || stats.compactions > 0) {
    const bits = [
      avgTurn,
      stats.generationMs > 0 ? `${formatDuration(stats.generationMs)} model time` : "",
      stats.compactions > 0 ? `${stats.compactions} compactions` : "",
    ].filter(Boolean);
    lines.push(theme.fg("muted", "Session pace       ") + theme.fg("dim", bits.join("  ·  ")));
  }

  return lines;
}

// ─── Slide 3: Projects & Marathon Session ─────────────────────────────────

function slideProjects(stats: WrappedStats, theme: Theme, width: number, maxRows: number): string[] {
  const lines: string[] = [];
  lines.push(sectionTitle(theme, "Top Projects", `${stats.topProjects.length} workspaces`));
  lines.push("");

  const projLimit = Math.max(3, Math.min(7, maxRows - 9));
  lines.push(...renderRankedBars(
    theme,
    stats.topProjects.map((p, i) => ({
      label: p.name,
      value: p.tokens || p.sessions,
      right: `${p.sessions}s · ${formatTokens(p.tokens)}`,
      color: i === 0 ? "accent" : "warning",
    })),
    width,
    projLimit,
  ));

  if (stats.marathonSession) {
    const m = stats.marathonSession;
    lines.push("");
    lines.push(theme.fg("borderMuted", "─".repeat(width)));
    lines.push("");
    lines.push(theme.fg("dim", "MARATHON SESSION"));
    lines.push(
      theme.fg("text", theme.bold(truncateToWidth(m.title, Math.max(12, width - 16)))) +
      "  " + theme.fg("accent", m.project),
    );
    const details = [
      m.date,
      `${formatCount(m.turns)} turns`,
      `${formatTokens(m.tokens)} tokens`,
      formatDuration(m.activeMs),
      m.compactions > 0 ? `${m.compactions} compactions` : "",
    ].filter(Boolean);
    lines.push(theme.fg("dim", details.join("  ·  ")));
  }

  return lines;
}

// ─── Slide 4: Toolbox ─────────────────────────────────────────────────────

function slideTools(stats: WrappedStats, theme: Theme, width: number, maxRows: number): string[] {
  const lines: string[] = [];
  lines.push(sectionTitle(theme, "Your Toolbox", `${formatCount(stats.toolCallsTotal)} calls across ${stats.topTools.length} tools`));
  lines.push("");

  const toolLimit = Math.max(4, Math.min(8, maxRows - 8));
  const totalCalls = stats.toolCallsTotal || 1;
  lines.push(...renderRankedBars(
    theme,
    stats.topTools.map((t, i) => {
      const pct = ((t.calls / totalCalls) * 100).toFixed(0);
      return {
        label: t.name,
        value: t.calls,
        right: `${formatCount(t.calls)} (${pct}%)`,
        color: i === 0 ? "accent" : i < 3 ? "warning" : "muted",
      };
    }),
    width,
    toolLimit,
  ));

  lines.push("");
  lines.push(theme.fg("borderMuted", "─".repeat(width)));
  lines.push("");

  const rateW = Math.max(10, Math.min(28, width - 38));
  lines.push(
    theme.fg("muted", "Tool reliability   ") +
    bar(stats.toolSuccessRate, 100, rateW, theme, "success") +
    "  " + theme.fg("text", theme.bold(`${stats.toolSuccessRate.toFixed(1)}%`)) +
    theme.fg("dim", `  (${formatCount(stats.toolErrorsTotal)} errors)`),
  );
  const toolsPerTurn = stats.assistantTurns > 0 ? (stats.toolCallsTotal / stats.assistantTurns).toFixed(2) : "0";
  lines.push(
    theme.fg("muted", "Automation ratio   ") +
    theme.fg("text", `${toolsPerTurn} tools / turn`) +
    theme.fg("dim", `  ·  ${stats.compactions} context compactions`),
  );

  return lines;
}

// ─── Slide 5: Coding Rhythm (24h + Weekday + Streaks) ─────────────────────

function slideRhythm(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [];
  lines.push(sectionTitle(theme, "Coding Rhythm", `Local time · peak at ${formatHour(stats.peakHour)}`));
  lines.push("");

  // 24-hour vertical histogram (5 rows high, 2 chars per hour = 48 cols)
  const maxH = Math.max(...stats.hourlyActivity, 1);
  const chartHeight = 5;
  const cellW = width >= 54 ? 2 : 1;
  const blocks = [" ", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

  for (let row = chartHeight - 1; row >= 0; row--) {
    let line = "  ";
    for (let h = 0; h < 24; h++) {
      const v = stats.hourlyActivity[h];
      const scaled = (v / maxH) * chartHeight;
      const cellFill = scaled - row;
      let glyph = " ";
      if (cellFill >= 1) glyph = "█";
      else if (cellFill > 0) glyph = blocks[Math.min(7, Math.max(1, Math.round(cellFill * 7)))];

      const isPeak = h === stats.peakHour;
      const isNight = h >= 22 || h <= 4;
      const color: ThemeColor = isPeak ? "accent" : isNight ? "thinkingText" : "warning";
      const ch = glyph.repeat(cellW);
      line += glyph === " " ? ch : theme.fg(color, ch);
      if (cellW === 2) line += "";
    }
    lines.push(line);
  }
  const axis = cellW === 2
    ? "  00    03    06    09    12    15    18    21  23"
    : "  0  3  6  9 12 15 18 21";
  lines.push(theme.fg("dim", axis));
  lines.push("");

  // Day-of-week inline sparkline
  const maxW = Math.max(...stats.weekdayActivity, 1);
  const weekOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const weekStr = weekOrder.map((d) => {
    const v = stats.weekdayActivity[d];
    const lvl = v === 0 ? 0 : Math.min(7, Math.max(1, Math.round((v / maxW) * 7)));
    const barChar = lvl === 0 ? theme.fg("borderMuted", "·") : theme.fg(v === maxW ? "accent" : "warning", blocks[lvl]);
    return `${theme.fg("dim", DAYS[d])} ${barChar}`;
  }).join("  ");
  lines.push(theme.fg("muted", "Weekdays   ") + weekStr);

  lines.push("");
  lines.push(theme.fg("borderMuted", "─".repeat(width)));
  lines.push("");

  const streakRange = stats.longestStreakRange
    ? `${stats.longestStreakRange[0]} → ${stats.longestStreakRange[1]}`
    : "";
  lines.push(
    theme.fg("muted", "Longest streak   ") +
    theme.fg("accent", theme.bold(`${stats.longestStreak} ${stats.longestStreak === 1 ? "day" : "days"}`)) +
    (streakRange ? theme.fg("dim", `  (${streakRange})`) : ""),
  );
  if (stats.peakDay) {
    lines.push(
      theme.fg("muted", "Busiest day      ") +
      theme.fg("text", theme.bold(stats.peakDay.date)) +
      theme.fg("dim", `  ·  ${stats.peakDay.sessions} sessions · ${formatTokens(stats.peakDay.tokens)} tokens`),
    );
  }

  return lines;
}

// ─── Slide 6: Activity Calendar & Monthly Trend ───────────────────────────

function slideCalendar(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [];
  lines.push(sectionTitle(theme, "Activity Calendar", `${stats.activeDays} active days in ${stats.scopeLabel}`));
  lines.push("");

  // Compact contribution heatmap (7 rows Mon..Sun, up to N weeks fitting width)
  const maxWeeks = Math.max(8, Math.min(26, Math.floor((width - 8) / 2)));
  const endRef = stats.lastDate ? new Date(`${stats.lastDate}T12:00:00`) : new Date();
  // Align end to Sunday of that week
  const endDow = (endRef.getDay() + 6) % 7; // Mon=0..Sun=6
  const endSunday = new Date(endRef.getTime() + (6 - endDow) * 86_400_000);
  const startMonday = new Date(endSunday.getTime() - (maxWeeks * 7 - 1) * 86_400_000);

  const dayTokens = Object.values(stats.dailyActivity).map((d) => d.tokens);
  const maxDayTok = Math.max(...dayTokens, 1);

  const rowLabels = ["Mon", "   ", "Wed", "   ", "Fri", "   ", "Sun"];
  for (let r = 0; r < 7; r++) {
    let row = theme.fg("dim", rowLabels[r] + "  ");
    for (let w = 0; w < maxWeeks; w++) {
      const cellDate = new Date(startMonday.getTime() + (w * 7 + r) * 86_400_000);
      const iso = `${cellDate.getFullYear()}-${String(cellDate.getMonth() + 1).padStart(2, "0")}-${String(cellDate.getDate()).padStart(2, "0")}`;
      const act = stats.dailyActivity[iso];
      if (!act || act.tokens <= 0) {
        row += theme.fg("borderMuted", "· ");
      } else {
        const ratio = act.tokens / maxDayTok;
        if (ratio >= 0.70) row += theme.fg("accent", "█ ");
        else if (ratio >= 0.35) row += theme.fg("warning", "▓ ");
        else if (ratio >= 0.12) row += theme.fg("muted", "▒ ");
        else row += theme.fg("dim", "░ ");
      }
    }
    lines.push(row);
  }

  lines.push(
    "     " +
    theme.fg("dim", "Less ") +
    theme.fg("borderMuted", "· ") +
    theme.fg("dim", "░ ") +
    theme.fg("muted", "▒ ") +
    theme.fg("warning", "▓ ") +
    theme.fg("accent", "█ ") +
    theme.fg("dim", `More   (last ${maxWeeks} weeks)`),
  );

  lines.push("");
  lines.push(theme.fg("borderMuted", "─".repeat(width)));
  lines.push("");

  // Active months breakdown (compact horizontal bars for months with activity)
  const activeMonths = MONTHS
    .map((label, idx) => ({ label, tokens: stats.monthlyTokens[idx], sessions: stats.monthlySessions[idx] }))
    .filter((m) => m.tokens > 0 || m.sessions > 0);

  if (activeMonths.length > 0) {
    const maxM = Math.max(...activeMonths.map((m) => m.tokens), 1);
    const barW = Math.max(8, Math.min(26, width - 28));
    for (const m of activeMonths.slice(-5)) {
      lines.push(
        theme.fg("muted", `${m.label}  `) +
        bar(m.tokens, maxM, barW, theme, m.tokens === maxM ? "accent" : "warning") +
        theme.fg("dim", `  ${m.sessions}s · ${formatTokens(m.tokens)}`),
      );
    }
  }

  return lines;
}

// ─── Slide 7: AI Year-in-Review + Share Card ──────────────────────────────

function slideSummary(
  stats: WrappedStats,
  ai: AiSummaryState,
  theme: Theme,
  width: number,
  spinnerChar: string,
): string[] {
  const lines: string[] = [];
  const sub = ai.modelName ? `written by ${ai.modelName}` : "press a to generate · r to regenerate";
  lines.push(sectionTitle(theme, `${stats.scopeLabel} Year in Review`, sub));
  lines.push("");

  if (ai.status === "loading") {
    lines.push(theme.fg("accent", `${spinnerChar}  Synthesizing your ${stats.scopeLabel} coding story…`));
    lines.push(theme.fg("dim", "Using only aggregated stats, project names, and session titles."));
  } else if (ai.status === "ready" && ai.text) {
    const paragraphs = ai.text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
    for (let i = 0; i < paragraphs.length; i++) {
      const wrapped = wrapTextWithAnsi(theme.fg("text", paragraphs[i]), width);
      lines.push(...wrapped);
      if (i < paragraphs.length - 1) lines.push("");
    }
  } else if (ai.status === "error") {
    lines.push(theme.fg("error", `Could not generate AI summary: ${ai.error ?? "unknown error"}`));
    lines.push(theme.fg("dim", "Press r to retry, or c to copy your stats card."));
  } else if (ai.status === "unavailable") {
    lines.push(theme.fg("muted", "AI summary skipped (--no-ai or no active model)."));
    lines.push(theme.fg("dim", "Press a anytime to generate one with your active model."));
  } else {
    lines.push(theme.fg("muted", "Press a to generate a personalized year-in-review narrative."));
  }

  lines.push("");
  lines.push(theme.fg("borderMuted", "─".repeat(width)));
  lines.push("");

  const topModel = stats.topModels[0]?.name ?? "—";
  const topProj = stats.topProjects[0]?.name ?? "—";
  const topTool = stats.topTools[0]?.name ?? "—";
  lines.push(...wrapTextWithAnsi(
    theme.fg("dim", "Top Model ") + theme.fg("text", topModel) +
    theme.fg("dim", "  ·  Top Project ") + theme.fg("text", topProj) +
    theme.fg("dim", "  ·  Top Tool ") + theme.fg("text", topTool),
    width,
  ));
  lines.push(...wrapTextWithAnsi(
    theme.fg("dim", "Press ") + theme.fg("accent", theme.bold("c")) +
    theme.fg("dim", " to copy a shareable text card to clipboard."),
    width,
  ));

  return lines;
}

// ─── Public Deck Renderer & Share Card ────────────────────────────────────

export function renderSlide(
  index: number,
  stats: WrappedStats,
  ai: AiSummaryState,
  theme: Theme,
  width: number,
  maxRows: number,
  spinnerChar = "⬡",
): string[] {
  const safeIdx = ((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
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

  let rendered: string[];
  switch (safeIdx) {
    case 0: rendered = slideOverview(stats, theme, width); break;
    case 1: rendered = slideModels(stats, theme, width, maxRows); break;
    case 2: rendered = slideProjects(stats, theme, width, maxRows); break;
    case 3: rendered = slideTools(stats, theme, width, maxRows); break;
    case 4: rendered = slideRhythm(stats, theme, width); break;
    case 5: rendered = slideCalendar(stats, theme, width); break;
    default: rendered = slideSummary(stats, ai, theme, width, spinnerChar); break;
  }
  return rendered.map((l) => (visibleWidth(l) > width ? truncateToWidth(l, width) : l));
}

export function buildShareCard(stats: WrappedStats, aiText?: string): string {
  const topModel = stats.topModels[0] ? `${stats.topModels[0].name} (${formatTokens(stats.topModels[0].tokens)})` : "n/a";
  const topProject = stats.topProjects[0] ? `${stats.topProjects[0].name} (${stats.topProjects[0].sessions} sessions)` : "n/a";
  const topTool = stats.topTools[0] ? `${stats.topTools[0].name} (${formatCount(stats.topTools[0].calls)} calls)` : "n/a";
  const lines = [
    `PI WRAPPED · ${stats.scopeLabel.toUpperCase()}`,
    `${stats.firstDate ?? "?"} → ${stats.lastDate ?? "?"}`,
    "",
    `Archetype:   ${stats.archetype.title} — ${stats.archetype.tagline}`,
    `Sessions:    ${formatCount(stats.sessions)} across ${stats.activeDays} active days (${stats.longestStreak}d streak)`,
    `Tokens:      ${formatTokens(stats.totalTokens)} (${formatTokens(stats.outputTokens)} out · ${stats.cacheHitRate.toFixed(1)}% cached)`,
    `Tools:       ${formatCount(stats.toolCallsTotal)} calls (${stats.toolSuccessRate.toFixed(1)}% success)`,
    `Active time: ${formatDuration(stats.activeMs)} · Peak hour: ${formatHour(stats.peakHour)}`,
    `Top model:   ${topModel}`,
    `Top project: ${topProject}`,
    `Top tool:    ${topTool}`,
  ];
  if (aiText) {
    lines.push("", aiText.trim());
  }
  return lines.join("\n");
}
