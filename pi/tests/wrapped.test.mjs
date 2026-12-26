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
const { buildFallbackStory } = await import("../extensions/wrapped/story.ts");
const { buildShareCard, renderSlide, SLIDE_COUNT, SLIDE_SHADERS } = await import("../extensions/wrapped/slides.ts");
const { parseWrappedArgs } = await import("../extensions/wrapped/index.ts");
const { cardPng } = await import("../extensions/wrapped/export.ts");
const { applyDesign, rollHero, buildDesignPrompt } = await import("../extensions/wrapped/hybrid.ts");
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

test("extracts dated user prompts, renders all 6 shader story cards without width overflow", async () => {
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
    assert.doesNotMatch(card, /caliper_web|tokenizer|revert|eko/);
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

test("computeLongestStreak, deriveProjectName, and parseWrappedArgs work", () => {
  assert.equal(computeLongestStreak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-10"]).length, 3);
  assert.equal(deriveProjectName("/Users/dev/Developer/caliper_web/content/posts", "/tmp/x.jsonl"), "caliper_web/posts");
  assert.deepEqual(parseWrappedArgs("2026 --no-ai"), { year: 2026, noAi: true, fresh: false });
  assert.deepEqual(parseWrappedArgs("all --fresh"), { year: null, noAi: true, fresh: true });
});

test("measures prompt patterns across dates and preserves evidence through AI and cache refresh", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-insights-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const opts = { sessionsDir: root, year: 2026 };

  for (const day of [3, 1, 2]) {
    const time = new Date(2026, 4, day, 11).toISOString();
    const file = join(root, day + ".jsonl");
    const session = makeSessionJsonl({
      id: String(day), cwd: "/dev/project" + day, startIso: time, turnIso: time,
      prompt: "I love the telescope but change the focus",
    });
    const message = (role, content) => JSON.stringify({ type: "message", timestamp: time, message: { role, content } }) + "\n";
    writeFileSync(file, session + message("user", "Continue!") +
      message("assistant", Array.from({ length: day + 4 }, () => ({ type: "toolCall", name: "read" }))) +
      message("user", "How does the aperture affect light?") + message("assistant", [{ type: "toolCall", name: "edit" }]));
  }
  const stats = await analyzePiSessions(opts);
  const story = buildFallbackStory(stats);
  assert.equal(story.cards.length, 6);
  assert.equal(story.hero.personality, "The Investigator");
  assert.deepEqual(story.cards[1].rows.map(r=>r.label), ["Strength","Weakness","Opportunity","Threat"]);
  assert.doesNotMatch(buildShareCard(stats, story), /spell|passive|continue/i);
  assert.doesNotMatch(buildDesignPrompt(stats, story.hero), /interests|spell|telescope|aperture/i);
  assert.match(story.cards[2].rows[0].text, /3 compliments/);
  assert.match(story.cards[3].rows.map(r => r.text).join(" "), /7 tool calls/);
  assert.match(story.cards[4].rows[0].text, /telescope/);
  assert.match(story.cards[5].rows.at(-1).text, /Yours, Pi/);
  assert.doesNotMatch(buildShareCard(stats, story), /project|telescope|focus|aperture/);
  const image = cardPng(stats, story.hero);
  assert.equal(image.readUInt32BE(16), 1080);
  assert.equal(image.readUInt32BE(20), 1500);
  assert.deepEqual(image, cardPng(stats, buildFallbackStory(stats).hero));
  assert.doesNotMatch(buildDesignPrompt(stats, story.hero), /project|telescope|focus|aperture|toolResult/i);
  assert.deepEqual((await analyzePiSessions(opts)).prompts, stats.prompts);
  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = root;
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
  });
  const design = {name:"Solar Tide",spread:84,alignment:39,contrast:50,echo:70};
  let calls = 0;
  const ctx = { model: { id: "mock", provider: "test" }, modelRegistry: {
    hasConfiguredAuth: () => true,
    complete: async () => {
      calls++;
      return { content: [{ type: "text", text: JSON.stringify(design) }] };
    },
  } };
  const signal = new AbortController().signal;
  const ai = await rollHero(ctx, stats, story, signal);
  assert.equal(ai.hero.name, design.name);
  assert.equal(ai.hero.personality, story.hero.personality);
  assert.deepEqual(ai.cards[1],story.cards[1]);
  assert.equal(ai.hero.art.spread, design.spread);
  assert.deepEqual(ai.hero.attributes, story.hero.attributes);
  assert.notDeepEqual(cardPng(stats, ai.hero), image);
  assert.deepEqual((await rollHero(ctx, stats, story, signal)).hero, ai.hero);
  assert.equal(calls, 1);
  await rollHero(ctx, stats, story, signal, true);
  assert.equal(calls, 2);
  const { renderField } = await import("../extensions/wrapped/avatar.ts");
  const baseline = renderField(ai.hero,252,132);
  for(const key of ["spread","alignment","contrast","echo"]) {
    for(const v of [undefined, -1, 101, "50", null, 1.5]) {
      assert.throws(()=>applyDesign(story,JSON.stringify({...design,[key]:v})),/art score/);
    }
    const other=applyDesign(story,JSON.stringify({...design,[key]:design[key]+1}));
    assert.notDeepEqual(renderField(other.hero,252,132),baseline);
    assert.deepEqual(other.hero.attributes,story.hero.attributes);
  }
  writeFileSync(join(root, "3.jsonl"), JSON.stringify({
    type: "message", timestamp: "2026-05-03T12:00:00Z", message: { role: "user", content: "continue" },
  }) + "\n", { flag: "a" });
  const updated = await analyzePiSessions(opts);
  assert.equal(updated.sessions, stats.sessions);
  assert.equal(updated.prompts.length, stats.prompts.length + 1);
});

