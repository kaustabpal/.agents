import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const { buildLlmDigest } = await import("../extensions/wrapped/digest.ts");
const { renderShaderCanvas, shaderRule, shimmerText } = await import("../extensions/wrapped/shaders.ts");
const { buildFallbackStory } = await import("../extensions/wrapped/story.ts");
const { buildShareCard, renderSlide, SLIDE_COUNT, SLIDE_SHADERS } = await import("../extensions/wrapped/slides.ts");
const { buildSpreadSvg, cardPng, formatSavePath, resolveExportDir, spreadPng } = await import("../extensions/wrapped/export.ts");
const { cardGif } = await import("../extensions/wrapped/gif.ts");
const { hasFfmpeg, saveCardVideo } = await import("../extensions/wrapped/video.ts");
const { applyCard, buildCardPrompt, loadCachedCard, parseCardJson, rollCard } = await import("../extensions/wrapped/hybrid.ts");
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

test("extracts dated user prompts and renders 2-sided trading card without width overflow", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-test-"));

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

    const stats = await analyzePiSessions({ sessionsDir: root, year: 2026 });
    assert.equal(stats.sessions, 2);
    assert.equal(stats.prompts.length, 2);
    assert.equal(stats.prompts[0].calls, 2);
    assert.equal(stats.prompts[1].project, "eko");

    const story = buildFallbackStory(stats);
    assert.equal(SLIDE_COUNT, 2);
    assert.equal(story.cards.length, 2);

    for (const w of [58, 84, 120]) {
      // Loading state shows full-card centered glimmer instead of cached/fallback card
      const loadingLines = renderSlide({
        index: 0,
        stats,
        state: { status: "loading", story, modelLabel: "DeepSeek V4.1" },
        theme,
        width: w,
        bodyHeight: 24,
        timeSec: 1.5,
        wipeProgress: 1,
        revealProgress: 1,
      });
      assert.equal(loadingLines.length, 24);
      const loadingPlain = loadingLines.map(l => plain(l)).join("\n");
      assert.match(loadingPlain, /GENERATING YOUR 2026 CARD/);
      assert.doesNotMatch(loadingPlain, /Systems Logician|Systems Architect|Iterative Tinkerer/);
      for (const l of loadingLines) {
        assert.ok(Array.from(plain(l)).length <= w, `loading overflow at ${w}: ${plain(l)}`);
      }

      for (let i = 0; i < SLIDE_COUNT; i++) {
        for (const evidence of [false, true]) {
          const lines = renderSlide({
            index: i,
            stats,
            state: { status: "ready", story, evidence },
            theme,
            width: w,
            bodyHeight: 24,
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
    }

    const card = buildShareCard(stats, story);
    assert.match(card, /PI WRAPPED · 2026/);
    assert.doesNotMatch(card, /caliper_web|tokenizer|revert|eko/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("both trading card shaders emit exact width half-block frames with 24-bit RGB", () => {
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

test("computeLongestStreak and deriveProjectName work", () => {
  assert.equal(computeLongestStreak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-10"]).length, 3);
  assert.equal(deriveProjectName("/Users/dev/Developer/caliper_web/content/posts", "/tmp/x.jsonl"), "caliper_web/posts");
});

test("rollCard synthesizes 2-sided trading card from cached digest, caches by fingerprint, and exports distinct front & back PNGs", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-ai-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const opts = { sessionsDir: root, year: 2026 };

  for (const day of [3, 1, 2]) {
    const time = new Date(2026, 4, day, 11).toISOString();
    const file = join(root, day + ".jsonl");
    const session = makeSessionJsonl({
      id: String(day),
      cwd: "/dev/project" + day,
      startIso: time,
      turnIso: time,
      prompt: "I love the telescope but change the focus",
    });
    const message = (role, content) => JSON.stringify({ type: "message", timestamp: time, message: { role, content } }) + "\n";
    writeFileSync(
      file,
      session +
        message("user", "Continue!") +
        message("assistant", Array.from({ length: day + 4 }, () => ({ type: "toolCall", name: "read" }))) +
        message("user", "How does the aperture affect light?") +
        message("assistant", [{ type: "toolCall", name: "edit" }]),
    );
  }

  const stats = await analyzePiSessions(opts);
  const local = buildFallbackStory(stats);
  assert.equal(local.cards.length, 2);
  assert.equal(local.hero.personality, "Systems Logician");

  // Card prompt includes cached scrubbed user inputs + lightweight telemetry, never raw toolResult payloads
  const promptPayload = buildCardPrompt(stats, local.hero);
  assert.match(promptPayload, /telescope/);
  assert.match(promptPayload, /aperture/);
  assert.match(promptPayload, /totalTokens/);
  assert.doesNotMatch(promptPayload, /toolResult|xxxxx/);

  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = root;
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
  });

  const modelCard = {
    archetype: "Optics Engineer",
    description: "You are intellectually curious and tune every system parameter until the signal is sharp. You pair first-principles questions with fast iterative builds.",
    motif: "astrolabe",
    palette: "ultraviolet",
    art: { spread: 84, alignment: 39, contrast: 50, echo: 70 },
  };

  let calls = 0;
  const ctx = {
    model: { id: "deepseek-v4.1-flash", name: "DeepSeek V4.1", provider: "spark" },
    modelRegistry: {
      hasConfiguredAuth: () => true,
      complete: async () => {
        calls++;
        return { content: [{ type: "text", text: "```json\n" + JSON.stringify(modelCard) + "\n```" }] };
      },
    },
  };

  const signal = new AbortController().signal;
  assert.equal(loadCachedCard(stats, local, "spark", "deepseek-v4.1-flash", "DeepSeek V4.1"), null);

  const ai = await rollCard(ctx, stats, local, signal);
  assert.equal(calls, 1);
  assert.equal(ai.hero.aiGenerated, true);
  assert.equal(ai.hero.personality, "Optics Engineer");
  assert.equal(ai.hero.description, modelCard.description);
  assert.equal(ai.hero.motif, "astrolabe");
  assert.equal(ai.hero.palette, "ultraviolet");

  // Instant synchronous cache hit on repeat run
  const cached = loadCachedCard(stats, local, "spark", "deepseek-v4.1-flash", "DeepSeek V4.1");
  assert.deepEqual(cached.hero, ai.hero);
  assert.deepEqual((await rollCard(ctx, stats, local, signal)).hero, ai.hero);
  assert.equal(calls, 1);

  // Remix (fresh=true) with avoidMotif/avoidPalette guarantees a fresh motif & palette even if the model repeats
  const remixed = await rollCard(ctx, stats, local, signal, true, {
    avoidMotif: ai.hero.motif,
    avoidPalette: ai.hero.palette,
    remixNonce: 1,
  });
  assert.equal(calls, 2);
  assert.notEqual(remixed.hero.motif, ai.hero.motif);
  assert.notEqual(remixed.hero.palette, ai.hero.palette);

  // Across 100 distinct user seeds, candidateMotifs and candidatePalettes cover all 12 motifs & 12 palettes
  const seenMotifs = new Set();
  const seenPalettes = new Set();
  for (let u = 1; u <= 100; u++) {
    const p = JSON.parse(buildCardPrompt(stats, { ...local.hero, seed: (u * 2654435761) >>> 0 }));
    assert.equal(p.candidateMotifs.length, 3);
    assert.equal(p.candidatePalettes.length, 3);
    for (const m of p.candidateMotifs) seenMotifs.add(m);
    for (const pal of p.candidatePalettes) seenPalettes.add(pal);
  }
  assert.equal(seenMotifs.size, 12);
  assert.equal(seenPalettes.size, 12);

  // Long engineering titles (e.g. 25-29 chars) are never truncated with "..."
  const longParsed = parseCardJson(
    JSON.stringify({ ...modelCard, archetype: "First-Principles Engineer" }),
    local,
  );
  assert.equal(longParsed.archetype, "First-Principles Engineer");
  const overlongParsed = parseCardJson(
    JSON.stringify({ ...modelCard, archetype: "Distributed Systems Architecture Specialist Extraordinaire" }),
    local,
  );
  assert.ok(overlongParsed.archetype.length <= 32);
  assert.doesNotMatch(overlongParsed.archetype, /\.\.\./);

  // Back side is pure art + border with zero @caliperdynamics or PI WRAPPED text
  const spreadSvg = buildSpreadSvg(stats, ai.hero, false);
  assert.doesNotMatch(spreadSvg, /caliperdynamics/i);

  // PNG export front, procedural back, side-by-side spread, and holographic foil GIF all render cleanly
  const frontPng = cardPng(stats, ai.hero, false);
  const backPng = cardPng(stats, ai.hero, true);
  const spread = spreadPng(stats, ai.hero);
  const gif = cardGif(stats, ai.hero);
  assert.equal(frontPng.readUInt32BE(16), 1080);
  assert.equal(frontPng.readUInt32BE(20), 1500);
  assert.equal(backPng.readUInt32BE(16), 1080);
  assert.equal(backPng.readUInt32BE(20), 1500);
  assert.equal(spread.readUInt32BE(16), 2280);
  assert.equal(spread.readUInt32BE(20), 1620);
  assert.ok(spread.length < 5 * 1024 * 1024, `spread PNG should stay under X's 5 MB cap, got ${spread.length}`);
  assert.notDeepEqual(frontPng, backPng);
  assert.equal(gif.subarray(0, 6).toString("ascii"), "GIF89a");
  assert.ok(gif.length > 50_000);

  if (hasFfmpeg()) {
    const vid = await saveCardVideo(stats, ai.hero, root);
    assert.equal(vid.format, "mp4");
    const mp4Bytes = readFileSync(vid.path);
    assert.equal(mp4Bytes.subarray(4, 8).toString("ascii"), "ftyp");
    assert.ok(mp4Bytes.length > 50_000);
  }

  // Invalid art score throws cleanly
  for (const key of ["spread", "alignment", "contrast", "echo"]) {
    for (const bad of [undefined, -1, 101, "50", null]) {
      const broken = { ...modelCard, art: { ...modelCard.art, [key]: bad } };
      assert.throws(() => applyCard(local, JSON.stringify(broken)), /Invalid score/);
    }
  }
});

test("scopes individual prompts by year and suppresses sensitive excerpts", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-years-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "cross.jsonl");
  const user = (year, content) => JSON.stringify({
    type: "message",
    message: { timestamp: new Date(year, 5, 1).getTime(), role: "user", content },
  });
  writeFileSync(file, [user(2025, "past subject"), user(2026, "api_key=privatephrase"), "{broken"].join("\n"));
  const scan = year => analyzePiSessions({ sessionsDir: root, year });
  const stats = await scan(2026);
  assert.equal(stats.prompts.length, 1);
  assert.equal(stats.prompts[0].text, "");
  assert.doesNotMatch(JSON.stringify(buildFallbackStory(stats)), /privatephrase|past subject/);
  assert.equal((await scan(null)).prompts.length, 2);
  assert.deepEqual(buildFallbackStory(await scan(2024)).cards, []);
});

test("the same abstract print repeats and a new edition changes its pixels", async () => {
  const { portrait } = await import("../extensions/wrapped/portrait.ts");
  const stats = {
    scopeLabel: "2026", year: 2026, availableYears: [2026], sessions: 1, activeDays: 1, longestStreak: 1,
    prompts: [{ ts: 1760000000000, date: "2026-10-09", project: "test", title: "", session: "abc",
      text: "How does my telescope work?", words: 5, calls: 0, followUp: false }],
  };
  const { hero } = buildFallbackStory(stats);
  assert.deepEqual(portrait(hero), portrait(buildFallbackStory(stats).hero));
  stats.prompts[0].calls++;
  const changed = buildFallbackStory(stats).hero;
  assert.notEqual(changed.edition, hero.edition);
  assert.notDeepEqual(portrait(changed), portrait(hero));
});

test("persists scrubbed session cache incrementally, prunes deleted files, handles huge lines and scope skipping", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-cache-"));
  const cachePath = join(root, "cache", "wrapped-cache.json");
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const s1Path = join(root, "2026-06-01T10-00-00Z_s1.jsonl");
  const s2Path = join(root, "2026-06-02T14-00-00Z_s2.jsonl");
  const oldPath = join(root, "2025-05-01T10-00-00Z_old.jsonl");

  const hugeToolResult = JSON.stringify({
    type: "message",
    timestamp: "2026-06-01T10:02:00.000Z",
    message: {
      role: "toolResult",
      toolName: "bash",
      content: [{ type: "text", text: "A".repeat(320 * 1024) }],
      isError: true,
      nestedCalls: [{ tool: "sub", payload: "B".repeat(4000) }],
    },
  });
  const secretUser = JSON.stringify({
    type: "message",
    timestamp: "2026-06-01T10:03:00.000Z",
    message: { role: "user", content: "use api_key=SUPER_SECRET_TOKEN_1234567890 please" },
  });
  const largeAssistant = JSON.stringify({
    type: "message",
    timestamp: "2026-06-01T10:04:00.000Z",
    message: {
      role: "assistant",
      content: [
        { type: "text", text: 'Here is code with literal {"type":"toolCall"} inside text: ' + "x".repeat(5000) },
        { type: "toolCall", name: "edit", arguments: { path: "app.ts" } },
      ],
      model: "claude-opus-4",
      usage: { input: 2000, output: 800, cacheRead: 12000, cacheWrite: 200, totalTokens: 15000 },
      stopReason: "toolUse",
      timestamp: Date.parse("2026-06-01T10:04:00.000Z"),
      durationMs: 3200,
    },
  });

  writeFileSync(
    s1Path,
    makeSessionJsonl({
      id: "s1",
      cwd: "/Users/dev/alpha",
      startIso: "2026-06-01T10:00:00.000Z",
      turnIso: "2026-06-01T10:01:00.000Z",
      prompt: "How does caching work for large JSONL streams?",
    }) + hugeToolResult + "\n" + secretUser + "\n" + largeAssistant,
  );
  writeFileSync(
    s2Path,
    makeSessionJsonl({
      id: "s2",
      cwd: "/Users/dev/beta",
      startIso: "2026-06-02T14:00:00.000Z",
      turnIso: "2026-06-02T14:01:00.000Z",
      prompt: "Keep the layout clean without adding extra borders",
    }),
  );
  writeFileSync(
    oldPath,
    makeSessionJsonl({
      id: "old",
      cwd: "/Users/dev/legacy",
      startIso: "2025-05-01T10:00:00.000Z",
      turnIso: "2025-05-01T10:01:00.000Z",
      prompt: "Old 2025 work that should be skipped when scanning 2026",
    }),
  );
  const oldDate = new Date("2025-05-01T12:00:00.000Z");
  utimesSync(oldPath, oldDate, oldDate);

  const first = await analyzePiSessions({ sessionsDir: root, cachePath, year: 2026, fresh: true });
  assert.equal(first.sessions, 2);
  assert.equal(first.prompts.length, 3);
  assert.equal(first.scan.filesParsed, 2);
  assert.equal(first.scan.filesSkippedByScope, 1);
  assert.deepEqual(first.availableYears, [2026, 2025]);
  assert.equal(first.metadata.toolCalls, 5);
  assert.equal(first.metadata.toolErrors, 1);
  assert.equal(first.metadata.assistantTurns, 3);
  assert.equal(first.metadata.tokens.total, 35000);
  assert.equal(first.metadata.generationMs, 12200);
  assert.equal(first.metadata.topModels[0].name, "deepseek-v4.1-flash");
  assert.equal(first.metadata.topModels[1].name, "claude-opus-4");

  assert.equal(statSync(cachePath).mode & 0o777, 0o600);
  const diskText = readFileSync(cachePath, "utf8");
  assert.doesNotMatch(diskText, /SUPER_SECRET_TOKEN_1234567890/);
  assert.doesNotMatch(diskText, /AAAAAAA/);

  const warm = await analyzePiSessions({ sessionsDir: root, cachePath, year: 2026 });
  assert.equal(warm.scan.filesParsed, 0);
  assert.equal(warm.scan.cacheHits, 2);
  assert.equal(warm.metadata.tokens.total, first.metadata.tokens.total);

  writeFileSync(
    s2Path,
    JSON.stringify({
      type: "message",
      timestamp: "2026-06-02T14:05:00.000Z",
      message: { role: "user", content: "Actually let us also add a compact benchmark script" },
    }) + "\n",
    { flag: "a" },
  );
  const inc = await analyzePiSessions({ sessionsDir: root, cachePath, year: 2026 });
  assert.equal(inc.scan.filesParsed, 1);
  assert.equal(inc.scan.cacheHits, 1);
  assert.equal(inc.prompts.length, 4);

  rmSync(s2Path);
  const pruned = await analyzePiSessions({ sessionsDir: root, cachePath, year: 2026 });
  assert.equal(pruned.sessions, 1);
  assert.equal(pruned.scan.filesParsed, 0);
  assert.equal(pruned.scan.cacheHits, 1);
  const prunedDisk = JSON.parse(readFileSync(cachePath, "utf8"));
  assert.equal(s2Path in prunedDisk.entries, false);
});

test("buildLlmDigest builds deterministic token-budgeted digests from cached WrappedStats", () => {
  const prompts = [];
  for (let month = 1; month <= 6; month++) {
    for (let s = 0; s < 4; s++) {
      const date = `2026-0${month}-1${s}`;
      const ts = Date.parse(`${date}T12:00:00.000Z`);
      prompts.push({
        ts,
        date,
        session: `m${month}-s${s}`,
        project: s % 2 === 0 ? "caliper" : "pi-wrapped",
        title: "",
        text: `Build feature ${s} for month ${month} with strict latency bounds`,
        words: 10,
        calls: s + 2,
        followUp: false,
      });
      prompts.push({
        ts: ts + 60_000,
        date,
        session: `m${month}-s${s}`,
        project: s % 2 === 0 ? "caliper" : "pi-wrapped",
        title: "",
        text: "yes",
        words: 1,
        calls: 1,
        followUp: true,
      });
    }
  }
  const stats = {
    scopeLabel: "2026",
    year: 2026,
    availableYears: [2026],
    sessions: 24,
    activeDays: 24,
    longestStreak: 4,
    prompts,
  };

  const full = buildLlmDigest(stats, { maxPromptChars: 10_000, maxPrompts: 100 });
  assert.equal(full.sampling.strategy, "all");
  assert.equal(full.prompts.length, 24);
  assert.ok(full.prompts.every(p => p.text !== "yes"));

  const compact = buildLlmDigest(stats, { maxPromptChars: 700, maxPrompts: 12 });
  assert.equal(compact.sampling.strategy, "stratified");
  assert.ok(compact.prompts.length <= 12);
  assert.ok(compact.sampling.charCount <= 700);
  const monthsCovered = new Set(compact.prompts.map(p => p.date.slice(0, 7)));
  assert.equal(monthsCovered.size, 6);
  const compact2 = buildLlmDigest(stats, { maxPromptChars: 700, maxPrompts: 12 });
  assert.deepEqual(compact, compact2);
  for (let i = 1; i < compact.prompts.length; i++) {
    assert.ok(compact.prompts[i].date >= compact.prompts[i - 1].date);
  }
});

test("resolveExportDir handles XDG Downloads, ~/Downloads, ~/Desktop, headless cwd, and env override", (t) => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-exportdir-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const cwd = join(root, "work");
  mkdirSync(home, { recursive: true });
  mkdirSync(cwd, { recursive: true });

  // Headless / no Downloads or Desktop -> falls back to cwd without creating ~/Downloads
  assert.equal(resolveExportDir({ home, cwd, envDir: "" }), cwd);
  assert.equal(formatSavePath(join(cwd, "pi-wrapped-ABCD1234.mp4"), home, cwd), "./pi-wrapped-ABCD1234.mp4");

  // Desktop exists when Downloads does not
  const desktop = join(home, "Desktop");
  mkdirSync(desktop);
  assert.equal(resolveExportDir({ home, cwd, envDir: "" }), desktop);

  // ~/Downloads wins over Desktop when present
  const downloads = join(home, "Downloads");
  mkdirSync(downloads);
  assert.equal(resolveExportDir({ home, cwd, envDir: "" }), downloads);
  assert.equal(formatSavePath(join(downloads, "pi-wrapped-ABCD1234.png"), home, cwd), "~/Downloads/pi-wrapped-ABCD1234.png");

  // Linux XDG_DOWNLOAD_DIR (e.g. localized folder) wins over default ~/Downloads when it exists
  const xdgDl = join(home, "Telechargements");
  mkdirSync(xdgDl);
  mkdirSync(join(home, ".config"));
  writeFileSync(join(home, ".config", "user-dirs.dirs"), 'XDG_DOWNLOAD_DIR="$HOME/Telechargements"\n');
  assert.equal(resolveExportDir({ home, cwd, envDir: "" }), xdgDl);

  // Explicit PI_WRAPPED_OUT_DIR override always wins
  const custom = join(root, "custom-out");
  assert.equal(resolveExportDir({ home, cwd, envDir: custom }), custom);
});
