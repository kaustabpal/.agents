import type { Theme } from "@earendil-works/pi-coding-agent";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

import { fitToWidth } from "./helpers.js";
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
  plain: string;
}

const TAG_WIDTH = 4;
const SUBJECT_WIDTH = 42;

function makeRow(tag: string, runs: Run[]): Row {
  return { tag, runs, plain: runs.map(([text]) => text).join("") };
}

/** "75 minutes ago" -> "75m ago" so the git row stays compact. */
function shortWhen(when: string): string {
  return when
    .replace(/(\d+) seconds? ago/, "$1s ago")
    .replace(/(\d+) minutes? ago/, "$1m ago")
    .replace(/(\d+) hours? ago/, "$1h ago")
    .replace(/(\d+) days? ago/, "$1d ago")
    .replace(/(\d+) weeks? ago/, "$1w ago")
    .replace(/(\d+) months? ago/, "$1mo ago")
    .replace(/(\d+) years? ago/, "$1y ago");
}

/** Clip a plain string to `max` columns, adding an ellipsis when cut. */
function clip(text: string, max: number): string {
  if (visibleWidth(text) <= max) return text;
  if (max <= 1) return truncateToWidth(text, Math.max(0, max), "");
  return `${truncateToWidth(text, max - 1, "")}…`;
}

function buildRows(theme: Theme, host: HostStats): Row[] {
  const text = (s: string) => theme.fg("text", s);
  const dim = (s: string) => theme.fg("dim", s);
  const hot = (s: string) => theme.fg("accent", s);
  const key = (s: string) => theme.fg("warning", s);
  const good = (s: string) => theme.fg("success", s);
  const bad = (s: string) => theme.fg("error", s);
  const sep = (): Run => [" · ", dim];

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
    if (git.lastCommit) {
      gitRuns.push(
        sep(),
        [git.lastCommit, key],
        [` ${clip(git.lastSubject, SUBJECT_WIDTH)}`, text],
        [` ${shortWhen(git.lastWhen)}`, dim],
      );
    } else {
      gitRuns.push(sep(), ["no commits yet", dim]);
    }
  } else {
    gitRuns.push(["not a git repository", dim]);
  }

  return [
    makeRow("HOST", hostRuns),
    makeRow("SYS", sysRuns),
    makeRow("GIT", gitRuns),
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
  const left = rail("┏━ ") + plate(hot, "PI") + dim(` v${VERSION}`) + rail(" ");
  const right = rail(" ") + dim(`${clock} IST`) + rail(" ━┓");
  if (width < 46) return truncateToWidth(rail(`┏${"━".repeat(Math.max(0, width - 2))}┓`), width, "");
  const fill = width - visibleWidth(left) - visibleWidth(right);
  if (fill < 0) return truncateToWidth(left, width, "…");
  return left + rail("━".repeat(fill)) + right;
}

function bottomLine(theme: Theme, workspace: HostStats["workspace"], width: number): string {
  const rail = (s: string) => theme.fg("border", s);
  const hot = (s: string) => theme.fg("accent", s);
  const dim = (s: string) => theme.fg("dim", s);
  const text = (s: string) => theme.fg("text", s);
  const head = rail("┗━ ") + hot("ready") + rail(" ");
  const parts: string[] = [text(workspace.path)];
  if (workspace.stack) parts.push(text(workspace.stack));
  parts.push(text(`${workspace.entries} entries`));
  const tail = dim(" ▸ ") + parts.join(dim(" · ")) + rail(" ");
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
  const rows = buildRows(theme, host);
  const lines: string[] = [banner(theme, clock, width), spacer];
  for (const row of rows) {
    lines.push(renderRow(theme, row, width), spacer);
  }
  lines.push(bottomLine(theme, host.workspace, width));
  return lines;
}
