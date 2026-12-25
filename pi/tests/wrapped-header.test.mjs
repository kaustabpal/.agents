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
        export function truncateToWidth(s, w, ellipsis = "") {
          const p = stripVTControlCharacters(s);
          if (Array.from(p).length <= w) return s;
          const cut = Math.max(0, w - ellipsis.length);
          return Array.from(p).slice(0, cut).join("") + ellipsis;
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
      return { shortCircuit: true, url: "data:text/javascript,export async function copyToClipboard() {}" };
    }
    if (name === "@earendil-works/pi-ai") {
      return { shortCircuit: true, url: "data:text/javascript,export function uuidv7() { return \"test-uuid\"; }" };
    }
    if (name.startsWith(".") && name.endsWith(".js") && ctx.parentURL?.endsWith(".ts")) {
      return next(name.replace(/\.js$/, ".ts"), ctx);
    }
    return next(name, ctx);
  },
});

const { analyzePiSessions } = await import("../extensions/wrapped/analyzer.ts");
const { buildFallbackStory } = await import("../extensions/wrapped/story.ts");
const { SLIDE_COUNT, SLIDE_TITLES } = await import("../extensions/wrapped/slides.ts");
const { createWrappedHeader, renderHeaderCard, HEADER_CONTENT_ROWS } = await import("../extensions/wrapped-header/header.ts");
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
        content: [{ type: "toolCall", name: "bash", arguments: { command: "ls" } }],
      },
    }),
  ];
  return lines.join("\n") + "\n";
}

async function makeWindowStats() {
  const root = mkdtempSync(join(tmpdir(), "pi-wrapped-header-"));
  const now = Date.now();
  const recentStart = new Date(now - 2 * 86_400_000).toISOString();
  const recentTurn = new Date(now - 2 * 86_400_000 + 120_000).toISOString();
  const oldStart = new Date(now - 60 * 86_400_000).toISOString();
  const oldTurn = new Date(now - 60 * 86_400_000 + 120_000).toISOString();
  writeFileSync(join(root, "recent.jsonl"), makeSessionJsonl({
    id: "recent", cwd: "/Users/dev/Developer/caliper_web", title: "Recent work",
    startIso: recentStart, turnIso: recentTurn,
  }));
  writeFileSync(join(root, "old.jsonl"), makeSessionJsonl({
    id: "old", cwd: "/Users/dev/Developer/eko", title: "Old work",
    startIso: oldStart, turnIso: oldTurn,
  }));
  const stats = await analyzePiSessions({ sessionsDir: root, cachePath: join(root, "cache.json"), windowDays: 30 });
  rmSync(root, { recursive: true, force: true });
  return stats;
}

test("rolling 30-day window scopes sessions and labels the card", async () => {
  const stats = await makeWindowStats();
  assert.equal(stats.sessions, 1);
  assert.equal(stats.scopeLabel, "Last 30 Days");
  assert.equal(stats.year, null);
  assert.equal(stats.topProjects[0]?.name, "caliper_web");
});

test("header card stays framed, exact height and within width across all slides", async () => {
  const stats = await makeWindowStats();
  const story = buildFallbackStory(stats);
  for (const width of [44, 60, 84, 120, 160]) {
    for (let slide = 0; slide < SLIDE_COUNT; slide++) {
      const { lines, tabSpans } = renderHeaderCard({ theme, stats, story, slide, width, timeSec: 1.5 });
      assert.equal(lines.length, 2 + 1 + HEADER_CONTENT_ROWS, `fixed height at width ${width}`);
      for (const line of lines) {
        assert.ok(Array.from(plain(line)).length <= width, `overflow at ${width}: ${plain(line)}`);
      }
      for (const span of tabSpans) {
        assert.ok(span.start >= 0 && span.end <= width && span.end > span.start);
        const top = plain(lines[0]);
        assert.equal(
          Array.from(top).slice(span.start, span.end).join(""),
          `${span.index + 1} ${SLIDE_TITLES[span.index]}`,
        );
      }
    }
  }
});

test("header shows wrapped story content and hides below 28 columns", async () => {
  const stats = await makeWindowStats();
  const story = buildFallbackStory(stats);
  const at = (slide, width = 120) =>
    renderHeaderCard({ theme, stats, story, slide, width, timeSec: 2 }).lines.map(plain).join("\n");

  assert.match(at(0), /PI WRAPPED · LAST 30 DAYS/);
  assert.match(at(0), /LAST 30 DAYS: BUILT IN THE GLOW/);
  assert.match(at(0), /1 sessions/);
  assert.match(at(1), new RegExp(story.archetypeTitle.toUpperCase().slice(0, 12)));
  assert.match(at(2), /YOUR CODING ERAS/);
  assert.match(at(3), /FUN FACTS ABOUT YOU/);
  assert.match(at(4), /YOUR CODING ALTER EGO/);
  assert.match(at(5), /SUPERPOWER/);
  assert.equal(renderHeaderCard({ theme, stats, story, slide: 0, width: 20, timeSec: 0 }).lines.length, 0);
  assert.equal(renderHeaderCard({ theme, stats, story, slide: 0, width: 27, timeSec: 0 }).lines.length, 0);
});

test("clicking tabs jumps, clicking body advances, next() flips and dispose() stops timers", async () => {
  const stats = await makeWindowStats();
  const story = buildFallbackStory(stats);
  let renders = 0;
  const component = createWrappedHeader({ requestRender: () => { renders++; } }, theme, stats, story);

  const initial = component.render(120).map(plain);
  assert.match(initial.join("\n"), /LAST 30 DAYS: BUILT IN THE GLOW/);

  const top = initial[0];
  const x = top.indexOf("3 Eras");
  assert.ok(x >= 0, "eras tab rendered");
  const jump = component.handleMouse({ type: "click", button: "left", x: x + 1, y: 0 });
  assert.equal(jump?.handled, true);
  assert.match(component.render(120).map(plain).join("\n"), /YOUR CODING ERAS/);

  const advance = component.handleMouse({ type: "click", button: "left", x: 4, y: 3 });
  assert.equal(advance?.handled, true);
  assert.match(component.render(120).map(plain).join("\n"), /FUN FACTS ABOUT YOU/);

  component.next();
  assert.match(component.render(120).map(plain).join("\n"), /YOUR CODING ALTER EGO/);
  assert.ok(renders > 0);

  assert.equal(component.handleMouse({ type: "click", button: "right", x: 4, y: 3 }), undefined);
  assert.equal(component.handleMouse({ type: "wheel", button: "none", x: 4, y: 3 }), undefined);

  component.dispose();
  component.dispose();
});
