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
const { renderShaderCanvas, shaderRule, shimmerText } = await import("../extensions/wrapped/shaders.ts");
const { buildFallbackStory, parseStoryJson } = await import("../extensions/wrapped/story.ts");
const { buildShareCard, renderSlide, SLIDE_COUNT, SLIDE_SHADERS } = await import("../extensions/wrapped/slides.ts");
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
    message: {
      role: "user",
      content: [{ type: "text", text: opts.prompt ?? "please fix this bug and refactor?" }],
      timestamp: Date.parse(opts.startIso),
    },
  }));
  lines.push(JSON.stringify({
    type: "message",
    timestamp: opts.turnIso,
    message: {
      role: "assistant",
      model: opts.model ?? "deepseek-v4.1-flash",
      thinkingLevel: "high",
      durationMs: 4500,
      timestamp: Date.parse(opts.turnIso),
      usage: { input: 1000, output: 500, cacheRead: 8500, cacheWrite: 0, totalTokens: 10000, cost: { total: 0.05 } },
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
  return lines.join("\n") + "\n";
}

test("extracts behavioral habit signals, renders all 6 shader story cards without width overflow", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-test-"));
  const cachePath = join(root, "cache.json");
  try {
    writeFileSync(join(root, "s1.jsonl"), makeSessionJsonl({
      id: "s1",
      cwd: "/Users/dev/Developer/caliper_web",
      title: "Refactor tokenizer figure",
      startIso: "2026-12-20T18:00:00.000Z",
      turnIso: "2026-12-20T18:02:00.000Z",
      prompt: "please audit and fix the tokenizer bug?",
    }));
    writeFileSync(join(root, "s2.jsonl"), makeSessionJsonl({
      id: "s2",
      cwd: "/Users/dev/Developer/eko",
      title: "Fix audio pipeline",
      startIso: "2026-12-21T18:10:00.000Z",
      turnIso: "2026-12-21T18:12:00.000Z",
      prompt: "nope revert that change",
      toolError: true,
    }));

    const stats = await analyzePiSessions({ sessionsDir: root, cachePath, year: 2026 });
    assert.equal(stats.sessions, 2);
    assert.equal(stats.habits.politenessCount, 1);
    assert.equal(stats.habits.fixMentions, 1);
    assert.equal(stats.habits.revertMentions, 1);
    assert.equal(stats.habits.refactorMentions, 1);
    assert.equal(stats.habits.questionRatio, 50);

    const story = buildFallbackStory(stats);
    for (const w of [58, 84, 120]) {
      for (let i = 0; i < SLIDE_COUNT; i++) {
        const lines = renderSlide({
          index: i,
          stats,
          state: { status: "ready", story },
          theme,
          width: w,
          bodyHeight: 20,
          timeSec: 1.5,
          wipeProgress: 0.6,
          revealProgress: 1,
        });
        assert.ok(lines.length > 4, `slide ${i} at width ${w}`);
        for (const l of lines) {
          assert.ok(Array.from(plain(l)).length <= w, `slide ${i} overflow at ${w}: ${plain(l)}`);
        }
      }
    }

    const card = buildShareCard(stats, story);
    assert.match(card, /PI WRAPPED · 2026/);
    assert.match(card, /Archetype:/);
    assert.match(card, /Fun Facts:/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("all 6 procedural shaders emit exact width half-block frames with 24-bit RGB", () => {
  for (const kind of SLIDE_SHADERS) {
    const frame = renderShaderCanvas(kind, 40, 4, 2.25, 0.5);
    assert.equal(frame.length, 4);
    for (const row of frame) {
      assert.equal(Array.from(plain(row)).length, 40);
      assert.match(row, /\x1b\[38;2;\d+;\d+;\d+;48;2;\d+;\d+;\d+m▀/);
    }
    const rule = shaderRule(40, 2.25, kind);
    assert.equal(Array.from(plain(rule)).length, 40);
  }
  const shimmer = shimmerText("MIDNIGHT ARCHITECT", 1.2);
  assert.equal(plain(shimmer), "MIDNIGHT ARCHITECT");
  assert.match(shimmer, /\x1b\[38;2;\d+;\d+;\d+m/);
});

test("parseStoryJson handles fenced JSON and falls back cleanly on missing fields", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-story-"));
  try {
    writeFileSync(join(root, "s1.jsonl"), makeSessionJsonl({
      id: "s1",
      cwd: "/Users/dev/Developer/caliper_web",
      title: "Build shader deck",
      startIso: "2026-12-20T18:00:00.000Z",
      turnIso: "2026-12-20T18:02:00.000Z",
    }));
    const stats = await analyzePiSessions({ sessionsDir: root, cachePath: join(root, "c.json"), year: 2026 });
    const fb = buildFallbackStory(stats);
    const parsed = parseStoryJson(
      '```json\n{"headline":"Nocturnal Shader Craft","archetypeTitle":"Phosphor Alchemist","funFacts":[{"label":"Night Shift","fact":"You code when the city sleeps."}]}\n```',
      fb,
    );
    assert.equal(parsed.headline, "Nocturnal Shader Craft");
    assert.equal(parsed.archetypeTitle, "Phosphor Alchemist");
    assert.equal(parsed.funFacts[0].label, "Night Shift");
    assert.equal(parsed.closingManifesto, fb.closingManifesto);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("computeLongestStreak, deriveProjectName, and parseWrappedArgs work", () => {
  assert.equal(computeLongestStreak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-10"]).length, 3);
  assert.equal(deriveProjectName("/Users/dev/Developer/caliper_web/content/posts", "/tmp/x.jsonl"), "caliper_web/posts");
  assert.deepEqual(parseWrappedArgs("2026 --no-ai"), { year: 2026, noAi: true, fresh: false });
  assert.deepEqual(parseWrappedArgs("all --fresh"), { year: null, noAi: false, fresh: true });
});
