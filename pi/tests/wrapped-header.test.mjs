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
        model: opts.model ?? "deepseek-v4.1-flash",
        provider: opts.provider ?? "spark-ds41f",
        thinkingLevel: "high",
        durationMs: opts.durationMs ?? 4500,
        timestamp: Date.parse(opts.turnIso),
        usage: opts.usage ?? { input: 1000, output: 500, cacheRead: 8500, cacheWrite: 0, totalTokens: 10000, cost: { total: 0.05 } },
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

test("rolling 30-day window scopes sessions and keeps latency samples", async () => {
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
  assert.equal(stats.medianTurnMs, 4500);
  assert.equal(stats.p95TurnMs, 4500);
  assert.equal(stats.maxTurnMs, 4500);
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

test("card shows inference health, projects between divider, and condensed totals", async () => {
  const stats = await makeWindowStats();
  const lines = renderHeaderCard({ theme, stats, width: 120 }).map(plain);
  const text = lines.join("\n");

  assert.match(text, /Model Health/);
  assert.match(text, /deepseek-v4\.1-flash · Last 30 Days/);
  assert.match(text, /cache hit/);
  assert.match(text, /89\.5%/);
  assert.match(text, /8\.5k cached · 9\.5k prompt/);
  assert.match(text, /throughput/);
  assert.match(text, /111\.1 tok\/s/);
  assert.match(text, /4\.5s avg turn · 1 turn/);
  assert.match(text, /p95 latency/);
  assert.match(text, /4\.5s p95 latency/);
  assert.match(text, /median 4\.5s · max 4\.5s/);
  assert.match(text, /0 tool errors/);
  assert.match(text, /100\.0% success · 0 compactions/);
  const metaRow = lines.find((l) => l.includes("total tokens"));
  assert.ok(metaRow, "meta row rendered");
  assert.match(metaRow, /5s generation time/);
  assert.match(metaRow, /10\.0k total tokens/);
  const throughputRow = lines.find((l) => l.includes("throughput"));
  assert.ok(throughputRow, "throughput row rendered");
  assert.equal(
    metaRow.indexOf("10.0k total tokens"),
    throughputRow.indexOf("111.1 tok/s throughput"),
    "second meta cell aligns with the right stat column",
  );

  // Input/output token boxes and thinking line are gone, along with the old bottom section.
  assert.doesNotMatch(text, /input tokens|output tokens|Thinking/);
  assert.doesNotMatch(text, /500 output · 89\.5% cached/);
  assert.doesNotMatch(text, /Coding Rhythm|Weekdays|Longest streak|Busiest day/);
  assert.doesNotMatch(text, /Calendar|Activity months/);
  assert.doesNotMatch(text, /\/wrapped|full animated deck/);
  assert.doesNotMatch(text, /MARATHON SESSION/);
  assert.ok(!text.includes(stats.archetype.title));
  assert.ok(!text.includes(stats.archetype.tagline));

  // Projects row is the final content line, separated above by a divider.
  const projectsRow = lines.findIndex((l) => l.includes("Top Projects"));
  assert.equal(projectsRow, lines.length - 2, "projects row is last before the bottom border");
  assert.match(lines[projectsRow], /◆ caliper_web/);
  const stripEdges = (l) => l.replace(/[│\s]/g, "");
  assert.match(stripEdges(lines[projectsRow - 1]), /^─+$/, "divider above Top Projects");
  assert.match(plain(lines[projectsRow + 1]), /^┗━+┛$/, "bottom border directly below projects");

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
  assert.ok(colors.some(([color, line]) => color === "warning" && line.includes("89.5%")), "stat values use gold");
  assert.ok(colors.some(([color, line]) => color === "accent" && line.includes("Model Health")), "header title stays accent");

  // Top Projects is capped at 5 even when more fit the width.
  const manyProjects = {
    ...stats,
    topProjects: ["p1", "p2", "p3", "p4", "p5", "p6"].map((name, i) => ({
      name, cwd: "/tmp", sessions: 1, turns: 1, tokens: 100 - i * 10, activeMs: 1000,
    })),
  };
  const cappedProjectsRow = renderHeaderCard({ theme, stats: manyProjects, width: 120 }).map(plain)
    .find((l) => l.includes("Top Projects"));
  assert.ok(cappedProjectsRow, "projects row rendered");
  assert.equal((cappedProjectsRow.match(/◆/g) ?? []).length, 5, "at most 5 projects");
  assert.doesNotMatch(cappedProjectsRow, /p6/);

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
  const untouched = withModelDisplayNames(stats, [{ id: "other-model", name: "Other" }]);
  assert.equal(untouched.topModels[0]?.name, "deepseek-v4.1-flash");
});

test("model health can be scoped to the active model with display name", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-model-"));
  const now = Date.now();
  const start = new Date(now - 2 * 86_400_000).toISOString();
  const turn = new Date(now - 2 * 86_400_000 + 120_000).toISOString();
  try {
    writeFileSync(join(root, "vision.jsonl"), makeSessionJsonl({
      id: "vision", cwd: "/Users/dev/Developer/caliper_web", title: "Vision", startIso: start, turnIso: turn,
      model: "deepseek-v4-flash-vision-exp", provider: "caliper", durationMs: 20000,
      usage: { input: 1000, output: 2000, cacheRead: 4997000, cacheWrite: 0, totalTokens: 5000000, cost: { total: 0 } },
    }));
    writeFileSync(join(root, "deepseek.jsonl"), makeSessionJsonl({
      id: "deepseek", cwd: "/Users/dev/Developer/caliper_web", title: "Deepseek", startIso: start, turnIso: turn,
    }));
    writeFileSync(join(root, "alias.jsonl"), makeSessionJsonl({
      id: "alias", cwd: "/Users/dev/Developer/eko", title: "Alias", startIso: start, turnIso: turn,
      model: "DeepSeek-V4.1-Flash-1214", provider: "caliper",
      usage: { input: 1000, output: 1000, cacheRead: 17000, cacheWrite: 0, totalTokens: 19000, cost: { total: 0 } },
    }));
    const stats = await analyzePiSessions({
      sessionsDir: root, cachePath: join(root, "cache.json"), windowDays: 30,
      modelFilter: "deepseek-v4.1-flash",
    });
    assert.equal(stats.topModels[0]?.name, "deepseek-v4-flash-vision-exp", "global ranking unchanged");
    assert.ok(stats.modelHealth, "model health scoped to active model");
    assert.equal(stats.modelHealth.modelName, "deepseek-v4.1-flash");
    assert.equal(stats.modelHealth.turns, 2, "alias model included");
    assert.equal(stats.modelHealth.totalTokens, 29000);
    assert.equal(stats.modelHealth.outputTokens, 1500);
    assert.equal(stats.modelHealth.cacheReadTokens, 25500);
    assert.ok(Math.abs(stats.modelHealth.cacheHitRate - 92.7) < 0.1);
    assert.equal(stats.modelHealth.generationMs, 9000);
    assert.ok(Math.abs(stats.modelHealth.avgTps - 166.7) < 0.1);
    assert.equal(stats.modelHealth.p95TurnMs, 4500);

    const mapped = withModelDisplayNames(stats, [{ id: "deepseek-v4.1-flash", name: "1214", provider: "spark-ds41f" }]);
    assert.equal(mapped.modelHealth?.modelName, "1214");
    const text = renderHeaderCard({ theme, stats: mapped, width: 120 }).map(plain).join("\n");
    assert.match(text, /Model Health\s+1214 · Last 30 Days/);
    assert.doesNotMatch(text, /deepseek-v4-flash-vision-exp/);
    assert.match(text, /92\.7%/);
    assert.match(text, /166\.7 tok\/s/);
    assert.match(text, /9s generation time/);
    assert.match(text, /29\.0k total tokens/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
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
