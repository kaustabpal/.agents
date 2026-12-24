import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { stripVTControlCharacters as plain } from "node:util";

const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === "@earendil-works/pi-tui") {
      const mock = `
        export { stripVTControlCharacters as stripTerminalSequences } from "node:util";
        export class Text { constructor(text) { this.text = text; } }
        export function getKeybindings() { return { getKeys: () => ["ctrl+o"] }; }
      `;
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mock) };
    }
    return next(name, ctx);
  },
});
const { compactRenderer } = await import("../extensions/styled-outputs/components/compact.ts");
const { inset, transcript, lattice, guideTool } = await import("../extensions/orbit.ts");
hooks.deregister();
const theme = { fg: (_, text) => text };

test("conversation symbols stay compact and align wrapped text", () => {
  for (const w of [12, 23, 24, 36, 48, 59, 60, 105]) {
    for (const name of ["YOU", "THINK", "PI", "TOOL", "ERROR"]) {
      const text = "x".repeat(w - inset(w));
      const rows = transcript(theme, name, "⬢", w, ["", text, text]).map(plain);
      assert.equal(rows[0].trim(), "");
      assert.equal(rows[1], (w >= 24 ? " ⬢ " : "") + text);
      assert.equal(rows[2], " ".repeat(inset(w)) + text);
      for (const row of rows.slice(1)) {
        assert.equal(row.length, w);
        assert.equal(row.indexOf(text), inset(w));
      }
    }
  }
});

test("the header has one active cell per four-cell orbit", () => {
  const cells = lattice(theme);
  assert.equal(cells.length, 12);
  for (const ring of cells.match(/.{4}/g)) assert.equal(ring.split("⬢").length, 2);
});

test("only code gets a guide in a reply", () => {
  const lines = ["intro", "```ts", "const x = 1", "", "```", "after"];
  assert.deepEqual(transcript(theme, "PI", "⬢", 40, lines), [
    " ⬢ intro", " │ ```ts", " │ const x = 1", " │ ", " │ ```", "   after",
  ]);
  for (const role of ["YOU", "THINK"]) {
    assert.ok(transcript(theme, role, "⬡", 40, lines).every(line => !line.includes("│")));
  }
});

test("native and styled tools share a single guide and preserve output indentation", () => {
  const expected = ["", " ⬢  Bash", " │  Done", " │    indented"];
  assert.deepEqual(guideTool(theme, ["", " Bash", " Done", "   indented"], "⬢"), expected);
  assert.deepEqual(guideTool(theme, ["", " ⬢  Bash", "    Done", "      indented"]), expected);
});

test("compact codemode hides arguments, restores native output and surfaces failures", () => {
  const full = { text: "full output" };
  const call = { name: "search", args: '{"findText":["a","b"],"responseId":"secret"}', status: "ok" };
  const result = { details: { calls: [call] } };
  const render = compactRenderer("codemode", (_, __, ___, ctx) => {
    if (ctx.expanded) assert.equal(ctx.lastComponent, full);
    return full;
  }, true);
  const compact = render(result, {}, theme, { durationMs: 100 });
  assert.match(compact.text, /search · 2 search terms/);
  assert.match(compact.text, /0.1s · ctrl\+o/);
  assert.doesNotMatch(compact.text, /secret|full output/);
  assert.equal(render(result, {}, theme, { expanded: true, lastComponent: compact }), full);
  call.status = "error";
  assert.equal(render(result, {}, theme, {}), full);
});

test("fetch summaries preserve the title and character count, with expansion and errors intact", () => {
  const full = { text: "full output" };
  const render = compactRenderer("fetch_content", () => full, true);
  const data = { details: { urlCount: 1, totalChars: 9647, title: "Minimal tokenizer" } };
  assert.match(render(data, {}, theme, {}).text, /Minimal tokenizer\n9,647 chars/);
  assert.equal(render(data, {}, theme, { isError: true }), full);
  assert.equal(render(data, {}, theme, { expanded: true }), full);
});
