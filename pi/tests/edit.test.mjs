import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Use Pi's own loader and schema validator, including its peer dependency aliases.
const install = join(homedir(), ".pi/agent/install");
const modules =
  process.env.PI_TEST_MODULES ??
  join(install, "releases", readFileSync(join(install, "current-version"), "utf8").trim(), "node_modules");
const { loadExtensions } = await import(
  join(modules, "@earendil-works/pi-coding-agent/dist/core/extensions/loader.js")
);
const { validateToolArguments } = await import(
  join(modules, "@earendil-works/pi-ai/dist/utils/validation.js")
);
const cwd = mkdtempSync(join(tmpdir(), "pi-edit-"));
after(() => rmSync(cwd, { recursive: true, force: true }));
process.env.PI_CODING_AGENT_DIR = join(cwd, "agent");
mkdirSync(process.env.PI_CODING_AGENT_DIR);
writeFileSync(join(process.env.PI_CODING_AGENT_DIR, "hashline.json"), '{"hashLength":3,"replaceText":true}');
delete process.env.CALIPER_EDIT;
const {
  extensions: [ext],
  errors,
} = await loadExtensions(
  [fileURLToPath(new URL("../extensions/styled-outputs/index.ts", import.meta.url))],
  cwd,
);
assert.deepEqual(errors, []);
let seq = 0;
function fixture(content = "first\nsecond\nthird\n") {
  const path = "sample-" + ++seq + ".txt";
  const dest = join(cwd, path);
  writeFileSync(dest, content);
  const invoke = async (name, args, change, session = path) => {
    const ctx = { cwd, sessionManager: { getSessionId: () => session } };
    const tool = ext.tools.get(name).definition;
    const event = { toolName: name, toolCallId: String(++seq), args: { path, ...args } };
    for (const f of ext.handlers.get("tool_execution_start") ?? []) await f(event, ctx);
    try {
      const params = validateToolArguments(tool, { arguments: tool.prepareArguments(event.args) });
      change?.(params);
      return (await tool.execute(event.toolCallId, params, undefined, undefined, ctx)).content[0].text;
    } finally {
      for (const f of ext.handlers.get("tool_execution_end") ?? []) await f(event, ctx);
    }
  };
  return {
    read: (args = {}) => invoke("read", args),
    edit: (edits, ...args) => invoke("edit", { edits }, ...args),
    disk: () => readFileSync(dest, "utf8"),
    write: (s) => writeFileSync(dest, s),
  };
}
const replace = (pos, value = "ok") => ({ op: "replace", pos, lines: [value] });

