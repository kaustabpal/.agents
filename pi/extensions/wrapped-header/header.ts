/**
 * Wrapped header — a compact Phosphor stats card shown as Pi's startup header.
 *
 * Two data tabs: Rhythm (24h histogram + weekday sparkline + streak/busiest
 * day, with the token and active-coding stats below it) and Projects (ranked
 * horizontal bars + marathon session).
 *
 * Tabs are clickable in fullscreen mode, clicking the card body advances,
 * Ctrl+Alt+W flips the card, and a slow timer rotates tabs automatically.
 */
import { VERSION, type Theme, type ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { lattice, plate } from "../orbit.js";
import type { WrappedStats } from "./types.js";

export const HEADER_CONTENT_ROWS = 10;
export const HEADER_AUTO_ADVANCE_MS = 7000;

export const SLIDE_TITLES = ["Rhythm", "Projects"] as const;
export const SLIDE_COUNT = SLIDE_TITLES.length;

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

// ─── 1 · Rhythm (with token/active stats below) ──────────────────────────

function slideRhythm(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [
    sectionTitle(theme, "Coding Rhythm", `Local time · peak ${formatHour(stats.peakHour)}`),
  ];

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

  const maxW = Math.max(...stats.weekdayActivity, 1);
  const weekOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const weekItems = weekOrder.map((d) => {
    const v = stats.weekdayActivity[d] ?? 0;
    const lvl = v === 0 ? 0 : Math.min(7, Math.max(1, Math.round((v / maxW) * 7)));
    const barChar = lvl === 0 ? theme.fg("borderMuted", "·") : theme.fg(v === maxW ? "accent" : "warning", BLOCKS[lvl]);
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

  const maxProject = Math.max(...stats.topProjects.map((p) => p.tokens || p.sessions), 1);
  const projectLabel = "Top Projects  ";
  let projectLine = theme.fg("muted", projectLabel);
  let projectUsed = projectLabel.length;
  let projectCount = 0;
  for (const p of stats.topProjects) {
    const value = p.tokens || p.sessions;
    const ratio = value / maxProject;
    let tone: ThemeColor = "muted";
    if (ratio >= 0.65) tone = "accent";
    else if (ratio >= 0.3) tone = "warning";
    else if (ratio >= 0.1) tone = "thinkingText";
    const gap = projectCount > 0 ? 2 : 0;
    if (projectCount > 0 && projectUsed + gap + 2 + p.name.length > width) break;
    projectLine += `${" ".repeat(gap)}${theme.fg(tone, "◆")} ${theme.fg(tone, p.name)}`;
    projectUsed += gap + 2 + p.name.length;
    projectCount++;
  }
  if (projectCount === 0) projectLine += theme.fg("dim", "none");
  lines.push(projectLine);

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

// ─── 2 · Projects ─────────────────────────────────────────────────────────

function slideProjects(stats: WrappedStats, theme: Theme, width: number): string[] {
  const lines: string[] = [sectionTitle(theme, "Top Projects", `${stats.topProjects.length} workspaces`)];
  lines.push(
    ...renderRankedBars(
      theme,
      stats.topProjects.map((p, i) => {
        let color: ThemeColor = "warning";
        if (i === 0) color = "accent";
        return {
          label: p.name,
          value: p.tokens || p.sessions,
          right: `${p.sessions}s · ${formatTokens(p.tokens)}`,
          color,
        };
      }),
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
  return slide === 0 ? slideRhythm(stats, theme, width) : slideProjects(stats, theme, width);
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

function pickTabLayout(W: number): TabLayout | undefined {
  const fullBadge = `PI v${VERSION}`;
  const shortBadge = "PI";
  const defs = [
    { badgeText: fullBadge, withLattice: true, numericTabs: false },
    { badgeText: fullBadge, withLattice: false, numericTabs: false },
    { badgeText: shortBadge, withLattice: true, numericTabs: false },
    { badgeText: shortBadge, withLattice: false, numericTabs: false },
    { badgeText: shortBadge, withLattice: true, numericTabs: true },
    { badgeText: shortBadge, withLattice: false, numericTabs: true },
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

  const layout = pickTabLayout(W);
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
    theme.fg("muted", "ctrl+alt+w") +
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
