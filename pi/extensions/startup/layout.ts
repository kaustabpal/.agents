import type { Theme } from "@earendil-works/pi-coding-agent";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

import { bold, fitToWidth } from "./helpers.js";
import type { HostStats } from "./stats.js";
import { plate } from "../orbit.js";

export interface BootPanelInput {
  theme: Theme;
  host: HostStats;
  clock: string;
  termWidth: number;
}

type Paint = (s: string) => string;
type Run = readonly [text: string, paint: Paint];
interface Row {
  tag: string;
  runs: Run[];
}

const TAG_WIDTH = 4;
/** `│   ` + `[ok]` + ` ` + tag + ` ` = columns used before a row's content. */
const ROW_PREFIX = 4 + 4 + 1 + TAG_WIDTH + 1;
const MAX_BRANCHES = 4;

function runWidth(runs: Run[]): number {
  return runs.reduce((sum, [text]) => sum + visibleWidth(text), 0);
}

function buildRows(theme: Theme, host: HostStats, width: number): Row[] {
  const text = (s: string) => theme.fg("text", s);
  const dim = (s: string) => theme.fg("dim", s);
  const hot = (s: string) => theme.fg("accent", s);
  const key = (s: string) => theme.fg("warning", s);
  const good = (s: string) => theme.fg("success", s);
  const bad = (s: string) => theme.fg("error", s);
  const sep = (): Run => [" │ ", key];

  const hostRuns: Run[] = [
    [host.os, text], [` ${host.arch}`, text], sep(),
    [`${host.cores} cores`, text], sep(),
    ["load ", dim], [host.load, text], sep(),
    ["up ", dim], [host.uptime, text],
  ];

  const sysRuns: Run[] = [
    ["mem ", dim], [host.memFree, text], [" free of ", dim], [host.memTotal, text],
    sep(),
    ["disk ", dim], [host.diskFree, text], [" free of ", dim], [host.diskTotal, text],
  ];

  const git = host.git;
  const gitRuns: Run[] = [];
  if (git.repo) {
    gitRuns.push([git.detached ? `${git.branch} (detached)` : git.branch, hot]);
    if (git.ahead > 0) gitRuns.push([` ↑${git.ahead}`, good]);
    if (git.behind > 0) gitRuns.push([` ↓${git.behind}`, bad]);
    const dirty = git.staged + git.unstaged + git.untracked;
    if (dirty === 0) {
      gitRuns.push(sep(), ["clean", good]);
    } else {
      if (git.staged > 0) gitRuns.push(sep(), [`${git.staged} staged`, key]);
      if (git.unstaged > 0) gitRuns.push(sep(), [`${git.unstaged} modified`, key]);
      if (git.untracked > 0) gitRuns.push(sep(), [`${git.untracked} untracked`, key]);
    }
    if (git.branches.length > 1) {
      // Show the most recently committed branches, as many as fit, then "+N".
      const budget = width - ROW_PREFIX - runWidth(gitRuns);
      const candidates = git.branches.slice(0, MAX_BRANCHES);
      const branchRuns: Run[] = [sep(), ["branches ", dim]];
      let omitted = git.branches.length;
      for (let i = 0; i < candidates.length; i++) {
        const name = candidates[i];
        const current = name === git.branch;
        const gap: Run[] = i === 0 ? [] : [["  ", dim]];
        const piece: Run[] = [...gap, [current ? `${name}*` : name, current ? hot : text]];
        const reserved = omitted - 1 > 0 ? `  +${omitted - 1}`.length : 0;
        if (runWidth(branchRuns) + runWidth(piece) + reserved > budget) break;
        branchRuns.push(...piece);
        omitted--;
      }
      if (branchRuns.length > 2) {
        if (omitted > 0) branchRuns.push([`  +${omitted}`, dim]);
        gitRuns.push(...branchRuns);
      }
    }
  } else {
    gitRuns.push(["not a git repository", dim]);
  }

  return [
    { tag: "HOST", runs: hostRuns },
    { tag: "SYS", runs: sysRuns },
    { tag: "GIT", runs: gitRuns },
  ];
}

function renderRow(theme: Theme, row: Row, width: number): string {
  const rail = theme.fg("border", "│   ");
  const glyph = theme.fg("success", "[ok]");
  const tag = theme.fg("accent", fitToWidth(row.tag, TAG_WIDTH));
  const content = row.runs.map(([text, paint]) => paint(text)).join("");
  const line = `${rail}${glyph} ${tag} ${content}`;
  return visibleWidth(line) > width ? truncateToWidth(line, width, "…") : line;
}

function banner(theme: Theme, clock: string, width: number): string {
  const rail = (s: string) => theme.fg("border", s);
  const hot = (s: string) => theme.fg("accent", s);
  const dim = (s: string) => theme.fg("dim", s);
  const left = rail("┏━ ") + plate((s) => bold(hot(s)), "PI") + dim(` v${VERSION}`) + rail(" ");
  const right = rail(" ") + dim(`${clock} IST`) + rail(" ━┓");
  if (width < 46) return truncateToWidth(rail(`┏${"━".repeat(Math.max(0, width - 2))}┓`), width, "");
  const fill = width - visibleWidth(left) - visibleWidth(right);
  if (fill < 0) return truncateToWidth(left, width, "…");
  return left + rail("━".repeat(fill)) + right;
}

function bottomLine(theme: Theme, cwd: string, width: number): string {
  const rail = (s: string) => theme.fg("border", s);
  const hot = (s: string) => theme.fg("accent", s);
  const dim = (s: string) => theme.fg("dim", s);
  const text = (s: string) => theme.fg("text", s);
  const head = rail("┗━ ") + hot("ready") + rail(" ");
  const tail = dim(" ▸ ") + text(cwd) + rail(" ");
  const end = rail("━┛");
  const fill = width - visibleWidth(head) - visibleWidth(tail) - visibleWidth(end);
  if (fill >= 0) return head + tail + rail("━".repeat(fill)) + end;
  return truncateToWidth(head + tail + end, width, "…");
}

export function renderBootPanel(input: BootPanelInput): string[] {
  const { theme, host, clock, termWidth } = input;
  if (termWidth < 24) return [];
  const width = termWidth;
  const spacer = theme.fg("border", "│");
  const rows = buildRows(theme, host, width);
  const lines: string[] = [banner(theme, clock, width), spacer];
  for (const row of rows) {
    lines.push(renderRow(theme, row, width), spacer);
  }
  lines.push(bottomLine(theme, host.workspace.path, width));
  return lines;
}
