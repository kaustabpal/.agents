import type { Theme } from "@earendil-works/pi-coding-agent";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

import { bold, fitToWidth } from "./helpers.js";
import type { AgentStats, HostStats } from "./stats.js";
import { plate } from "../orbit.js";

export interface KeyMap {
  "app.model.cycleForward": string;
  "app.thinking.cycle": string;
  "chat-mode.toggle": string;
  "plan-mode.toggle": string;
}

/** Which mode extensions are actually loaded (so tips only show for real ones). */
export interface ModeAvailability {
  chat: boolean;
  plan: boolean;
}

export interface BootPanelInput {
  theme: Theme;
  host: HostStats;
  agent: AgentStats;
  termWidth: number;
  keyMap: KeyMap;
  modes: ModeAvailability;
  /** 0..1 type-on progress; 1 renders the finished panel. */
  progress: number;
  /** Spinner frame counter, advanced while booting. */
  frame: number;
}

type Paint = (s: string) => string;
type Run = readonly [text: string, paint: Paint];
interface Row {
  tag: string;
  runs: Run[];
  plain: string;
}

const TAG_WIDTH = 5;
const SUBJECT_WIDTH = 42;
const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

function makeRow(tag: string, runs: Run[]): Row {
  return { tag, runs, plain: runs.map(([text]) => text).join("") };
}

/** Take the first `limit` visible columns from a run list. */
function sliceRuns(runs: Run[], limit: number): Run[] {
  const out: Run[] = [];
  let left = limit;
  for (const [text, paint] of runs) {
    if (left <= 0) break;
    const width = visibleWidth(text);
    if (width <= left) {
      out.push([text, paint]);
      left -= width;
      continue;
    }
    let acc = "";
    let used = 0;
    for (const ch of text) {
      const w = visibleWidth(ch);
      if (used + w > left) break;
      acc += ch;
      used += w;
    }
    if (acc) out.push([acc, paint]);
    break;
  }
  return out;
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
  return truncateToWidth(text, max - 1, "") + "…";
}

function buildRows(theme: Theme, host: HostStats, agent: AgentStats): Row[] {
  const text = (s: string) => theme.fg("text", s);
  const dim = (s: string) => theme.fg("dim", s);
  const hot = (s: string) => theme.fg("accent", s);
  const key = (s: string) => theme.fg("warning", s);
  const good = (s: string) => theme.fg("success", s);
  const bad = (s: string) => theme.fg("error", s);
  const sep = (): Run => [" · ", dim];

  const hostRuns: Run[] = [
    [host.os, text], [" " + host.arch, text], sep(),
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
  if (!git.repo) {
    gitRuns.push(["not a git repository", dim]);
  } else {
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
        [" " + clip(git.lastSubject, SUBJECT_WIDTH), text],
        [" " + shortWhen(git.lastWhen), dim],
      );
    } else {
      gitRuns.push(sep(), ["no commits yet", dim]);
    }
  }

  const work = host.workspace;
  const workRuns: Run[] = [[work.path, text]];
  if (work.stack) workRuns.push(sep(), [work.stack, text]);
  workRuns.push(sep(), [`${work.entries} entries`, text]);

  const agentRuns: Run[] = [
    [agent.provider + "/", dim], [agent.model, hot],
  ];
  if (agent.thinking) agentRuns.push(sep(), ["think ", dim], [agent.thinking, text]);

  return [
    makeRow("HOST", hostRuns),
    makeRow("SYS", sysRuns),
    makeRow("GIT", gitRuns),
    makeRow("WORK", workRuns),
    makeRow("AGENT", agentRuns),
  ];
}

function renderRow(
  theme: Theme,
  row: Row,
  contentRuns: Run[],
  active: boolean,
  frame: number,
  width: number,
): string {
  const rail = theme.fg("border", "│ ");
  const glyph = active
    ? theme.fg("accent", SPIN[frame % SPIN.length]) + "   "
    : theme.fg("success", "[ok]");
  const tag = theme.fg("accent", fitToWidth(row.tag, TAG_WIDTH));
  const content = contentRuns.map(([text, paint]) => paint(text)).join("");
  const cursor = active ? theme.fg("accent", "█") : "";
  const line = `${rail}${glyph} ${tag} ${content}${cursor}`;
  return visibleWidth(line) > width ? truncateToWidth(line, width, "…") : line;
}

function banner(theme: Theme, agent: AgentStats, width: number): string {
  const rail = (s: string) => theme.fg("border", s);
  const hot = (s: string) => theme.fg("accent", s);
  const dim = (s: string) => theme.fg("dim", s);
  const left = rail("┏━ ") + plate(hot, "PI") + bold(hot(" BOOT")) + dim(`  v${VERSION}`) + rail(" ");
  const right = rail(" ") + dim(`${agent.clock} IST`) + rail(" ━┓");
  if (width < 46) return truncateToWidth(rail("┏" + "━".repeat(Math.max(0, width - 2)) + "┓"), width, "");
  const fill = width - visibleWidth(left) - visibleWidth(right);
  if (fill < 1) return truncateToWidth(left, width, "…");
  return left + rail("━".repeat(fill)) + right;
}

function bottomLine(
  theme: Theme,
  tips: string,
  ready: boolean,
  frame: number,
  width: number,
): string {
  const rail = (s: string) => theme.fg("border", s);
  const hot = (s: string) => theme.fg("accent", s);
  const dim = (s: string) => theme.fg("dim", s);
  const state = ready ? hot("ready") : hot(SPIN[frame % SPIN.length]) + dim(" booting");
  const head = rail("┗━ ") + state + rail(" ");
  const tail = ready ? dim(" ▸ ") + tips + rail(" ") : "";
  const end = rail("━┛");
  const fill = width - visibleWidth(head) - visibleWidth(tail) - visibleWidth(end);
  if (fill >= 0) return head + tail + rail("━".repeat(fill)) + end;
  if (!ready) return truncateToWidth(head + end, width, "…");
  return truncateToWidth(head + tail + end, width, "…");
}

function tipsFor(keyMap: KeyMap, modes: ModeAvailability): string {
  const items: Array<[string, string]> = [
    ["/", "commands"],
    ["!", "shell"],
    [keyMap["app.model.cycleForward"], "model"],
    [keyMap["app.thinking.cycle"], "thinking"],
  ];
  if (modes.chat) items.push([keyMap["chat-mode.toggle"], "chat"]);
  if (modes.plan) items.push([keyMap["plan-mode.toggle"], "plan"]);
  return items.map(([key, label]) => `${bold(key)} ${label}`).join("  ·  ");
}

export function renderBootPanel(input: BootPanelInput): string[] {
  const { theme, host, agent, termWidth, keyMap, modes, progress, frame } = input;
  if (termWidth < 24) return [];
  const width = termWidth;
  const rows = buildRows(theme, host, agent);
  const total = rows.reduce((sum, row) => sum + visibleWidth(row.plain), 0);
  const done = progress >= 1;
  let budget = done ? total : Math.max(0, Math.floor(progress * total));

  const lines: string[] = [banner(theme, agent, width)];
  let allShown = true;
  for (const row of rows) {
    const len = visibleWidth(row.plain);
    if (budget >= len) {
      lines.push(renderRow(theme, row, row.runs, false, frame, width));
      budget -= len;
      continue;
    }
    const shown = sliceRuns(row.runs, budget);
    lines.push(renderRow(theme, row, shown, true, frame, width));
    allShown = false;
    break;
  }
  lines.push(bottomLine(theme, tipsFor(keyMap, modes), done && allShown, frame, width));
  return lines;
}
