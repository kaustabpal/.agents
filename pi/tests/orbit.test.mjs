import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { stripVTControlCharacters as plain } from "node:util";

const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === "@earendil-works/pi-tui") {
      return { shortCircuit: true, url: "data:text/javascript,export { stripVTControlCharacters as stripTerminalSequences } from 'node:util'" };
    }
    return next(name, ctx);
  },
});
const { inset, transcript, lattice } = await import("../extensions/orbit.ts");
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
