import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { createJobs } from "../extensions/background-jobs/manager.ts";

const result = text => ({ content: [{ type: "text", text }] });
function setup() {
  const counts = [], events = [];
  const jobs = createJobs(n => counts.push(n), job => events.push(job.state), 5);
  function start(run, signal, update) {
    const request = { command: "sleep 10", run, signal, update };
    jobs.submit(request);
    return request.result;
  }
  return { jobs, counts, events, start };
}

test("short bash commands preserve native results, errors and updates", async () => {
  const { start, counts, events } = setup();
  const out = { ...result("exit 2"), isError: true };
  const updates = [];
  assert.equal(await start(async (_, update) => { update(out); return out; }, undefined, r => updates.push(r)), out);
  assert.deepEqual(updates, [out]);
  await assert.rejects(start(async () => { throw Error("timeout"); }), /timeout/);
  assert.deepEqual([counts, events], [[], []]);
});

test("a single invocation hands off, stays observable, and survives later turn aborts", async () => {
  const { start, counts, events, jobs } = setup();
  const turn = new AbortController();
  const work = Promise.withResolvers();
  let calls = 0, publish, child;
  const updates = [];
  const handoff = await start((signal, update) => {
    calls++;
    child = signal;
    publish = update;
    update(result("first"));
    return work.promise;
  }, turn.signal, r => updates.push(r));
  assert.equal(handoff.details.backgroundJob, 1);
  assert.match(jobs.inspect(1), /first/);
  turn.abort();
  assert.equal(child.aborted, false);
  publish(result("second"));
  assert.match(jobs.inspect(1), /second/);
  assert.equal(updates.length, 1);
  assert.equal((await start(async () => result("other"))).content[0].text, "other");
  work.resolve(result("finished"));
  await tick();
  assert.equal(calls, 1);
  assert.deepEqual(counts, [1, 0]);
  assert.deepEqual(events, ["done"]);
  assert.match(jobs.inspect(1), /finished/);
});

test("nonzero exits and timeouts both report failure", async () => {
  const { start, events, jobs } = setup();
  const exit = Promise.withResolvers(), timeout = Promise.withResolvers();
  await Promise.all([start(() => exit.promise), start(() => timeout.promise)]);
  exit.resolve({ ...result("exit 3"), isError: true });
  timeout.reject(Error("timed out"));
  await tick();
  assert.deepEqual(events, ["failed", "failed"]);
  assert.match(jobs.inspect(1), /exit 3/);
  assert.match(jobs.inspect(2), /timed out/);
});

test("foreground escape, job cancellation and shutdown target the right process", async () => {
  const { start, events, jobs } = setup();
  let stops = 0;
  const run = signal => new Promise((_, reject) => signal.addEventListener("abort", () => {
    stops++;
    reject(Error("aborted"));
  }));
  const esc = new AbortController();
  const early = start(run, esc.signal);
  esc.abort();
  await assert.rejects(early, /aborted/);
  await Promise.all([start(run), start(run)]);
  jobs.inspect(1, true);
  await tick();
  assert.match(jobs.inspect(2), /running/);
  jobs.close();
  await tick();
  assert.equal(stops, 3);
  assert.deepEqual(events, ["cancelled"]);
  assert.equal(start(run), undefined);
});
