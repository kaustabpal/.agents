import type { Theme } from "@earendil-works/pi-coding-agent";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

import { bold } from "./helpers.js";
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
interface Section {
  title: string;
  lines: Run[][];
}

const SUBJECT_WIDTH = 42;

/** "75 minutes ago" -> "75m ago" so the git line stays compact. */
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

function buildSections(theme: Theme, host: HostStats): Section[] {
  const text = (s: string) => theme.fg("text", s);
  const dim = (s: string) => theme.fg("dim", s);
  const hot = (s: string) => theme.fg("accent", s);
  const key = (s: string) => theme.fg("warning", s);
  const good = (s: string) => theme.fg("success", s);
  const bad = (s: string) => theme.fg("error", s);
  const sep = (): Run => [" · ", dim];

  const hostLines: Run[][] = [
    [[host.os, text], [` ${host.arch}`, text]],
    [
      [`${host.cores} cores`, text], sep(),
      ["load ", dim], [host.load, text], sep(),
      ["up ", dim], [host.uptime, text],
    ],
  ];

  const sysLines: Run[][] = [
    [["mem ", dim], [host.memFree, text], [" free of ", dim], [host.memTotal, text]],
    [["disk ", dim], [host.diskFree, text], [" free of ", dim], [host.diskTotal, text]],
  ];

  const git = host.git;
  const gitLines: Run[][] = [];
  if (git.repo) {
    const branchLine: Run[] = [[git.detached ? `${git.branch} (detached)` : git.branch, hot]];
    if (git.ahead > 0) branchLine.push([` ↑${git.ahead}`, good]);
    if (git.behind > 0) branchLine.push([` ↓${git.behind}`, bad]);
    gitLines.push(branchLine);

    const dirty = git.staged + git.unstaged + git.untracked;
    if (dirty === 0) {
      gitLines.push([["clean", good]]);
    } else {
      const parts: Array<[label: string, count: number]> = [
        ["staged", git.staged],
        ["modified", git.unstaged],
        ["untracked", git.untracked],
      ];
      const changeLine: Run[] = [];
      for (const [label, count] of parts) {
        if (count === 0) continue;
        if (changeLine.length > 0) changeLine.push(sep());
        changeLine.push([`${count} ${label}`, key]);
      }
      gitLines.push(changeLine);
    }

    if (git.lastCommit) {
      gitLines.push([
        [git.lastCommit, key],
        [` ${clip(git.lastSubject, SUBJECT_WIDTH)}`, text],
        [` ${shortWhen(git.lastWhen)}`, dim],
      ]);
    } else {
      gitLines.push([["no commits yet", dim]]);
    }
  } else {
    gitLines.push([["not a git repository", dim]]);
  }

  return [
    { title: "HOST", lines: hostLines },
    { title: "SYS", lines: sysLines },
    { title: "GIT", lines: gitLines },
  ];
}

function fitLine(line: string, width: number): string {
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
  const rail = (s: string) => theme.fg("border", s);
  const hot = (s: string) => theme.fg("accent", s);
  const spacer = rail("│");
  const heading = (title: string) => rail("│   ") + bold(hot(title));
  const detail = (runs: Run[]) => fitLine(rail("│       ") + runs.map(([text, paint]) => paint(text)).join(""), width);

  const lines: string[] = [banner(theme, clock, width), spacer];
  const sections = buildSections(theme, host);
  for (const section of sections) {
    lines.push(fitLine(heading(section.title), width));
    for (const line of section.lines) lines.push(detail(line));
    lines.push(spacer);
  }
  lines.push(bottomLine(theme, host.workspace, width));
  return lines;
}
