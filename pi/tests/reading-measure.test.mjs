import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === "@earendil-works/pi-tui") {
      const mockSource = `
        export function isImageLine(line) {
          return line.startsWith("\\x1b_G") || line.includes("\\x1b_G") || line.includes("\\x1b]1337;File=");
        }
      `;
      return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(mockSource)}` };
    }
    return next(name, ctx);
  },
});

const {
  MAX_COLUMN_WIDTH,
  READING_MEASURE,
  applyReadingMeasure,
  findTranscriptDocument,
  readingLayout,
} = await import("../extensions/reading-measure/index.ts");
const { default: readingMeasure } = await import("../extensions/reading-measure/index.ts");
hooks.deregister();

const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");

test("wide terminals use a 92-cell prose column centered like eko", () => {
  const { column, leftPad } = readingLayout(200);
  assert.equal(column, MAX_COLUMN_WIDTH);
  assert.equal(READING_MEASURE, 92);
  assert.equal(column, 94);
  // Text begins one cell inside the column for outputPad, at 52 like eko.
  assert.equal(leftPad + 1, 52);
});

test("narrow terminals stay full-bleed and tiny ones never overflow", () => {
  assert.deepEqual(readingLayout(80), { column: 76, leftPad: 0 });
  assert.deepEqual(readingLayout(96), { column: 92, leftPad: 0 });
  assert.deepEqual(readingLayout(20), { column: 16, leftPad: 0 });
  const tiny = readingLayout(8);
  assert.equal(tiny.column, 8);
  assert.equal(tiny.leftPad, 0);
});

test("applyReadingMeasure wraps render at the column and pads the gutter", () => {
  const seenWidths = [];
  const lines = ["first", "", "third"];
  const doc = {
    render(width) {
      seenWidths.push(width);
      return lines;
    },
  };
  assert.equal(applyReadingMeasure(doc), true);
  assert.equal(applyReadingMeasure(doc), false, "patched container is not wrapped twice");

  const wide = doc.render(200);
  assert.deepEqual(seenWidths, [94]);
  assert.equal(stripAnsi(wide[0]), " ".repeat(51) + "first");
  assert.equal(wide[1], "", "blank rows stay blank");
  assert.equal(stripAnsi(wide[2]), " ".repeat(51) + "third");

  // Same source and width reuse the cached array for identity-based TUI diffing.
  assert.equal(doc.render(200), wide);
  // Narrower terminal: no gutter and a narrower column.
  const narrow = doc.render(80);
  assert.deepEqual(seenWidths, [94, 94, 76]);
  assert.deepEqual(narrow, lines);
});

test("image lines keep their escape sequence at column zero", () => {
  const doc = { render: () => ["\x1b_Gpayload", "text"] };
  applyReadingMeasure(doc);
  const lines = doc.render(200);
  assert.equal(lines[0], "\x1b_Gpayload");
  assert.equal(stripAnsi(lines[1]), " ".repeat(51) + "text");
});

test("handleMouse translates into the centered column and ignores gutters", () => {
  const events = [];
  const doc = {
    render: () => [],
    handleMouse(event) {
      events.push(event);
      return "handled";
    },
  };
  applyReadingMeasure(doc);
  assert.equal(doc.handleMouse({ x: 60, y: 2, width: 200 }), "handled");
  assert.deepEqual(events[0], { x: 9, y: 2, width: 94 });
  assert.equal(doc.handleMouse({ x: 10, y: 2, width: 200 }), undefined);
  assert.equal(doc.handleMouse({ x: 180, y: 2, width: 200 }), undefined);
  assert.equal(events.length, 1);
});

test("findTranscriptDocument prefers the fullscreen primary scroll view", () => {
  const doc = { render: () => [] };
  const scroll = { primary: true, child: doc };
  const root = { entries: [{ component: { primary: false, child: {} } }, { component: scroll }] };
  assert.equal(findTranscriptDocument({ layoutRoot: root, children: [] }), doc);

  const regularDoc = { render: () => [] };
  assert.equal(findTranscriptDocument({ children: [regularDoc] }), regularDoc);
});

test("extension captures the live TUI through a throwaway widget", () => {
  const doc = { render: () => ["hello"] };
  const tui = { layoutRoot: { entries: [{ component: { primary: true, child: doc } }] } };
  const widgets = [];
  let handler;
  readingMeasure({
    on(event, fn) {
      if (event === "session_start") handler = fn;
    },
  });
  handler(undefined, {
    hasUI: true,
    ui: {
      setWidget(key, content) {
        widgets.push([key, content]);
        if (typeof content === "function") content(tui);
      },
    },
  });
  // Widget set and immediately cleared.
  assert.equal(widgets.length, 2);
  assert.equal(widgets[0][0], "reading-measure-capture");
  assert.equal(widgets[1][1], undefined);
  assert.equal(doc.__readingMeasure, true);
  assert.equal(stripAnsi(doc.render(200)[0]), " ".repeat(51) + "hello");
});
