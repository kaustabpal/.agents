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
const { createWrappedHeader, renderHeaderCard, withModelDisplayNames, HEADER_CONTENT_ROWS } = await import(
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

test("rolling 30-day window scopes sessions and keeps token totals", async () => {
  const stats = await makeWindowStats();
  assert.equal(stats.sessions, 1);
  assert.equal(stats.scopeLabel, "Last 30 Days");
  assert.equal(stats.year, null);
  assert.equal(stats.activeDays, 1);
  assert.equal(stats.longestStreak, 1);
  assert.equal(stats.topProjects[0]?.name, "caliper_web");
  assert.equal(stats.inputTokens, 1000);
  assert.equal(stats.outputTokens, 500);
  assert.equal(stats.cacheReadTokens, 8500);
  assert.equal(stats.totalTokens, 10000);
  assert.equal(stats.generationMs, 4500);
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

test("card shows local model health, projects between dividers, and stats below", async () => {
  const stats = await makeWindowStats();
  const lines = renderHeaderCard({ theme, stats, width: 120 }).map(plain);
  const text = lines.join("\n");

  // Model health over the rolling window.
  assert.match(text, /Model Health/);
  assert.match(text, /deepseek-v4\.1-flash · Last 30 Days/);
  assert.match(text, /cache hit/);
  assert.match(text, /89\.5%/);
  assert.match(text, /8\.5k cached · 9\.5k prompt/);
  assert.match(text, /throughput/);
  assert.match(text, /111\.1 tok\/s/);
  assert.match(text, /4\.5s avg turn · 1 turn/);
  assert.match(text, /input tokens/);
  assert.match(text, /9\.5k/);
  assert.match(text, /1\.0k uncached · 8\.5k cached/);
  assert.match(text, /output tokens/);
  assert.match(text, /500 per turn · 0 reasoning/);
  assert.match(text, /Thinking\s+1 \(high 1\)/);
  assert.match(text, /Tools\s+100\.0% \(0 errors\) · 0 compactions/);

  // Projects row sits between two dividers, above the bottom stats.
  const projectsRow = lines.findIndex((l) => l.includes("Top Projects"));
  assert.ok(projectsRow > 0, "projects row rendered");
  assert.match(lines[projectsRow], /◆ caliper_web/);
  const stripEdges = (l) => l.replace(/[│\s]/g, "");
  assert.match(stripEdges(lines[projectsRow - 1]), /^─+$/, "divider above Top Projects");
  assert.match(stripEdges(lines[projectsRow + 1]), /^─+$/, "divider below Top Projects");

  const tokensRow = lines.findIndex((l) => l.includes("total tokens"));
  assert.ok(tokensRow > projectsRow, "overview stats sit below projects");
  assert.match(text, /10\.0k/);
  assert.match(text, /500 output · 89\.5% cached/);
  assert.match(text, /active coding/);
  assert.match(text, /2m/);

  // Removed sections stay gone.
  assert.doesNotMatch(text, /Coding Rhythm|Weekdays|Longest streak|Busiest day/);
  assert.doesNotMatch(text, /Calendar|Activity months/);
  assert.doesNotMatch(text, /\/wrapped|full animated deck/);
  assert.doesNotMatch(text, /MARATHON SESSION/);
  assert.doesNotMatch(text, /tool calls|prompts/);
  assert.ok(!text.includes(stats.archetype.title));
  assert.ok(!text.includes(stats.archetype.tagline));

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

test("model ids resolve to configured display names in the header", async () => {
  const stats = await makeWindowStats();
  const mapped = withModelDisplayNames(stats, [{ id: "deepseek-v4.1-flash", name: "1214", provider: "spark-ds41f" }]);
  assert.equal(mapped.topModels[0]?.name, "1214");
  const text = renderHeaderCard({ theme, stats: mapped, width: 120 }).map(plain).join("\n");
  assert.match(text, /Model Health\s+1214 · Last 30 Days/);
  assert.doesNotMatch(text, /deepseek-v4\.1-flash/);
  // Unknown ids keep the raw name.
  const untouched = withModelDisplayNames(stats, [{ id: "other-model", name: "Other" }]);
  assert.equal(untouched.topModels[0]?.name, "deepseek-v4.1-flash");
});

test("createWrappedHeader renders the card component", async () => {
  const stats = await makeWindowStats();
  const component = createWrappedHeader(theme, stats);
  const lines = component.render(120).map(plain);
  assert.equal(lines.length, 2 + HEADER_CONTENT_ROWS);
  assert.match(lines.join("\n"), /Model Health/);
  component.invalidate();
  component.dispose();
});
