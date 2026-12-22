import { attachDrift, driftDivider, excerpt } from "../extensions/footer/drift.ts";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import test from "node:test";
const handlers = {},
  pi = {
    registerCommand: (name, command) => (handlers[name] = command.handler),
    on: (n, f) => (handlers[n] = f),
  };
let calls = 0;
const visible = attachDrift(pi, () => calls++);
const prompts = [
  "Fix missing token in Pi model config",
  "Find the problem with my model config",
  "Check the Pi provider settings again",
  "Set Pi provider to use the correct model",
  "Plan a trip to Spain in winter",
  "Find me train routes between Spanish cities",
];
const send = (content, branch = []) =>
  handlers.message_start(
    { message: { role: "user", content } },
    { hasUI: true, sessionManager: { getBranch: () => branch } },
  );
assert.equal(excerpt("ok go ahead"), undefined);
test(
  "Local MiniLM footer warning and branch reset",
  { skip: !existsSync(homedir() + "/.pi/agent/drift/python") },
  async () => {
    for (const text of prompts) send(text);
    for (let i = 0; i < 40 && !visible(); i++) await sleep(100);
    assert(visible());
    send("thanks");
    assert(!visible());
    assert.equal(calls, 2);
    handlers.session_start();
    send(
      prompts[5],
      prompts.slice(0, 5).map((content) => ({ type: "message", message: { role: "user", content } })),
    );
    for (let i = 0; i < 40 && !visible(); i++) await sleep(100);
    assert(visible());
    handlers.session_tree();
    assert(!visible());
  },
);
test("Footer fits the terminal", () => {
  for (let i = 0; i < 201; i++) {
    const d = driftDivider(
      i,
      (s) => s,
      (s) => s,
    );
    assert.equal(d.length, i);
    if (i >= 14) assert(d.includes("Drift detected"));
  }
});

test("Preview only uses the footer and clears on the next message", async () => {
  await handlers["drift-test"]("", { hasUI: true });
  assert(visible());
  send("ok");
  assert(!visible());
});
