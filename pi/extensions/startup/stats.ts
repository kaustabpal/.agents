import { execFileSync } from "node:child_process";
import { readdirSync, statfsSync } from "node:fs";
import { arch, cpus, freemem, homedir, loadavg, release, totalmem, type, uptime } from "node:os";
import { basename } from "node:path";

export interface GitStats {
  repo: boolean;
  branch: string;
  detached: boolean;
  ahead: number;
  behind: number;
  staged: number;
  unstaged: number;
  untracked: number;
  /** Short sha of the last commit, or "" when the repo has no commits. */
  lastCommit: string;
  lastSubject: string;
  lastWhen: string;
}

export interface WorkspaceStats {
  /** Home-relative display path. */
  path: string;
  name: string;
  /** Detected project stack, e.g. "node·pnpm", "" when unknown. */
  stack: string;
  /** Non-hidden entries at the top of the directory. */
  entries: number;
}

export interface HostStats {
  os: string;
  arch: string;
  cores: number;
  load: string;
  uptime: string;
  memFree: string;
  memTotal: string;
  diskFree: string;
  diskTotal: string;
  git: GitStats;
  workspace: WorkspaceStats;
}

export interface AgentStats {
  model: string;
  provider: string;
  thinking: string;
  /** Local boot time, e.g. "23:04". */
  clock: string;
}

function run(cmd: string, args: string[], timeoutMs = 350): string | null {
  try {
    return execFileSync(cmd, args, {
      stdio: ["ignore", "pipe", "ignore"],
      timeout: timeoutMs,
      encoding: "utf8",
    }).trimEnd();
  } catch {
    return null;
  }
}

function gib(bytes: number): string {
  const value = bytes / 1024 ** 3;
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} GB`;
}

function formatUptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function osLabel(): string {
  if (process.platform === "darwin") {
    const version = run("sw_vers", ["-productVersion"], 200);
    if (version) return `macOS ${version}`;
    return `macOS ${release()}`;
  }
  if (process.platform === "linux") {
    const out = run("uname", ["-sr"], 200);
    if (out) return out;
  }
  return `${type()} ${release()}`;
}

/** Memory the OS can hand out now: free + inactive + speculative pages on macOS. */
function availableMemory(): number {
  if (process.platform === "darwin") {
    const out = run("vm_stat", [], 250);
    if (out) {
      const pageSize = Number(/page size of (\d+) bytes/.exec(out)?.[1] ?? 0);
      const pages = (label: string): number => {
        const m = new RegExp(`^${label}:\\s+(\\d+)`, "m").exec(out);
        return m ? Number(m[1]) : 0;
      };
      const available = pages("Pages free") + pages("Pages inactive") + pages("Pages speculative");
      if (pageSize > 0 && available > 0) return available * pageSize;
    }
  }
  return freemem();
}

function diskStats(cwd: string): { free: string; total: string } {
  try {
    const fs = statfsSync(cwd);
    const total = Number(fs.blocks) * Number(fs.bsize);
    const free = Number(fs.bavail) * Number(fs.bsize);
    if (Number.isFinite(total) && Number.isFinite(free) && total > 0) {
      return { free: gib(free), total: gib(total) };
    }
  } catch {
    return { free: "?", total: "?" };
  }
}

function emptyGit(): GitStats {
  return {
    repo: false, branch: "", detached: false, ahead: 0, behind: 0,
    staged: 0, unstaged: 0, untracked: 0,
    lastCommit: "", lastSubject: "", lastWhen: "",
  };
}

function gitStats(cwd: string): GitStats {
  if (run("git", ["-C", cwd, "rev-parse", "--is-inside-work-tree"], 250) !== "true") return emptyGit();
  const status = run("git", ["-C", cwd, "status", "--porcelain=v1", "-b", "--untracked-files=normal"], 400);
  if (status === null) return emptyGit();

  const result = emptyGit();
  result.repo = true;
  const lines = status.split("\n");
  let start = 0;
  if (lines[0]?.startsWith("## ")) {
    start = 1;
    const header = lines[0].slice(3).trim();
    result.ahead = Number(/ahead (\d+)/.exec(header)?.[1] ?? 0);
    result.behind = Number(/behind (\d+)/.exec(header)?.[1] ?? 0);
    if (header.includes("(no branch)")) {
      result.detached = true;
      result.branch = run("git", ["-C", cwd, "rev-parse", "--short", "HEAD"], 200) ?? "HEAD";
    } else {
      result.branch = header.replace(/^No commits yet on /, "").replace(/^Initial commit on /, "").split("...")[0].trim() || "main";
    }
  }
  for (const line of lines.slice(start)) {
    if (!line) continue;
    const x = line[0] ?? " ";
    const y = line[1] ?? " ";
    if (x === "?" && y === "?") { result.untracked++; continue; }
    if (x !== " " && x !== "?") result.staged++;
    if (y !== " " && y !== "?") result.unstaged++;
  }

  const commit = run("git", ["-C", cwd, "log", "-1", "--format=%h%x00%cr%x00%s"], 250);
  if (commit) {
    const [sha = "", when = "", subject = ""] = commit.split("\0");
    result.lastCommit = sha;
    result.lastWhen = when;
    result.lastSubject = subject;
  }
  return result;
}

const MARKERS: Array<[file: string, stack: string]> = [
  ["pnpm-lock.yaml", "node·pnpm"],
  ["bun.lock", "node·bun"],
  ["bun.lockb", "node·bun"],
  ["yarn.lock", "node·yarn"],
  ["package-lock.json", "node·npm"],
  ["package.json", "node"],
  ["uv.lock", "python·uv"],
  ["pyproject.toml", "python"],
  ["requirements.txt", "python"],
  ["Cargo.toml", "rust"],
  ["go.mod", "go"],
  ["Package.swift", "swift"],
  ["deno.json", "deno"],
  ["Gemfile", "ruby"],
];

function workspaceStats(cwd: string): WorkspaceStats {
  const home = homedir();
  const display = cwd === home ? "~" : cwd.startsWith(home + "/") ? "~" + cwd.slice(home.length) : cwd;
  let entries: string[] = [];
  try {
    entries = readdirSync(cwd).filter((name) => !name.startsWith("."));
  } catch {}
  let stack = "";
  const set = new Set(entries);
  for (const [file, label] of MARKERS) {
    if (!set.has(file)) continue;
    // A lockfile's stack wins over its plain manifest, e.g. node·pnpm over node.
    if (!stack || label.includes("·")) { stack = label; }
    if (label.includes("·")) break;
  }
  return { path: display, name: basename(cwd), stack, entries: entries.length };
}

export function collectHostStats(cwd: string): HostStats {
  const mem = { free: gib(availableMemory()), total: gib(totalmem()) };
  const disk = diskStats(cwd);
  const load = loadavg().map((n) => n.toFixed(2)).join(" ");
  return {
    os: osLabel(),
    arch: arch(),
    cores: cpus().length,
    load,
    uptime: formatUptime(uptime()),
    memFree: mem.free,
    memTotal: mem.total,
    diskFree: disk.free,
    diskTotal: disk.total,
    git: gitStats(cwd),
    workspace: workspaceStats(cwd),
  };
}

export function collectAgentStats(
  model: string | undefined,
  provider: string | undefined,
  thinking: string | undefined,
  now = new Date(),
): AgentStats {
  const clock = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata",
  }).format(now);
  return {
    model: model?.trim() || "unknown",
    provider: provider?.trim() || "unknown",
    thinking: thinking?.trim() || "",
    clock,
  };
}
