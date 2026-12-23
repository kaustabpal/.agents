import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { stripVTControlCharacters as plain } from "node:util";

const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === "@earendil-works/pi-coding-agent") {
      return { shortCircuit: true, url: 'data:text/javascript,export const VERSION="1.11.0"' };
    }
    if (name === "@earendil-works/pi-tui") {
      const stub = `
        import { stripVTControlCharacters as plain } from "node:util";
        export { plain as stripTerminalSequences };
        export const visibleWidth = text => plain(text).length;
        export const truncateToWidth = (text, width) => plain(text).slice(0, width);
      `;
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(stub) };
    }
    if (name.startsWith(".") && name.endsWith(".js") && ctx.parentURL?.endsWith(".ts")) {
      return next(name.replace(/\.js$/, ".ts"), ctx);
    }
    return next(name, ctx);
  },
});
const { renderBox } = await import("../extensions/startup/layout.ts");
hooks.deregister();

function header(width, extra = false) {
  const theme = { fg: (_, s) => "\x1b[33m" + s + "\x1b[39m" };
  const counts = { models: 3, extensions: 10, skills: 20, mcpServers: 0, promptTemplates: 8, contextFiles: 2 };
  const keys = {
    "app.model.cycleForward": "ctrl+p", "app.thinking.cycle": "shift+tab",
    "chat-mode.toggle": "ctrl+shift+c", "plan-mode.toggle": "ctrl+shift+l",
  };
  return renderBox(theme, counts, width, keys, { chat: extra, plan: extra }).map(plain);
}

test("startup shortcuts share the count columns on wide terminals", () => {
  for (const width of [103, 104, 120]) {
    const [, , counts, tips] = header(width);
    for (const [count, key] of [["03", "/"], ["10", "!"], ["20", "ctrl+p"], ["00", "shift+tab"]]) {
      assert.equal(counts.indexOf(count), tips.indexOf(key));
    }
    assert.equal(counts.indexOf("MODELS"), tips.indexOf("commands"));
    assert.equal(counts.indexOf("EXTENSIONS"), tips.indexOf("shell"));
  }
});

test("startup columns wrap without clipping counts or longer shortcuts", () => {
  assert.deepEqual(header(23), []);
  for (let w = 24; w <= 150; w++) {
    const lines = header(w, true);
    assert.ok(lines.every(line => line.length <= w));
    for (const label of ["10 EXTENSIONS", "02 CONTEXT", "shift+tab thinking", "ctrl+shift+l plan"]) {
      assert.ok(lines.some(line => line.includes(label)), label + " at width " + w);
    }
  }
});