test("real read, single-object dialect, JSON and native text replacements", async () => {
  for (const shape of [(x) => x, JSON.stringify, (x) => [x], (x) => JSON.stringify([x])]) {
    const f = fixture();
    await f.read();
    await f.edit(shape({ oldText: "second", newText: "ok" }));
    assert.equal(f.disk(), "first\nok\nthird\n");
  }
});
test("invalid or incomplete requests never apply a prefix", async () => {
  const f = fixture();
  for (const bad of [[], null, '[{"oldText":"first","newText":"ok"},', { oldText: "first" }, [null]]) {
    await assert.rejects(f.edit(bad));
    assert.equal(f.disk(), "first\nsecond\nthird\n");
  }
});
test("refuse partial batches from tool hooks and accept complete batches", async () => {
  const f = fixture();
  await f.read();
  const edits = [
    { oldText: "first", newText: "1" },
    { oldText: "third", newText: "3" },
  ];
  await assert.rejects(
    f.edit(edits, (p) => p.edits.pop()),
    /modified the requested batch/,
  );
  await assert.rejects(
    f.edit(edits, (p) => (p.edits[0].newText = "X")),
    /modified the requested batch/,
  );
  assert.equal(f.disk(), "first\nsecond\nthird\n");
  await f.edit(edits);
  assert.equal(f.disk(), "1\nsecond\n3\n");
});
test("repair only a complete unique line at the given position, preserving BOM and CRLF", async () => {
  const f = fixture("\uFEFFfirst\r\nsecond\r\nthird\r\n");
  await f.read();
  await f.edit([replace("2#ZZZ:second")]);
  assert.equal(f.disk(), "\uFEFFfirst\r\nok\r\nthird\r\n");
});
test("bare stale anchor gives bounded observed context without writing", async () => {
  const f = fixture();
  await f.read();
  for (const ref of ["2#ZZZ", "2#ZZZ:sec", "2#ZZZ:third", "2#?:second..."]) {
    await assert.rejects(f.edit([replace(ref)]), /Previously read lines.*\n2#\w+:second/);
  }
  assert.equal(f.disk(), "first\nsecond\nthird\n");
});
test("refuse duplicate, unobserved, other-session and externally changed lines", async () => {
  const dup = fixture("second\nsecond\n");
  await dup.read();
  await assert.rejects(dup.edit([replace("2#ZZZ:second")]));
  assert.equal(dup.disk(), "second\nsecond\n");
  const f = fixture();
  await f.read({ limit: 1 });
  const fail = (e) => !e.message.includes("Previously read lines");
  await assert.rejects(f.edit([replace("2#ZZZ:second")]), fail);
  await f.read();
  await assert.rejects(f.edit([replace("2#ZZZ:second")], undefined, "different"), fail);
  f.write("first\nsecond\nexternal\n");
  await assert.rejects(f.edit([replace("2#ZZZ:second")]), fail);
  assert.equal(f.disk(), "first\nsecond\nexternal\n");
});
test("no partial recovery, no unseen range and no repeat inserts", async () => {
  const f = fixture();
  await f.read({ limit: 1 });
  await f.read({ offset: 3 });
  await assert.rejects(f.edit([{ ...replace("1#ZZZ:first"), end: "3#ZZZ:third" }]), /E_UNVERIFIED_RANGE/);
  await f.read();
  await assert.rejects(f.edit([replace("1#ZZZ:first"), replace("3#ZZZ")]));
  assert.equal(f.disk(), "first\nsecond\nthird\n");
  const insert = [{ op: "insert_after", pos: "2#ZZZ:second", lines: ["added"] }];
  await f.edit(insert);
  await assert.rejects(f.edit(insert));
  assert.equal(f.disk(), "first\nsecond\nadded\nthird\n");
});
test("a correct hash never overrides a conflicting content hint", async () => {
  const f = fixture();
  const ref = (await f.read()).split("\n")[1].split(":")[0];
  await assert.rejects(f.edit([replace(ref + ":wrong content")]), /Previously read lines/);
  assert.equal(f.disk(), "first\nsecond\nthird\n");
});
test("the retry hint is usable with no reread", async () => {
  const f = fixture();
  await f.read();
  let ref;
  await assert.rejects(f.edit([replace("2#ZZZ")]), (err) => {
    ref = err.message.match(/\n(2#\w+):second/)?.[1];
    return !!ref;
  });
  await f.edit([replace(ref)]);
  assert.equal(f.disk(), "first\nok\nthird\n");
});

function anchor(text, line) {
  const ref = text.match(new RegExp("^\\+ (\\d+#\\w+):" + line + "$", "m"))?.[1];
  assert.ok(ref, text.slice(0, 300));
  return ref;
}
test("distant edits provide both fresh references and no deleted hashes", async () => {
  const lines = Array.from({ length: 60 }, (_, i) => "item " + i);
  const f = fixture(lines.join("\r\n") + "\r\n");
  await f.read();
  const out = await f.edit([
    { oldText: "item 10", newText: "alpha\nbeta" },
    { oldText: "item 50", newText: "gamma" },
  ]);
  assert.match(out, /^- item 10$/m);
  assert.doesNotMatch(out, /^- \d+#/m);
  assert.doesNotMatch(out, /item 30/);
  await f.edit([replace(anchor(out, "beta"), "B"), replace(anchor(out, "gamma"), "G")]);
  lines[50] = "G";
  lines[10] = "alpha\r\nB";
  assert.equal(f.disk(), lines.join("\r\n") + "\r\n");
});

test("bounded insertion gives usable edges without granting the hidden span", async () => {
  const f = fixture();
  const pos = (await f.read()).split(":")[0].trim();
  const lines = Array.from({ length: 200 }, (_, i) => "inserted " + i);
  const out = await f.edit([{ op: "insert_after", pos, lines }]);
  assert.ok(Buffer.byteLength(out) <= 4096);
  assert.match(out, /Omitted \d+ changed lines/);
  const a = anchor(out, "inserted 0"),
    b = anchor(out, "inserted 199");
  await assert.rejects(f.edit([{ ...replace(a), end: b }]), /E_UNVERIFIED_RANGE/);
  await f.edit([replace(a, "A"), replace(b, "B")]);
  lines[0] = "A";
  lines[199] = "B";
  assert.equal(f.disk(), ["first", ...lines, "second", "third", ""].join("\n"));
});

test("deletion returns surviving context and corrected edits get feedback", async () => {
  const f = fixture();
  await f.read();
  const out = await f.edit([{ op: "replace", pos: "2#ZZZ:second", lines: [] }]);
  assert.match(out, /^- second$/m);
  const pos = out.match(/^  (2#\w+):third$/m)?.[1];
  assert.ok(pos, out);
  await f.edit([replace(pos)]);
  assert.equal(f.disk(), "first\nok\n");
});

test("oversize Unicode lines never produce partial anchors", async () => {
  const f = fixture();
  await f.read();
  const huge = "🧩".repeat(3000);
  const out = await f.edit([{ oldText: "second", newText: huge }]);
  assert.ok(Buffer.byteLength(out) <= 4096);
  assert.match(out, /Omitted 1 changed line/);
  assert.doesNotMatch(out, /🧩|2#/);
  await assert.rejects(f.edit([replace("2#ZZZ:" + huge)]));
  assert.equal(f.disk(), "first\n" + huge + "\nthird\n");
});
