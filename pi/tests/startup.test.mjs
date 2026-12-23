import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
        export const truncateToWidth = (text, width, ellipsis = "") => {
          const body = plain(text);
          if (body.length <= width) return text;
          const cut = Math.max(0, width - ellipsis.length);
          return body.slice(0, cut) + ellipsis;
        };
      `;
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(stub) };
    }
    if (name.startsWith(".") && name.endsWith(".js") && ctx.parentURL?.endsWith(".ts")) {
      return next(name.replace(/\.js$/, ".ts"), ctx);
    }
    return next(name, ctx);
  },
});
const { renderBootPanel } = await import("../extensions/startup/layout.ts");
const { collectHostStats, collectAgentStats } = await import("../extensions/startup/stats.ts");
hooks.deregister();

const theme = { fg: (_, s) => "\x1b[33m" + s + "\x1b[39m" };
const keys = {
  "app.model.cycleForward": "ctrl+p", "app.thinking.cycle": "shift+tab",
  "chat-mode.toggle": "ctrl+shift+c", "plan-mode.toggle": "ctrl+shift+l",
};
const host = {
  os: "macOS 27.3", arch: "arm64", cores: 10, load: "1.62 1.41 1.24", uptime: "3d 4h",
  memFree: "6.1 GB", memTotal: "16.0 GB", diskFree: "47 GB", diskTotal: "228 GB",
  git: {
    repo: true, branch: "main", detached: false, ahead: 2, behind: 1,
    staged: 1, unstaged: 3, untracked: 2,
    lastCommit: "564945f", lastSubject: "Pin the shared Eko core revision", lastWhen: "75 minutes ago",
  },
  workspace: { path: "~/Developer/eko", name: "eko", stack: "node·pnpm", entries: 18 },
};
const agent = { model: "deepseek-v4.1-flash", provider: "spark-ds41f", thinking: "low", clock: "23:04" };

function panel(width, extra = {}) {
  return renderBootPanel({
    theme, host, agent, termWidth: width, keyMap: keys,
    modes: { chat: false, plan: false }, progress: 1, frame: 0, ...extra,
  }).map(plain);
}

test("boot panel shows host, sys, git, work and agent rows", () => {
  const lines = panel(120);
  assert.equal(lines.length, 7);
  const body = lines.join("\n");
  for (const needle of [
    " PI  BOOT", "23:04 IST",
    "HOST  macOS 27.3 arm64 · 10 cores · load 1.62 1.41 1.24 · up 3d 4h",
    "SYS   mem 6.1 GB free of 16.0 GB · disk 47 GB free of 228 GB",
    "GIT   main ↑2 ↓1 · 1 staged · 3 modified · 2 untracked · 564945f Pin the shared Eko core revision 75m ago",
    "WORK  ~/Developer/eko · node·pnpm · 18 entries",
    "AGENT spark-ds41f/deepseek-v4.1-flash · think low",
    "ready", "/ commands", "ctrl+p model",
  ]) assert.ok(body.includes(needle), needle);
});

test("clean and non-repo git states render plainly", () => {
  const clean = panel(120, { host: { ...host, git: { ...host.git, staged: 0, unstaged: 0, untracked: 0 } } }).join("\n");
  assert.ok(clean.includes("GIT   main ↑2 ↓1 · clean · 564945f"), clean);
  const none = panel(120, { host: { ...host, git: { ...host.git, repo: false } } }).join("\n");
  assert.ok(none.includes("GIT   not a git repository"), none);
});

test("type-on progress reveals rows progressively and ends at ready", () => {
  const start = panel(100, { progress: 0.15, frame: 3 });
  assert.ok(start.some(l => l.includes("booting")));
  assert.ok(start.some(l => l.includes("█")), "active row carries cursor");
  assert.ok(!start.some(l => l.includes("AGENT")), "later rows not shown yet");
  assert.equal(start.length, 3, "banner + one active row + bottom");

  const end = panel(100, { progress: 1, frame: 99 });
  assert.ok(end.some(l => l.includes("ready")));
  assert.ok(!end.some(l => l.includes("booting")));
});

test("boot panel hides below 24 columns and fits every width", () => {
  assert.deepEqual(panel(23), []);
  for (let w = 24; w <= 150; w++) {
    for (const progress of [0.5, 1]) {
      for (const line of panel(w, { progress })) {
        assert.ok(plain(line).length <= w, `width ${w} progress ${progress}: ${plain(line)}`);
      }
    }
  }
});

test("agent stats format the clock in IST", () => {
  const stats = collectAgentStats("m", "p", "high", new Date("2026-12-23T17:34:00Z"));
  assert.equal(stats.clock, "23:04");
  assert.equal(stats.provider, "p");
});

test("host stats detect a dirty git repo and stack", () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-boot-"));
  try {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "package.json"), "{}");
    writeFileSync(join(dir, "pnpm-lock.yaml"), "");
    writeFileSync(join(dir, "tracked.txt"), "v1");
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "add", "."], { cwd: dir });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init"], { cwd: dir });
    writeFileSync(join(dir, "tracked.txt"), "v2");
    writeFileSync(join(dir, "new.txt"), "hi");

    const stats = collectHostStats(dir);
    assert.equal(stats.git.repo, true);
    assert.equal(stats.git.branch, "main");
    assert.equal(stats.git.unstaged, 1);
    assert.equal(stats.git.untracked, 1);
    assert.equal(stats.git.staged, 0);
    assert.equal(stats.git.lastSubject, "init");
    assert.equal(stats.workspace.stack, "node·pnpm");
    assert.equal(stats.workspace.entries, 5);
    assert.notEqual(stats.diskTotal, "?");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
