import type { Theme } from "@earendil-works/pi-coding-agent";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";

import { bold, fitToWidth } from "./helpers.js";
import type { LoadedCounts } from "./discovery.js";

import { lattice, plate } from "../orbit.js";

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

export function renderBox(
  theme: Theme,
  counts: LoadedCounts,
  termWidth: number,
  keyMap: KeyMap,
  modes: ModeAvailability,
): string[] {
  if (termWidth < 24) return [];
  const w = termWidth;
  const rail = (s: string) => theme.fg("border", s);
  const hot = (s: string) => theme.fg("accent", s);
  const key = (s: string) => theme.fg("warning", s);
  const dim = (s: string) => theme.fg("muted", s);
  const name = plate(hot, "PI") + bold(hot("  ORBITAL LATTICE")) + dim("  /  v" + VERSION);
  const end = "  " + lattice(theme);
  const head = w >= 50 ? fitToWidth(name, w - visibleWidth(end)) + end : fitToWidth(name, w);
  const data = [
    [counts.models, "MODELS"], [counts.extensions, "EXTENSIONS"], [counts.skills, "SKILLS"],
    [counts.mcpServers, "MCP"], [counts.promptTemplates, "PROMPTS"], [counts.contextFiles, "CONTEXT"],
  ] as const;
  const tips = [["/", "commands"], ["!", "shell"], [keyMap["app.model.cycleForward"], "model"],
    [keyMap["app.thinking.cycle"], "thinking"]];
  if (modes.chat) tips.push([keyMap["chat-mode.toggle"], "chat"]);
  if (modes.plan) tips.push([keyMap["plan-mode.toggle"], "plan"]);
  const n = w >= 84 ? 6 : w >= 42 ? 3 : 2;
  const col = Math.floor(w / n);
  const lines = [head, rail("┏" + "━".repeat(w - 4)) + hot("╱") + key("╱") + theme.fg("error", "╱")];
  for (let i = 0; i < data.length; i += n) {
    lines.push(data.slice(i, i + n).map(([count, label]) =>
      fitToWidth(hot(String(count).padStart(2, "0")) + dim(" " + label), col)).join(""));
  }
  let row = "";
  for (const [shortcut, action] of tips) {
    const item = key(shortcut) + " " + dim(action);
    if (row && visibleWidth(row + item) + 3 > w) { lines.push(row); row = ""; }
    row += (row ? "   " : "") + fitToWidth(item, Math.min(w, visibleWidth(item)));
  }
  return [...lines, row, rail("┗" + "─".repeat(w - 2) + "┛")];
}
