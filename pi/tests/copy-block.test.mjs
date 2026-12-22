import assert from "node:assert/strict";
import test from "node:test";
import { copyBlock } from "../extensions/copy-block/picker.ts";

function reply(text, role = "assistant") {
  return { type: "message", message: { role, content: [{ type: "text", text }] } };
}

async function run(entries, args = "", choices = [], fail = false) {
  const copies = [], menus = [], notices = [];
  await copyBlock(args, {
    sessionManager: { getBranch: () => entries },
    ui: { notify: (...args) => notices.push(args) },
  }, async text => {
    if (fail) throw new Error("unavailable");
    copies.push(text);
  }, async (title, labels) => {
    menus.push([title, labels]);
    return labels[choices.shift()];
  });
  return { copies, menus, notices };
}

test("copy markdown interiors in source order, preserving whitespace", async () => {
  const entries = [reply("> first\n>\n> second\n\n````ts\n  ```  \n````\n\n~~~\nλ\n~~~\n\n    indented\n      line")];
  for (const [i, expected] of ["first\n\nsecond", "  ```  ", "λ", "indented\n  line"].entries()) {
    assert.deepEqual((await run(entries, String(i + 1))).copies, [expected]);
  }
});
test("nested code in quotes and lists is separately selectable", async () => {
  const entries = [reply("> ~~~js\n> a()\n> ~~~\n\n- item\n\n  ~~~\n  b()\n  ~~~")];
  assert.deepEqual((await run(entries, "", [1])).copies, ["a()"]);
  assert.deepEqual((await run(entries, "", [2])).copies, ["b()"]);
});
test("browse older replies and ignore non-assistant text and inline code", async () => {
  const entries = [reply("> old"), reply("> new"), reply("`inline`"), reply("> secret", "toolResult")];
  const result = await run(entries, "", [1, 0]);
  assert.deepEqual(result.copies, ["old"]);
  assert.match(result.menus[0][1][0], /new/);
});
test("cancel, empty replies, invalid numbers and clipboard failures", async () => {
  const entries = [reply("> hello")];
  for (const args of ["", "0", "2", "abc"]) assert.deepEqual((await run(entries, args)).copies, []);
  assert.deepEqual((await run([reply("~~~\n~~~")])).menus, []);
  assert.equal((await run(entries, "1", [], true)).notices[0][1], "error");
});
