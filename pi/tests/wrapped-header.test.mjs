import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";
import { stripVTControlCharacters as plain } from "node:util";

const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === "@earendil-works/pi-tui") {
      const mockSource = `
        import { stripVTControlCharacters } from "node:util";
        export function stripTerminalSequences(s) { return stripVTControlCharacters(s); }
        export function visibleWidth(s) { return Array.from(stripVTControlCharacters(s)).length; }
        export function truncateToWidth(s, w, ellipsis = "") {
          const p = stripVTControlCharacters(s);
          if (Array.from(p).length <= w) return s;
          const cut = Math.max(0, w - ellipsis.length);
          return Array.from(p).slice(0, cut).join("") + ellipsis;
        }
        export function matchesKey() { return false; }
      `;
      return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(mockSource)}` };
    }
    if (name === "@earendil-works/pi-coding-agent") {
      return { shortCircuit: true, url: "data:text/javascript,export const VERSION = '1.11.0';" };
    }
    if (name.startsWith(".") && name.endsWith(".js") && ctx.parentURL?.endsWith(".ts")) {
      return next(name.replace(/\.js$/, ".ts"), ctx);
    }
    return next(name, ctx);
  },
});

const { analyzePiSessions } = await import("../extensions/wrapped-header/analyzer.ts");
const { createWrappedHeader, renderHeaderCard, HEADER_CONTENT_ROWS } = await import(
  "../extensions/wrapped-header/header.ts"
);
hooks.deregister();

const theme = {
  fg: (_c, text) => text,
  bg: (_c, text) => text,
  bold: (text) => text,
};

function makeSessionJsonl(opts) {
  const lines = [
    JSON.stringify({ type: "session", version: 3, id: opts.id, timestamp: opts.startIso, cwd: opts.cwd }),
    JSON.stringify({ type: "session_info", id: "si1", timestamp: opts.startIso, name: opts.title }),
    JSON.stringify({
      type: "message",
      timestamp: opts.startIso,
      message: {
        role: "user",
        content: [{ type: "text", text: opts.prompt ?? "please fix this bug and refactor?" }],
        timestamp: Date.parse(opts.startIso),
      },
    }),
    JSON.stringify({
      type: "message",
      timestamp: opts.turnIso,
      message: {
        role: "assistant",
        model: "deepseek-v4.1-flash",
        thinkingLevel: "high",
        durationMs: 4500,
        timestamp: Date.parse(opts.turnIso),
        usage: { input: 1000, output: 500, cacheRead: 8500, cacheWrite: 0, totalTokens: 10000, cost: { total: 0.05 } },
        content: [
          { type: "thinking", thinking: "analyzing" },
          { type: "toolCall", name: "bash", arguments: { command: "ls" } },
        ],
      },
    }),
  ];
  return `${lines.join("\n")}\n`;
}

async function makeWindowStats() {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-header-"));
  const now = Date.now();
  const recentStart = new Date(now - 2 * 86_400_000).toISOString();
  const recentTurn = new Date(now - 2 * 86_400_000 + 120_000).toISOString();
  const oldStart = new Date(now - 60 * 86_400_000).toISOString();
  const oldTurn = new Date(now - 60 * 86_400_000 + 120_000).toISOString();
  try {
    writeFileSync(
      join(root, "recent.jsonl"),
      makeSessionJsonl({
        id: "recent",
        cwd: "/Users/dev/Developer/caliper_web",
        title: "Recent work",
        startIso: recentStart,
        turnIso: recentTurn,
      }),
    );
    writeFileSync(
      join(root, "old.jsonl"),
      makeSessionJsonl({
        id: "old",
        cwd: "/Users/dev/Developer/eko",
        title: "Old work",
        startIso: oldStart,
        turnIso: oldTurn,
      }),
    );
    return await analyzePiSessions({
      sessionsDir: root,
      cachePath: join(root, "cache.json"),
      windowDays: 30,
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("rolling 30-day window scopes sessions and labels the card", async () => {
  const stats = await makeWindowStats();
  assert.equal(stats.sessions, 1);
  assert.equal(stats.scopeLabel, "Last 30 Days");
  assert.equal(stats.year, null);
  assert.equal(stats.activeDays, 1);
  assert.equal(stats.longestStreak, 1);
  assert.equal(stats.topProjects[0]?.name, "caliper_web");
});

test("single card stays framed, exact height and within width", async () => {
  const stats = await makeWindowStats();
  for (const width of [44, 60, 84, 100, 120, 160]) {
    const lines = renderHeaderCard({ theme, stats, width });
    assert.equal(lines.length, 2 + HEADER_CONTENT_ROWS, `fixed height at width ${width}`);
    for (const line of lines) {
      assert.ok(Array.from(plain(line)).length <= width, `overflow at ${width}: ${plain(line)}`);
    }
  }
  assert.equal(renderHeaderCard({ theme, stats, width: 20 }).length, 0);
  assert.equal(renderHeaderCard({ theme, stats, width: 27 }).length, 0);
});

test("top border shows Pi version badge, lattice motif, and no tab labels", async () => {
  const stats = await makeWindowStats();
  const lines = renderHeaderCard({ theme, stats, width: 120 });
  const top = plain(lines[0]);
  assert.match(top, /PI v1\.11\.0/);
  assert.doesNotMatch(top, /PI WRAPPED/);
  assert.doesNotMatch(top, /1 Rhythm|Projects/);
  assert.match(top, /[⬢⬡]+/);
});

test("compact card has rhythm, projects between dividers, and stats below", async () => {
  const stats = await makeWindowStats();
  const lines = renderHeaderCard({ theme, stats, width: 120 }).map(plain);
  const text = lines.join("\n");

  // Rhythm block.
  assert.match(text, /Coding Rhythm/);
  assert.match(text, /Weekdays/);
  assert.match(text, /Mon/);
  assert.match(text, /Sun/);
  assert.match(text, /[▂▃▄▅▆▇█]/);
  assert.match(text, /Longest streak/);
  assert.match(text, /1 day/);
  assert.match(text, /Busiest day/);
  if (stats.peakDay) assert.ok(text.includes(stats.peakDay.date));

  // Projects row sits between two dividers, below rhythm and above the stats.
  const projectsRow = lines.findIndex((l) => l.includes("Top Projects"));
  assert.ok(projectsRow > 0, "projects row rendered");
  assert.match(lines[projectsRow], /◆ caliper_web/);
  const stripEdges = (l) => l.replace(/[│\s]/g, "");
  assert.match(stripEdges(lines[projectsRow - 1]), /^─+$/, "divider above Top Projects");
  assert.match(stripEdges(lines[projectsRow + 1]), /^─+$/, "divider below Top Projects");

  const tokensRow = lines.findIndex((l) => l.includes("total tokens"));
  assert.ok(tokensRow > projectsRow, "overview stats sit below projects");
  assert.match(text, /total tokens/);
  assert.match(text, /10\.0k/);
  assert.match(text, /500 output · 89\.5% cached/);
  assert.match(text, /active coding/);
  assert.match(text, /2m/);

  // Projects tab, calendar, marathon and archetype copy are gone.
  assert.doesNotMatch(text, /Calendar|Activity months/);
  assert.doesNotMatch(text, /\/wrapped|full animated deck/);
  assert.doesNotMatch(text, /MARATHON SESSION/);
  assert.doesNotMatch(text, /tool calls|prompts/);
  assert.ok(!text.includes(stats.archetype.title));
  assert.ok(!text.includes(stats.archetype.tagline));

  // Full-width rhythm charts.
  const fullWidthStats = {
    ...stats,
    hourlyActivity: Array.from({ length: 24 }, (_, h) => (h === 23 ? 1 : 0)),
    weekdayActivity: [1, 0, 0, 0, 0, 0, 1],
    peakHour: 23,
  };
  const fullLines = renderHeaderCard({ theme, stats: fullWidthStats, width: 120 }).map(plain);
  const histLine = fullLines.find((l) => l.includes("█"));
  assert.ok(histLine && histLine.lastIndexOf("█") > 110, "histogram reaches the right edge");
  const weekLine = fullLines.find((l) => l.includes("Weekdays"));
  assert.ok(weekLine && weekLine.indexOf("Sun") > 105, "weekday sparkline spans the width");

  // Project color follows usage (top project is accent).
  const colors = [];
  const recordedTheme = {
    ...theme,
    fg: (color, line) => {
      colors.push([color, line]);
      return line;
    },
  };
  renderHeaderCard({ theme: recordedTheme, stats, width: 120 });
  assert.ok(colors.some(([color, line]) => color === "accent" && line.includes("caliper_web")));

  const empty = renderHeaderCard({ theme, stats: { ...stats, sessions: 0 }, width: 120 });
  assert.equal(empty.length, 2 + HEADER_CONTENT_ROWS);
  assert.match(empty.map(plain).join("\n"), /No Pi sessions found for Last 30 Days\./);
});

test("createWrappedHeader renders the card component", async () => {
  const stats = await makeWindowStats();
  const component = createWrappedHeader(theme, stats);
  const lines = component.render(120).map(plain);
  assert.equal(lines.length, 2 + HEADER_CONTENT_ROWS);
  assert.match(lines.join("\n"), /Coding Rhythm/);
  component.invalidate();
  component.dispose();
});
