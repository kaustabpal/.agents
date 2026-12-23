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
const { bootClock, collectHostStats } = await import("../extensions/startup/stats.ts");
hooks.deregister();

const theme = { fg: (_, s) => "\x1b[33m" + s + "\x1b[39m" };
const host = {
  os: "macOS 27.3", arch: "arm64", cores: 10, load: "1.62 1.41 1.24", uptime: "3d 4h",
  memFree: "6.1 GB", memTotal: "16.0 GB", diskFree: "47 GB", diskTotal: "228 GB",
  git: {
    repo: true, branch: "main", detached: false, ahead: 2, behind: 1,
    staged: 1, unstaged: 3, untracked: 2,
    branches: ["main", "feature/x", "dev", "old", "wip"],
    lastCommit: "564945f", lastSubject: "Pin the shared Eko core revision", lastWhen: "75 minutes ago",
  },
  workspace: { path: "~/Developer/eko", name: "eko", stack: "node·pnpm", entries: 18 },
};

function panel(width, extra = {}) {
  return renderBootPanel({
    theme, host, clock: "23:04", termWidth: width, ...extra,
  }).map(plain);
}

test("panel shows HOST, SYS and GIT as single lines with breathing room", () => {
  const lines = panel(120);
  assert.equal(lines.length, 9, "banner + 3 rows + 4 spacers + bottom");
  for (const i of [1, 3, 5, 7]) assert.equal(lines[i], "│", "spacer at line " + i);
  assert.ok(lines[0].includes("┏━  PI  v1.11.0"), lines[0]);
  assert.ok(lines[0].includes("23:04 IST"), lines[0]);
  assert.equal(lines[2], "│   [ok] HOST macOS 27.3 arm64 │ 10 cores │ load 1.62 1.41 1.24 │ up 3d 4h");
  assert.equal(lines[4], "│   [ok] SYS  mem 6.1 GB free of 16.0 GB │ disk 47 GB free of 228 GB");
  assert.equal(lines[6], "│   [ok] GIT  main ↑2 ↓1 │ 1 staged │ 3 modified │ 2 untracked │ branches main*  feature/x  dev  old  +1");
  assert.ok(lines[8].startsWith("┗━ ready  ▸ ~/Developer/eko "), lines[8]);
  assert.ok(lines[8].endsWith("━┛"), lines[8]);
  assert.ok(!lines[8].includes("entries") && !lines[8].includes("node·pnpm"), lines[8]);
  assert.ok(!lines.join("\n").includes("AGENT"));
});

test("git row shows only the branches that fit, most recent capped at four", () => {
  const narrow = panel(80);
  assert.ok(!narrow[6].includes("branches"), narrow[6]);
  const many = panel(200, { host: { ...host, git: { ...host.git, branches: ["main", "b", "c", "d", "e", "f", "g"] } } });
  assert.ok(many[6].includes("branches main*  b  c  d  +3"), many[6]);
});

test("stat rows align under the heading", () => {
  const lines = panel(120);
  const headingColumn = lines[0].indexOf("PI");
  for (const line of [lines[2], lines[4], lines[6]]) {
    assert.equal(line.indexOf("[ok]"), headingColumn, line);
  }
});

test("clean and non-repo git states render plainly", () => {
  const clean = panel(120, { host: { ...host, git: { ...host.git, staged: 0, unstaged: 0, untracked: 0 } } });
  assert.ok(clean[6].startsWith("│   [ok] GIT  main ↑2 ↓1 │ clean"), clean[6]);
  assert.ok(!clean[6].includes("564945f"), "last commit is not shown");
  const none = panel(120, { host: { ...host, git: { ...host.git, repo: false } } });
  assert.equal(none[6], "│   [ok] GIT  not a git repository");
});

test("boot panel hides below 24 columns and fits every width", () => {
  assert.deepEqual(panel(23), []);
  for (let w = 24; w <= 150; w++) {
    for (const line of panel(w)) {
      assert.ok(plain(line).length <= w, `width ${w}: ${plain(line)}`);
    }
  }
});

test("boot clock is formatted in IST", () => {
  assert.equal(bootClock(new Date("2026-12-23T17:34:00Z")), "23:04");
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
    assert.deepEqual(stats.git.branches, ["main"]);
    assert.equal(stats.workspace.stack, "node·pnpm");
    assert.equal(stats.workspace.entries, 5);
    assert.notEqual(stats.diskTotal, "?");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
