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
      const mock = `
        import { stripVTControlCharacters } from "node:util";
        export function stripTerminalSequences(s) { return stripVTControlCharacters(s); }
        export function visibleWidth(s) { return Array.from(stripVTControlCharacters(s)).length; }
        export function truncateToWidth(s, w) {
          const p = stripVTControlCharacters(s);
          return Array.from(p).length <= w ? s : Array.from(p).slice(0, Math.max(0, w - 1)).join("") + "…";
        }
        export function wrapTextWithAnsi(s, w) {
          const p = stripVTControlCharacters(s);
          const out = [];
          for (let i = 0; i < p.length; i += Math.max(1, w)) out.push(p.slice(i, i + Math.max(1, w)));
          return out.length ? out : [""];
        }
        export function matchesKey() { return false; }
      `;
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mock) };
    }
    if (name === "@earendil-works/pi-coding-agent") {
      const mock = `export async function copyToClipboard() {}`;
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mock) };
    }
    if (name === "@earendil-works/pi-ai") {
      const mock = `export function uuidv7() { return "test-uuid"; }`;
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mock) };
    }
    if (name.startsWith(".") && name.endsWith(".js") && ctx.parentURL?.endsWith(".ts")) {
      return next(name.replace(/\.js$/, ".ts"), ctx);
    }
    return next(name, ctx);
  },
});

const { analyzePiSessions, computeLongestStreak, deriveProjectName } = await import("../extensions/wrapped/analyzer.ts");
const { buildShareCard, renderSlide, SLIDE_COUNT } = await import("../extensions/wrapped/slides.ts");
const { parseWrappedArgs } = await import("../extensions/wrapped/index.ts");
hooks.deregister();

const theme = {
  fg: (_c, text) => text,
  bg: (_c, text) => text,
  bold: (text) => text,
};

function makeSessionJsonl(opts) {
  const lines = [
    JSON.stringify({ type: "session", version: 3, id: opts.id, timestamp: opts.startIso, cwd: opts.cwd }),
  ];
  if (opts.title) {
    lines.push(JSON.stringify({ type: "session_info", id: "si1", timestamp: opts.startIso, name: opts.title }));
  }
  lines.push(JSON.stringify({
    type: "message",
    timestamp: opts.startIso,
    message: { role: "user", content: [{ type: "text", text: "fix bug" }], timestamp: Date.parse(opts.startIso) },
  }));
  lines.push(JSON.stringify({
    type: "message",
    timestamp: opts.turnIso,
    message: {
      role: "assistant",
      model: opts.model ?? "deepseek-v4.1-flash",
      thinkingLevel: opts.thinkingLevel ?? "high",
      durationMs: opts.durationMs ?? 4500,
      timestamp: Date.parse(opts.turnIso),
      usage: {
        input: 1000,
        output: 500,
        cacheRead: 8500,
        cacheWrite: 0,
        totalTokens: 10000,
        cost: { total: 0.05 },
      },
      content: [
        { type: "thinking", thinking: "analyzing" },
        { type: "toolCall", name: "read", arguments: { path: "a.ts" } },
        { type: "toolCall", name: "edit", arguments: { path: "a.ts" } },
      ],
    },
  }));
  lines.push(JSON.stringify({
    type: "message",
    timestamp: opts.turnIso,
    message: { role: "toolResult", toolName: "edit", isError: Boolean(opts.toolError), content: [{ type: "text", text: "x".repeat(5000) }] },
  }));
  if (opts.compaction) {
    lines.push(JSON.stringify({ type: "compaction", timestamp: opts.turnIso, tokensBefore: 120000 }));
  }
  return lines.join("\n") + "\n";
}

test("analyzes Pi session JSONL files, caches results, and filters by year", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-test-"));
  const cachePath = join(root, "cache.json");
  try {
    writeFileSync(join(root, "s1.jsonl"), makeSessionJsonl({
      id: "s1",
      cwd: "/Users/dev/Developer/caliper_web",
      title: "Refactor tokenizer figure",
      startIso: "2026-12-20T18:00:00.000Z",
      turnIso: "2026-12-20T18:02:00.000Z",
      compaction: true,
    }));
    writeFileSync(join(root, "s2.jsonl"), makeSessionJsonl({
      id: "s2",
      cwd: "/Users/dev/Developer/eko",
      title: "Fix audio pipeline",
      startIso: "2026-12-21T18:10:00.000Z",
      turnIso: "2026-12-21T18:12:00.000Z",
      model: "gpt-6.3-astra",
      toolError: true,
    }));
    writeFileSync(join(root, "s3.jsonl"), makeSessionJsonl({
      id: "s3",
      cwd: "/Users/dev/Developer/old",
      startIso: "2025-11-05T10:00:00.000Z",
      turnIso: "2025-11-05T10:01:00.000Z",
    }));

    const stats2026 = await analyzePiSessions({ sessionsDir: root, cachePath, year: 2026 });
    assert.equal(stats2026.sessions, 2);
    assert.equal(stats2026.totalTokens, 20000);
    assert.equal(stats2026.outputTokens, 1000);
    assert.equal(stats2026.compactions, 1);
    assert.equal(stats2026.toolCallsTotal, 4);
    assert.equal(stats2026.toolErrorsTotal, 1);
    assert.equal(stats2026.toolSuccessRate, 75);
    assert.equal(stats2026.longestStreak, 2);
    assert.deepEqual(stats2026.availableYears, [2026, 2025]);
    assert.equal(stats2026.topProjects.length, 2);
    assert.equal(stats2026.recentTitles.length, 2);

    // Second run hits cache and supports "all" years
    const statsAll = await analyzePiSessions({ sessionsDir: root, cachePath, year: null });
    assert.equal(statsAll.sessions, 3);
    assert.equal(statsAll.scopeLabel, "All Time");

    // All 7 slides render cleanly at narrow and wide widths
    for (const w of [60, 88, 120]) {
      for (let i = 0; i < SLIDE_COUNT; i++) {
        const lines = renderSlide(i, stats2026, { status: "ready", text: "Paragraph one.\n\nParagraph two." }, theme, w, 18);
        assert.ok(lines.length > 0, `slide ${i} at width ${w}`);
        for (const l of lines) {
          assert.ok(Array.from(plain(l)).length <= w + 2, `slide ${i} width overflow at ${w}: ${plain(l)}`);
        }
      }
    }

    const card = buildShareCard(stats2026, "Built great things.");
    assert.match(card, /PI WRAPPED · 2026/);
    assert.match(card, /Built great things/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("computeLongestStreak handles gaps and duplicates", () => {
  const res = computeLongestStreak(["2026-12-01", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-10", "2026-12-11"]);
  assert.equal(res.length, 3);
  assert.deepEqual(res.range, ["2026-12-01", "2026-12-03"]);
});

test("deriveProjectName keeps context for nested content folders", () => {
  assert.equal(deriveProjectName("/Users/dev/Developer/caliper_web/content/posts", "/tmp/x.jsonl"), "caliper_web/posts");
  assert.equal(deriveProjectName("/Users/dev/Developer/eko", "/tmp/x.jsonl"), "eko");
});

test("parseWrappedArgs parses year, all, and flags", () => {
  assert.deepEqual(parseWrappedArgs(""), { year: undefined, noAi: false, fresh: false });
  assert.deepEqual(parseWrappedArgs("2026 --no-ai"), { year: 2026, noAi: true, fresh: false });
  assert.deepEqual(parseWrappedArgs("all --fresh"), { year: null, noAi: false, fresh: true });
  assert.equal(parseWrappedArgs("bogus").invalid, "bogus");
});
