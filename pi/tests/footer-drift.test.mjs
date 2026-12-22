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
const label = attachDrift(pi, () => calls++);
const prompts = [
  "Fix missing token in Pi model config",
  "Find the problem with my model config",
  "Check the Pi provider settings again",
  "Set Pi provider to use the correct model",
  "Plan a trip to Spain in winter",
  "Find me train routes between Spanish cities",
];
let branch = [];
let session = "one";
const ctx = {
  hasUI: true,
  sessionManager: { getBranch: () => branch.slice(), getSessionId: () => session },
};
const visible = () => label(ctx);
const send = (content, previous = branch) => {
  branch = previous;
  const message = { role: "user", content };
  handlers.message_start({ message }, ctx);
  branch.push({ id: String(branch.length), type: "message", message });
};
assert.equal(excerpt("ok go ahead"), undefined);
test(
  "Local MiniLM footer warning and branch reset",
  { skip: !existsSync(homedir() + "/.pi/agent/drift/python") },
  async () => {
    for (const text of prompts) send(text);
    for (let i = 0; i < 40 && !visible(); i++) await sleep(100);
    assert.equal(visible(), "Drift detected");
    send("thanks");
    assert(!visible());
    assert.equal(calls, 2);
    handlers.session_start();
    send(
      prompts[5],
      prompts.slice(0, 5).map((content) => ({ type: "message", message: { role: "user", content } })),
    );
    for (let i = 0; i < 40 && !visible(); i++) await sleep(100);
    assert.equal(visible(), "Drift detected");
    session = "two";
    assert(!visible());
    session = "one";
    branch = [];
    assert(!visible());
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
  handlers.session_start();
  branch = [];
  assert(!visible());
  await handlers["drift-test"]("", ctx);
  assert.equal(visible(), "Drift preview");
  send("ok");
  assert(!visible());
});

test("No persisted history never triggers a warning", async () => {
  handlers.session_start();
  branch = [];
  for (const content of prompts) handlers.message_start({ message: { role: "user", content } }, ctx);
  await sleep(500);
  assert(!visible());
});
