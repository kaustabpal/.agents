import assert from "node:assert/strict";
import { mock } from "node:test";
mock.timers.enable({ apis: ["setTimeout"] });
let name,
  entries = [],
  requests = [],
  response = "improve-pi-session-titles",
  delay;
const ctx = {
  hasUI: false,
  cwd: "/tmp/pi",
  isIdle: () => true,
  hasPendingMessages: () => false,
  sessionManager: { getSessionId: () => 1, getEntries: () => entries, getBranch: () => entries },
  model: { api: "openai-completions", provider: "spark-ds41f" },
  modelRegistry: {
    streamSimple(m, c, o) {
      requests.push([c, o]);
      return {
        result: async () => {
          if (delay) await delay;
          return { stopReason: "stop", content: [{ type: "text", text: response }] };
        },
      };
    },
  },
};
const events = {},
  cmd = {};
const pi = {
  on: (k, v) => (events[k] = v),
  registerCommand: (k, v) => (cmd[k] = v),
  getSessionName: () => name,
  setSessionName: (n) => {
    name = n;
    entries.push({ type: "session_info", name });
    events.session_info_changed({ name }, ctx);
  },
  appendEntry: (customType, data) => entries.push({ type: "custom", customType, data }),
};
const init = (await import("../extensions/auto-session-name/index.ts")).default;
init(pi);
function start() {
  events.session_start({}, ctx);
}
function ask(content) {
  events.agent_start();
  const message = { role: "user", content };
  events.message_start({ message }, ctx);
  entries.push({ type: "message", message });
  entries.push({
    type: "message",
    message: {
      role: "assistant",
      stopReason: "stop",
      content: [
        { type: "thinking", thinking: "SECRET" },
        { type: "text", text: "The extension uses a local heuristic" },
      ],
    },
  });
  events.agent_settled({}, ctx);
}
async function idle() {
  mock.timers.tick(2600);
  await new Promise((r) => setImmediate(r));
}
start();
ask("hello");
await idle();
assert.equal(name, undefined);
ask("can you improve the Pi session titles?");
assert.ok(name.includes("session"));
assert.equal(requests.length, 0);
await idle();
assert.equal(name, response);
assert.equal(requests.length, 1);
assert(!requests[0][0].messages[0].content.includes("SECRET"));
assert.equal(requests[0][1].maxTokens, 24);
for (const t of [
  "yes",
  "how does it work?",
  "proceed please",
  "can you make this better?",
  "continue",
]) {
  ask(t);
  await idle();
}
assert.equal(requests.length, 1);
response = "fix-postgres-connection-timeout";
ask("fix postgres connection timeout");
await idle();
assert.equal(name, response);
start();
ask("build a brand new web application");
await idle();
assert.equal(requests.length, 2);
pi.setSessionName("Personal");
start();
ask("install another search engine");
await idle();
assert.equal(name, "Personal");
response = "install-search-engine";
await cmd.retitle.handler("", ctx);
assert.equal(name, response);
entries = [];
name = undefined;
start();
let resolve;
delay = new Promise((r) => (resolve = r));
ask("Implement a brand new feature");
await idle();
pi.setSessionName("Manual");
resolve();
await idle();
assert.equal(name, "Manual");
delay = undefined;
entries = [];
name = undefined;
start();
ask("review the payment handling code");
ask("update the checkout documentation");
await idle();
const before = requests.length;
assert.equal(before, 5);
assert.equal(requests.at(-1)[1].maxRetries, 0);
assert.equal(requests.at(-1)[1].onPayload({}).thinking.type, "disabled");
assert(Buffer.byteLength(requests.at(-1)[0].messages[0].content) <= 720);
mock.timers.reset();
