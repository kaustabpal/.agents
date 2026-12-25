import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerHooks } from "node:module";
import test, { mock } from "node:test";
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
        export function wrapTextWithAnsi(s, w) {
          const p = stripVTControlCharacters(s);
          const out = [];
          for (let i = 0; i < p.length; i += Math.max(1, w)) out.push(p.slice(i, i + Math.max(1, w)));
          return out.length ? out : [""];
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
const {
  createWrappedHeader,
  renderHeaderCard,
  HEADER_CONTENT_ROWS,
  HEADER_AUTO_ADVANCE_MS,
  SLIDE_TITLES,
  SLIDE_COUNT,
} = await import("../extensions/wrapped-header/header.ts");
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

test("header card has 2 tabs, stays framed and within width across all slides", async () => {
  assert.deepEqual([...SLIDE_TITLES], ["Rhythm", "Projects"]);
  assert.equal(SLIDE_COUNT, 2);
  const stats = await makeWindowStats();
  for (const width of [44, 60, 84, 100, 120, 160]) {
    for (let slide = 0; slide < SLIDE_COUNT; slide++) {
      const { lines, tabSpans } = renderHeaderCard({ theme, stats, slide, width });
      assert.equal(lines.length, 2 + HEADER_CONTENT_ROWS, `fixed height at width ${width}`);
      for (const line of lines) {
        assert.ok(Array.from(plain(line)).length <= width, `overflow at ${width}: ${plain(line)}`);
      }
      assert.ok(tabSpans.length > 0, `tabs visible at width ${width}`);
      for (const span of tabSpans) {
        assert.ok(span.start >= 0 && span.end <= width && span.end > span.start);
        const top = plain(lines[0]);
        const shown = Array.from(top).slice(span.start, span.end).join("");
        const full = `${span.index + 1} ${SLIDE_TITLES[span.index]}`;
        const numeric = `${span.index + 1}`;
        assert.ok(shown === full || shown === numeric, `tab ${span.index} text "${shown}" at width ${width}`);
      }
    }
  }
});

test("wide header shows Pi version badge, lattice motif and both tab labels", async () => {
  const stats = await makeWindowStats();
  const { lines, tabSpans } = renderHeaderCard({ theme, stats, slide: 0, width: 120 });
  const top = plain(lines[0]);
  assert.match(top, /PI v1\.11\.0/);
  assert.doesNotMatch(top, /PI WRAPPED/);
  assert.match(top, /[⬢⬡]+/);
  assert.equal(tabSpans.length, SLIDE_COUNT);
  for (const span of tabSpans) {
    const shown = Array.from(top).slice(span.start, span.end).join("");
    assert.equal(shown, `${span.index + 1} ${SLIDE_TITLES[span.index]}`);
  }
  assert.equal(renderHeaderCard({ theme, stats, slide: 0, width: 20 }).lines.length, 0);
  assert.equal(renderHeaderCard({ theme, stats, slide: 0, width: 27 }).lines.length, 0);
});

test("Rhythm contains the overview stats below it, without calendar or archetype", async () => {
  const stats = await makeWindowStats();
  const linesFor = (slide) => renderHeaderCard({ theme, stats, slide, width: 120 }).lines.map(plain);
  const at = (slide) => linesFor(slide).join("\n");

  const rhythmLines = linesFor(0);
  const rhythmText = rhythmLines.join("\n");
  assert.match(rhythmText, /Coding Rhythm/);
  assert.match(rhythmText, /Weekdays/);
  assert.match(rhythmText, /Mon/);
  assert.match(rhythmText, /Sun/);
  assert.match(rhythmText, /[▂▃▄▅▆▇█]/);
  assert.match(rhythmText, /Longest streak/);
  assert.match(rhythmText, /1 day/);
  assert.match(rhythmText, /Busiest day/);
  if (stats.peakDay) assert.ok(rhythmText.includes(stats.peakDay.date));

  // Overview stats directly below the rhythm block.
  assert.match(rhythmText, /total tokens/);
  assert.match(rhythmText, /10\.0k/);
  assert.match(rhythmText, /500 output · 89\.5% cached/);
  assert.match(rhythmText, /active coding/);
  assert.match(rhythmText, /2m/);
  const weekdaysRow = rhythmLines.findIndex((l) => l.includes("Weekdays"));
  const tokensRow = rhythmLines.findIndex((l) => l.includes("total tokens"));
  assert.ok(weekdaysRow >= 0 && tokensRow > weekdaysRow, "overview stats appear below rhythm");

  // Top projects: bulleted names above the stats, below rhythm, color-coded by usage.
  const projectsRow = rhythmLines.findIndex((l) => l.includes("Top Projects"));
  assert.ok(projectsRow > weekdaysRow, "projects sit below rhythm");
  assert.ok(tokensRow > projectsRow, "stats sit below projects");
  assert.match(rhythmLines[projectsRow], /◆ caliper_web/);
  const colors = [];
  const recordedTheme = {
    ...theme,
    fg: (color, text) => {
      colors.push([color, text]);
      return text;
    },
  };
  renderHeaderCard({ theme: recordedTheme, stats, slide: 0, width: 120 });
  assert.ok(colors.some(([color, text]) => color === "accent" && text.includes("caliper_web")), "top project uses accent");

  // Rhythm spans the full card width: late-hour block at the far right, Sun at the far right.
  const fullWidthStats = {
    ...stats,
    hourlyActivity: Array.from({ length: 24 }, (_, h) => (h === 23 ? 1 : 0)),
    weekdayActivity: [1, 0, 0, 0, 0, 0, 1],
    peakHour: 23,
  };
  const fullLines = renderHeaderCard({ theme, stats: fullWidthStats, slide: 0, width: 120 }).lines.map(plain);
  const histLine = fullLines.find((l) => l.includes("█"));
  assert.ok(histLine, "histogram row rendered");
  assert.ok(histLine.lastIndexOf("█") > 110, "histogram reaches the right edge");
  const weekLine = fullLines.find((l) => l.includes("Weekdays"));
  assert.ok(weekLine, "weekday row rendered");
  assert.ok(weekLine.indexOf("Sun") > 105, "weekday sparkline spans the card width");

  // Calendar and archetype copy are gone.
  assert.doesNotMatch(rhythmText, /Calendar/);
  assert.doesNotMatch(rhythmText, /Activity months/);
  assert.doesNotMatch(rhythmText, /total tokens[\s\S]*sessions/);
  assert.doesNotMatch(rhythmText, /tool calls|prompts/);
  assert.ok(!rhythmText.includes(stats.archetype.title));
  assert.ok(!rhythmText.includes(stats.archetype.tagline));

  assert.match(at(1), /Top Projects/);
  assert.match(at(1), /caliper_web/);
  assert.match(at(1), /█/);
  assert.match(at(1), /MARATHON SESSION/);
  assert.match(at(1), /Recent work/);

  const empty = renderHeaderCard({ theme, stats: { ...stats, sessions: 0 }, slide: 0, width: 120 });
  assert.equal(empty.lines.length, 2 + HEADER_CONTENT_ROWS);
  assert.match(empty.lines.map(plain).join("\n"), /No Pi sessions found for Last 30 Days\./);
});

test("clicking tabs jumps, clicking body advances, next() wraps and dispose() stops timers", async () => {
  const stats = await makeWindowStats();
  let renders = 0;
  const component = createWrappedHeader({ requestRender: () => { renders++; } }, theme, stats);

  const initial = component.render(120).map(plain);
  assert.match(initial.join("\n"), /Coding Rhythm/);

  const x = initial[0].indexOf("2 Projects");
  assert.ok(x >= 0, "projects tab rendered");
  const jump = component.handleMouse({ type: "click", button: "left", x: x + 1, y: 0 });
  assert.equal(jump?.handled, true);
  assert.match(component.render(120).map(plain).join("\n"), /Top Projects/);

  const advance = component.handleMouse({ type: "click", button: "left", x: 4, y: 3 });
  assert.equal(advance?.handled, true);
  assert.match(component.render(120).map(plain).join("\n"), /Coding Rhythm/);

  component.next();
  assert.match(component.render(120).map(plain).join("\n"), /Top Projects/);
  component.next();
  assert.match(component.render(120).map(plain).join("\n"), /Coding Rhythm/);
  assert.ok(renders > 0);

  assert.equal(component.handleMouse({ type: "click", button: "right", x: 4, y: 3 }), undefined);
  assert.equal(component.handleMouse({ type: "wheel", button: "none", x: 4, y: 3 }), undefined);
  assert.equal(component.handleMouse({ type: "click", button: "left", x: 4, y: 2 + HEADER_CONTENT_ROWS }), undefined);

  component.dispose();
  component.dispose();
});

test("slow auto-advance timer flips cards and stops on dispose", async () => {
  const stats = await makeWindowStats();
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let renders = 0;
    const component = createWrappedHeader({ requestRender: () => { renders++; } }, theme, stats);
    assert.match(component.render(120).map(plain).join("\n"), /Coding Rhythm/);
    mock.timers.tick(HEADER_AUTO_ADVANCE_MS - 1);
    assert.match(component.render(120).map(plain).join("\n"), /Coding Rhythm/);
    mock.timers.tick(1);
    assert.match(component.render(120).map(plain).join("\n"), /Top Projects/);
    assert.ok(renders > 0);
    component.dispose();
    mock.timers.tick(HEADER_AUTO_ADVANCE_MS * 2);
    assert.match(component.render(120).map(plain).join("\n"), /Top Projects/);
  } finally {
    mock.timers.reset();
  }
});