test("local by default, scopes individual prompts and suppresses sensitive excerpts", async t => {
  assert.equal(parseWrappedArgs("").noAi, true);
  assert.equal(parseWrappedArgs("--ai").noAi, false);
  assert.equal(parseWrappedArgs("--hybrid").noAi, false);
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-years-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "cross.jsonl");
  const user = (year, content) => JSON.stringify({ type: "message", message: {
    timestamp: new Date(year, 5, 1).getTime(), role: "user", content,
  } });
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
    scopeLabel: "All Time", sessions: 1, activeDays: 1, longestStreak: 1,
    prompts: [{ ts: 1760000000000, date: "2025-10-09", project: "test", title: "", session: "abc",
      text: "How does my telescope work?", words: 5, calls: 0, followUp: false }],
  };
  const { hero } = buildFallbackStory(stats);
  assert.deepEqual(portrait(hero), portrait(buildFallbackStory(stats).hero));
  stats.prompts[0].calls++;
  const changed = buildFallbackStory(stats).hero;
  assert.notEqual(changed.edition, hero.edition);
  assert.notDeepEqual(portrait(changed), portrait(hero));
});

test("behavioral scores count sessions once and ignore subject, workspace and title", () => {
  const fixture = (topic) => {
    const prompts = Array.from({length:4}, (_,i) => [
      i === 0 ? "Why does the " + topic + " work?" : "Describe this " + topic,
      i === 0 ? "Why is that?" : i === 1 ? "Keep the original because I prefer it" : "Thanks",
    ].map((text,j)=>({session:String(i), text, project:topic, title:topic, date:"2026-04-10",
      words:text.split(" ").length, ts:1000+i*100+j, followUp:j>0, calls:0}))).flat();
    return {scopeLabel:"2026", sessions:4, prompts, longestStreak:1, activeDays:1};
  };
  const a=fixture("engine"), b=fixture("garden");
  const first=buildFallbackStory(a,false), second=buildFallbackStory(b,false);
  assert.deepEqual(first.hero.attributes.map(x=>x.value), [25,25,25,25]);
  assert.equal(first.hero.personality,second.hero.personality);
  assert.equal(buildDesignPrompt(a,first.hero),buildDesignPrompt(b,second.hero));
  assert.deepEqual(cardPng(a,first.hero,true),cardPng(b,second.hero,true));
  assert.notDeepEqual(cardPng(a,first.hero,true),cardPng(a,first.hero));
  assert.doesNotMatch(first.cards[1].rows.map(r=>r.text).join(" "), /engine|garden/);
});
