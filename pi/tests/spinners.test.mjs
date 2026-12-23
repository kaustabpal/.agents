import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { stripVTControlCharacters as plain } from "node:util";

// Pi resolves local .js imports to TypeScript and supplies the TUI at runtime.
const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === "@earendil-works/pi-tui") {
      return { shortCircuit: true, url: "data:text/javascript,export function getKeybindings(){return {getKeys:()=>['ctrl+t']}}" };
    }
    if (name.startsWith(".") && name.endsWith(".js") && ctx.parentURL?.endsWith(".ts")) {
      return next(name.replace(/\.js$/, ".ts"), ctx);
    }
    return next(name, ctx);
  },
});
const { default: init } = await import("../extensions/spinners/index.ts");
const { orbitalFrames, pulseFrames } = await import("../extensions/spinners/pulse.ts");
hooks.deregister();
const theme = { fg: (_, text) => text };

test("orbital highlights wrap in opposite directions in three fixed color bands", () => {
  const bands = [0, 33, 66].map((from, i) => ({
    from, color: ["#ff0000", "#00ff00", "#0000ff"][i], unfilledColor: "#000000",
  }));
  const frames = orbitalFrames(theme, { bands });
  assert.equal(frames.length, 45);
  for (const frame of frames) {
    assert.match(plain(frame), /^[⬡⬢]{12}$/);
    assert.ok(frame.endsWith("\x1b[0m"));
    for (const group of plain(frame).match(/.{4}/gu)) assert.ok(group.includes("⬢"));
  }
  assert.equal(plain(frames[0]), "⬢⬡⬡⬡⬡⬢⬡⬡⬡⬡⬡⬢");
  assert.equal(plain(frames[11]), "⬡⬢⬡⬡⬢⬢⬡⬡⬢⬡⬡⬢");
  assert.ok(frames[0].includes("38;2;255;0;0m⬢"));
  assert.ok(frames[15].includes("38;2;0;255;0m⬢"));
  assert.ok(frames[15].includes("38;2;0;0;255m⬢"));
  assert.equal(new Set(frames).size, frames.length);
  assert.equal(plain(orbitalFrames(theme, undefined)[0]), plain(frames[0]));
});

test("the light travels across three bands and returns without moving the text", () => {
  const bands = [0, 33, 66].map((from, i) => ({
    from, color: ["#ff0000", "#00ff00", "#0000ff"][i], unfilledColor: "#000000",
  }));
  const frames = pulseFrames(theme, { bands });
  assert.ok(frames.every(f => plain(f) === "▋".repeat(9) && f.endsWith("\x1b[0m")));
  assert.match(frames[0], /^\x1b\[38;2;255;0;0m/);
  assert.ok(frames[frames.length / 4].includes("38;2;0;255;0m"));
  assert.ok(frames[frames.length / 2].endsWith("38;2;0;0;255m▋\x1b[0m"));
  assert.equal(frames[1], frames.at(-1));
  assert.ok(new Set(frames).size > 9);
  assert.ok(pulseFrames(theme, undefined).every(f => plain(f).length === 9));
});

test("stream phases, elapsed time, cancellation, shutdown and headless use", t => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 10000 });
  const handlers = {}, messages = [];
  let indicator, hint;
  init({ on: (event, cb) => { handlers[event] = cb; } });
  const ui = {
    theme, setWorkingIndicator: x => indicator = x, setWorkingMessage: m => messages.push(m),
    setHiddenThinkingLabel: s => hint = s,
  };
  const ctx = { hasUI: true, ui };
  const stream = (type, delta) => handlers.message_update({assistantMessageEvent:{type, delta}},ctx);
  handlers.session_start({}, ctx);
  assert.ok(indicator.frames.length > 1);
  assert.match(hint, /ctrl\+t/);
  handlers.turn_start({}, ctx);
  stream("thinking_start");
  stream("thinking_delta", "hidden");
  assert.equal(messages.length, 2);
  assert.match(messages.at(-1), /^THINKING  .*0s$/);
  stream("toolcall_start");
  assert.match(messages.at(-1), /^PREPARING TOOL/);
  handlers.tool_execution_start({}, ctx);
  assert.match(messages.at(-1), /^RUNNING TOOLS/);
  t.mock.timers.tick(2000);
  handlers.turn_start({}, ctx);
  stream("text_delta", "abcdefgh");
  assert.match(messages.at(-1), /^WRITING  .*2s.*~2 tokens$/);
  handlers.agent_end({}, ctx);
  assert.equal(messages.at(-1), undefined);
  const count = messages.length;
  t.mock.timers.tick(2000);
  assert.equal(messages.length, count);
  handlers.turn_start({}, ctx);
  assert.match(messages.at(-1), /0s$/);
  handlers.session_shutdown({}, ctx);
  assert.equal(indicator, undefined);
  assert.equal(hint, undefined);
  handlers.session_start({}, {hasUI:false});
  handlers.turn_start({}, {hasUI:false});
  t.mock.timers.tick(2000);
  assert.equal(messages.at(-1), undefined);
});
