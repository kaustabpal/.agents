import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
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
      return { shortCircuit: true, url: "data:text/javascript,export const VERSION = '1.12.0';" };
    }
    if (name.startsWith(".") && name.endsWith(".js") && ctx.parentURL?.endsWith(".ts")) {
      return next(name.replace(/\.js$/, ".ts"), ctx);
    }
    return next(name, ctx);
  },
});

const {
  analyzePiSessions,
  aggregateSessionDigests,
  loadCachedSnapshot,
  loadSessionDigests,
} = await import("../extensions/wrapped-header/analyzer.ts");
const {
  createWrappedHeader,
  formatLatency,
  formatDuration,
  renderHeaderCard,
  withModelDisplayNames,
  HEADER_CONTENT_ROWS,
} = await import("../extensions/wrapped-header/header.ts");
const { default: wrappedHeader } = await import("../extensions/wrapped-header/index.ts");
hooks.deregister();

const theme = {
  fg: (_c, text) => text,
  bg: (_c, text) => text,
  bold: (text) => text,
};

function makeSessionJsonl(opts) {
  const callId = opts.toolCallId ?? `call-${opts.id}`;
  const lines = [
    JSON.stringify({ type: "session", version: 3, id: opts.id, timestamp: opts.startIso, cwd: opts.cwd }),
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
        ...(opts.stopReason ? { stopReason: opts.stopReason } : {}),
        timestamp: Date.parse(opts.turnIso),
        usage: opts.usage ?? {
          input: 1000,
          output: 500,
          cacheRead: 8500,
          cacheWrite: 0,
          totalTokens: 10000,
          cost: { total: 0.05 },
        },
        content: [
          { type: "thinking", thinking: "analyzing" },
          { type: "toolCall", id: callId, name: "bash", arguments: { command: "ls" } },
        ],
      },
    }),
  ];
  if (opts.toolError) {
    lines.push(
      JSON.stringify({
        type: "message",
        timestamp: opts.turnIso,
        message: {
          role: "toolResult",
          toolCallId: callId,
          toolName: "bash",
          content: [{ type: "text", text: "command failed" }],
          isError: true,
          timestamp: Date.parse(opts.turnIso),
        },
      }),
    );
  } else if (opts.toolOutputWithLiteralErrorString) {
    lines.push(
      JSON.stringify({
        type: "message",
        timestamp: opts.turnIso,
        message: {
          role: "toolResult",
          toolCallId: callId,
          toolName: "read",
          content: [{ type: "text", text: 'if (line.includes(\'"isError":true\')) return;' }],
          isError: false,
          timestamp: Date.parse(opts.turnIso),
        },
      }),
    );
  }
  if (opts.compaction) {
    lines.push(JSON.stringify({ type: "compaction", timestamp: opts.turnIso }));
  }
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
        startIso: recentStart,
        turnIso: recentTurn,
      }),
    );
    const oldPath = join(root, "2025-old.jsonl");
    writeFileSync(
      oldPath,
      makeSessionJsonl({
        id: "old",
        cwd: "/Users/dev/Developer/eko",
        startIso: oldStart,
        turnIso: oldTurn,
      }),
    );
    const oldDate = new Date(now - 60 * 86_400_000);
    utimesSync(oldPath, oldDate, oldDate);

    return await analyzePiSessions({
      sessionsDir: root,
      cachePath: join(root, "cache.json"),
      windowDays: 30,
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("rolling 30-day window scopes sessions, prunes old files by mtime, and keeps latency samples", async () => {
  const stats = await makeWindowStats();
  assert.equal(stats.sessions, 1);
  assert.equal(stats.scopeLabel, "Last 30 Days");
  assert.equal(stats.year, null);
  assert.ok(stats.availableYears.includes(2025), "old file year inferred without parsing");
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

test("warm cache scan skips rewriting disk when nothing changed", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-dirty-"));
  const cachePath = join(root, "cache.json");
  const now = Date.now();
  const start = new Date(now - 3600_000).toISOString();
  const turn = new Date(now - 3500_000).toISOString();
  try {
    writeFileSync(
      join(root, "s1.jsonl"),
      makeSessionJsonl({ id: "s1", cwd: "/Users/dev/app", startIso: start, turnIso: turn }),
    );
    const first = await loadSessionDigests({ sessionsDir: root, cachePath, windowDays: 30 });
    assert.equal(first.changed, true);
    const firstMtime = statSync(cachePath).mtimeMs;

    // Wait a tick to ensure any rewrite would bump mtime
    await new Promise((r) => setTimeout(r, 20));
    const second = await loadSessionDigests({ sessionsDir: root, cachePath, windowDays: 30 });
    assert.equal(second.changed, false);
    assert.equal(statSync(cachePath).mtimeMs, firstMtime, "cache file not rewritten on clean hit");

    const cachedSnap = loadCachedSnapshot({ cachePath });
    assert.ok(cachedSnap);
    assert.equal(cachedSnap.digests.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("single card stays framed with heavy rails, exact height, and within width across breakpoints", async () => {
  const stats = await makeWindowStats();
  for (const width of [28, 44, 60, 84, 100, 120, 150]) {
    const lines = renderHeaderCard({ theme, stats, width });
    assert.equal(lines.length, 2 + HEADER_CONTENT_ROWS, `fixed height at width ${width}`);
    for (const line of lines) {
      assert.equal(Array.from(plain(line)).length, width, `exact width ${width}: ${plain(line)}`);
    }
    assert.match(plain(lines[0]), /^┏━.*━┓$/);
    assert.match(plain(lines[1]), /^┃ .* ┃$/);
    assert.match(plain(lines[lines.length - 1]), /^┗━+┛$/);
  }
  assert.equal(renderHeaderCard({ theme, stats, width: 20 }).length, 0);
  assert.equal(renderHeaderCard({ theme, stats, width: 27 }).length, 0);
});

test("responsive 3-column wide and 2-column standard layouts render clean hierarchy and semantics", async () => {
  const stats = await makeWindowStats();

  // Wide (120 cols): 3-column layout with breathing row between KPI rows
  const wideLines = renderHeaderCard({ theme, stats, width: 120 }).map(plain);
  const wideText = wideLines.join("\n");
  assert.match(wideText, /Model Health\s+All Models · Last 30 Days/);
  assert.match(wideText, /97\.3%|89\.5%/);
  assert.match(wideText, /111\.1 tok\/s throughput/);
  assert.match(wideText, /5s generation/);
  assert.match(wideText, /10\.0k total tokens/);
  assert.match(wideText, /4\.5s p95 latency/);
  assert.match(wideText, /0 tool errors/);
  assert.match(wideText, /100\.0% success · 0 compactions/);
  assert.equal(wideLines[4].replace(/[┃\s]/g, ""), "", "blank breathing row between KPI rows");

  // Standard (80 cols): 2-column layout with totals on header row
  const midLines = renderHeaderCard({ theme, stats, width: 80 }).map(plain);
  assert.match(midLines[1], /5s gen · 10\.0k tok/);
  assert.equal(midLines[4].replace(/[┃\s]/g, ""), "", "blank breathing row at 80 cols");

  // Narrow (60 cols): compact subtitles avoid truncation ellipsis
  const narrowLines = renderHeaderCard({ theme, stats, width: 60 }).map(plain);
  assert.doesNotMatch(narrowLines.slice(2, 7).join("\n"), /…/, "no truncated stat subtitles at 60 cols");

  // Projects row is last before bottom border with divider directly above
  const projectsRow = wideLines.findIndex((l) => l.includes("Top Projects"));
  assert.equal(projectsRow, wideLines.length - 2);
  assert.match(wideLines[projectsRow], /◆ caliper_web/);
  assert.match(wideLines[projectsRow - 1].replace(/[┃\s]/g, ""), /^─+$/);

  // Semantic health tones & calm project text
  const colors = [];
  const recordedTheme = {
    ...theme,
    fg: (color, text) => {
      colors.push([color, text]);
      return text;
    },
  };
  renderHeaderCard({ theme: recordedTheme, stats, width: 120 });
  assert.ok(colors.some(([color, text]) => color === "toolDiffAdded" && text.includes("89.5%")), "healthy cache hit uses toolDiffAdded");
  assert.ok(colors.some(([color, text]) => color === "text" && text.includes("10.0k")), "volume counters use neutral text");
  assert.ok(colors.some(([color, text]) => color === "accent" && text === "◆"), "top project glyph uses accent");
  assert.ok(colors.some(([color, text]) => color === "text" && text === "caliper_web"), "top project name stays calm text");

  // Degraded stats flip to error tone + pluralization + long latency formatting
  const degraded = {
    ...stats,
    cacheHitRate: 22.0,
    p95TurnMs: 97_100,
    maxTurnMs: 1_016_900,
    toolErrorsTotal: 1,
    toolSuccessRate: 85.0,
    compactions: 1,
  };
  const degradedColors = [];
  const degradedText = renderHeaderCard({
    theme: { ...theme, fg: (c, t) => (degradedColors.push([c, t]), t) },
    stats: degraded,
    width: 120,
  }).map(plain).join("\n");
  assert.match(degradedText, /1m 37s p95 latency/);
  assert.match(degradedText, /max 16m 57s/);
  assert.match(degradedText, /1 tool error\b/);
  assert.match(degradedText, /1 compaction\b/);
  assert.ok(degradedColors.some(([c, t]) => c === "error" && t.includes("22.0%")));
  assert.ok(degradedColors.some(([c, t]) => c === "error" && t.includes("1m 37s")));
  assert.ok(degradedColors.some(([c, t]) => c === "error" && t === "1"));

  assert.equal(formatLatency(4500), "4.5s");
  assert.equal(formatLatency(97_100), "1m 37s");
  assert.equal(formatLatency(1_016_900), "16m 57s");
  assert.equal(formatLatency(3_660_000), "1h 1m");
  assert.equal(formatDuration(24 * 3600_000 + 18 * 60_000), "24h 18m (1d 0h)");
  assert.equal(formatDuration(47 * 3600_000 + 59 * 60_000), "47h 59m (1d 23h)");
  assert.equal(formatDuration(2 * 3600_000 + 5 * 60_000), "2h 5m");

  // Top Projects capped at 5
  const manyProjects = {
    ...stats,
    topProjects: ["p1", "p2", "p3", "p4", "p5", "p6"].map((name, i) => ({
      name, cwd: "/tmp", sessions: 1, turns: 1, tokens: 100 - i * 10,
    })),
  };
  const cappedProjectsRow = renderHeaderCard({ theme, stats: manyProjects, width: 120 })
    .map(plain)
    .find((l) => l.includes("Top Projects"));
  assert.equal((cappedProjectsRow.match(/◆/g) ?? []).length, 5);
  assert.doesNotMatch(cappedProjectsRow, /p6/);

  const empty = renderHeaderCard({ theme, stats: { ...stats, sessions: 0 }, width: 120 });
  assert.equal(empty.length, 2 + HEADER_CONTENT_ROWS);
  assert.match(empty.map(plain).join("\n"), /No Pi sessions found for Last 30 Days\./);
});

test("model health scopes tool errors, success rate, and compactions per model without false positives", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-model-"));
  const now = Date.now();
  const start = new Date(now - 2 * 86_400_000).toISOString();
  const turn = new Date(now - 2 * 86_400_000 + 120_000).toISOString();
  try {
    // Another model with a tool error and compaction
    writeFileSync(
      join(root, "vision.jsonl"),
      makeSessionJsonl({
        id: "vision",
        cwd: "/Users/dev/Developer/caliper_web",
        startIso: start,
        turnIso: turn,
        model: "deepseek-v4-flash-vision-exp",
        durationMs: 20000,
        toolError: true,
        compaction: true,
        usage: { input: 1000, output: 2000, cacheRead: 4997000, cacheWrite: 0, totalTokens: 5000000 },
      }),
    );
    // Active model with zero real errors, but stdout containing literal '"isError":true'
    writeFileSync(
      join(root, "deepseek.jsonl"),
      makeSessionJsonl({
        id: "deepseek",
        cwd: "/Users/dev/Developer/caliper_web",
        startIso: start,
        turnIso: turn,
        toolOutputWithLiteralErrorString: true,
      }),
    );
    // Alias of active model with zero errors
    writeFileSync(
      join(root, "alias.jsonl"),
      makeSessionJsonl({
        id: "alias",
        cwd: "/Users/dev/Developer/eko",
        startIso: start,
        turnIso: turn,
        model: "DeepSeek-V4.1-Flash-1214",
        usage: { input: 1000, output: 1000, cacheRead: 17000, cacheWrite: 0, totalTokens: 19000 },
      }),
    );

    const snapshot = await loadSessionDigests({ sessionsDir: root, cachePath: join(root, "cache.json"), windowDays: 30 });
    const stats = aggregateSessionDigests(snapshot, { windowDays: 30, modelFilter: "deepseek-v4.1-flash" });

    assert.equal(stats.toolErrorsTotal, 1, "global error count includes vision model");
    assert.equal(stats.compactions, 1, "global compactions includes vision model");

    assert.ok(stats.modelHealth, "model health scoped to active model");
    assert.equal(stats.modelHealth.modelName, "deepseek-v4.1-flash");
    assert.equal(stats.modelHealth.sessions, 2);
    assert.equal(stats.modelHealth.turns, 2, "alias model included");
    assert.equal(stats.modelHealth.toolCallsTotal, 2);
    assert.equal(stats.modelHealth.toolErrorsTotal, 0, "vision model errors do not leak and literal stdout string ignored");
    assert.equal(stats.modelHealth.toolSuccessRate, 100);
    assert.equal(stats.modelHealth.compactions, 0, "vision model compactions do not leak");

    const mapped = withModelDisplayNames(stats, [{ id: "deepseek-v4.1-flash", name: "1214", provider: "spark-ds41f" }]);
    const text = renderHeaderCard({ theme, stats: mapped, width: 120 }).map(plain).join("\n");
    assert.match(text, /Model Health\s+1214 · Last 30 Days/);
    assert.match(text, /0 tool errors/);
    assert.match(text, /100\.0% success · 0 compactions/);
    assert.match(text, /29\.0k total tokens/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("aborted and errored turns are excluded from generation time and latency", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-failed-"));
  const cachePath = join(root, "cache.json");
  const now = Date.now();
  const startIso = new Date(now - 3600_000).toISOString();
  const okIso = new Date(now - 3500_000).toISOString();
  const failIso = new Date(now - 3400_000).toISOString();
  try {
    const base = makeSessionJsonl({
      id: "mixed",
      cwd: "/Users/dev/app",
      startIso,
      turnIso: okIso,
      durationMs: 4500,
    });
    const aborted = JSON.stringify({
      type: "message",
      timestamp: failIso,
      message: {
        role: "assistant",
        model: "deepseek-v4.1-flash",
        provider: "spark-ds41f",
        stopReason: "aborted",
        durationMs: 90000,
        timestamp: Date.parse(failIso),
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 },
        content: [],
      },
    });
    writeFileSync(join(root, "mixed.jsonl"), `${base}${aborted}\n`);

    const snapshot = await loadSessionDigests({ sessionsDir: root, cachePath, windowDays: 30 });
    const stats = aggregateSessionDigests(snapshot, { windowDays: 30, modelFilter: "deepseek-v4.1-flash" });
    assert.equal(stats.generationMs, 4500);
    assert.equal(stats.avgTurnMs, 4500);
    assert.equal(stats.medianTurnMs, 4500);
    assert.equal(stats.p95TurnMs, 4500);
    assert.equal(stats.maxTurnMs, 4500);
    assert.ok(stats.modelHealth);
    assert.equal(stats.modelHealth.generationMs, 4500);
    assert.ok(Math.abs(stats.modelHealth.avgTps - 500 / 4.5) < 1e-9);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("model health recency-weights cache hit, throughput, latency, and tool success", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-recency-"));
  const cachePath = join(root, "cache.json");
  const now = Date.now();
  const oldStartIso = new Date(now - 20 * 86_400_000).toISOString();
  const oldTurnIso = new Date(now - 20 * 86_400_000 + 60_000).toISOString();
  const newStartIso = new Date(now - 60_000).toISOString();
  const newTurnIso = new Date(now - 30_000).toISOString();
  try {
    writeFileSync(
      join(root, "old.jsonl"),
      makeSessionJsonl({
        id: "old",
        cwd: "/Users/dev/app",
        startIso: oldStartIso,
        turnIso: oldTurnIso,
        model: "model-alpha",
        durationMs: 10000,
        toolError: true,
        usage: { input: 9000, output: 100, cacheRead: 1000, cacheWrite: 0, totalTokens: 10100 },
      }),
    );
    writeFileSync(
      join(root, "new.jsonl"),
      makeSessionJsonl({
        id: "new",
        cwd: "/Users/dev/app",
        startIso: newStartIso,
        turnIso: newTurnIso,
        model: "model-alpha",
        durationMs: 5000,
        usage: { input: 1000, output: 1000, cacheRead: 9000, cacheWrite: 0, totalTokens: 11000 },
      }),
    );

    const snapshot = await loadSessionDigests({ sessionsDir: root, cachePath, windowDays: 30 });
    const stats = aggregateSessionDigests(snapshot, { windowDays: 30, modelFilter: "model-alpha" });
    const mh = stats.modelHealth;
    assert.ok(mh);
    const wOld = Math.pow(0.5, 20 / 7);
    const expectedHit = ((wOld * 1000 + 9000) / (wOld * 10000 + 10000)) * 100;
    assert.ok(Math.abs(mh.cacheHitRate - expectedHit) < 0.1, `cache hit ${mh.cacheHitRate}`);
    const expectedTps = (wOld * 100 + 1000) / ((wOld * 10000 + 5000) / 1000);
    assert.ok(Math.abs(mh.avgTps - expectedTps) < 0.5, `tps ${mh.avgTps} vs ${expectedTps}`);
    const expectedAvgTurnMs = (wOld * 10000 + 5000) / (wOld + 1);
    assert.ok(Math.abs(mh.avgTurnMs - expectedAvgTurnMs) < 50);
    assert.equal(mh.medianTurnMs, 5000);
    assert.equal(mh.p95TurnMs, 10000);
    assert.equal(mh.maxTurnMs, 10000);
    const expectedSuccessRate = (1 / (wOld + 1)) * 100;
    assert.ok(Math.abs(mh.toolSuccessRate - expectedSuccessRate) < 0.5, `success ${mh.toolSuccessRate}`);
    const text = renderHeaderCard({ theme, stats, width: 120 }).map(plain).join("\n");
    assert.match(text, new RegExp(`${expectedTps.toFixed(1)} tok/s throughput`));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("createWrappedHeader memoizes render output and invalidates on update or invalidate", async () => {
  const stats = await makeWindowStats();
  const component = createWrappedHeader(theme, stats);
  const first = component.render(120);
  const second = component.render(120);
  assert.equal(first, second, "same array identity returned on repeated render at same width");

  const resized = component.render(80);
  assert.notEqual(resized, first);
  assert.equal(resized, component.render(80));

  component.invalidate();
  const afterInvalidate = component.render(80);
  assert.notEqual(afterInvalidate, resized);

  const updatedStats = withModelDisplayNames(stats, [{ id: "deepseek-v4.1-flash", name: "1214" }]);
  component.update(updatedStats);
  const afterUpdate = component.render(120);
  assert.match(afterUpdate.map(plain).join("\n"), /All Models · Last 30 Days/);
  component.dispose();
});

test("extension updates mounted header live on model_select", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-ext-"));
  const prevDir = process.env.PI_CODING_AGENT_DIR;
  const sessionsDir = join(root, "sessions");
  const now = Date.now();
  const start = new Date(now - 3600_000).toISOString();
  const turn = new Date(now - 3500_000).toISOString();
  try {
    process.env.PI_CODING_AGENT_DIR = root;
    const { mkdirSync } = await import("node:fs");
    mkdirSync(sessionsDir, { recursive: true });
    writeFileSync(
      join(sessionsDir, "m1.jsonl"),
      makeSessionJsonl({ id: "m1", cwd: "/Users/dev/a", startIso: start, turnIso: turn, model: "model-alpha" }),
    );
    writeFileSync(
      join(sessionsDir, "m2.jsonl"),
      makeSessionJsonl({
        id: "m2",
        cwd: "/Users/dev/b",
        startIso: start,
        turnIso: turn,
        model: "model-beta",
        toolError: true,
      }),
    );

    const handlers = new Map();
    const pi = { on: (event, fn) => handlers.set(event, fn) };
    wrappedHeader(pi);

    let mounted = null;
    let renderRequests = 0;
    const tui = { requestRender: () => { renderRequests++; } };
    const ctx = {
      hasUI: true,
      model: { id: "model-alpha" },
      modelRegistry: { getAll: () => [{ id: "model-alpha", name: "Alpha" }, { id: "model-beta", name: "Beta" }] },
      ui: {
        setHeader: (factory) => {
          mounted = factory(tui, theme);
        },
      },
    };

    handlers.get("session_start")({ type: "session_start" }, ctx);
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(mounted, "header mounted asynchronously on cold start");
    assert.match(mounted.render(120).map(plain).join("\n"), /Model Health\s+Alpha/);
    assert.match(mounted.render(120).map(plain).join("\n"), /0 tool errors/);

    handlers.get("model_select")({ type: "model_select", model: { id: "model-beta" } }, ctx);
    assert.ok(renderRequests >= 1, "requested TUI re-render on model switch");
    assert.match(mounted.render(120).map(plain).join("\n"), /Model Health\s+Beta/);
    assert.match(mounted.render(120).map(plain).join("\n"), /1 tool error\b/);
  } finally {
    if (prevDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = prevDir;
    rmSync(root, { recursive: true, force: true });
  }
});
