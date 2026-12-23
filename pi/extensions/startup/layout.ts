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
  const metrics = data.map(([count, label]) => hot(String(count).padStart(2, "0")) + dim(" " + label));
  const shortcuts = tips.map(([shortcut, action]) =>
    key(shortcut + " ".repeat(Math.max(0, 2 - visibleWidth(shortcut)))) + dim(" " + action));

  // Keep a cell inside each corner. Both rows use the same tab stops, even
  // when the terminal width is not divisible by the number of columns.
  const inner = w - 2;
  const stops: number[] = [];
  for (const count of [6, 3, 2, 1]) {
    const widths = Array.from({ length: count }, (_, col) =>
      Math.max(...metrics.filter((_, i) => i % count === col).map(text => visibleWidth(text)))
      + (col === count - 1 ? 0 : 2));
    const minWidth = widths.reduce((sum, width) => sum + width, 0);
    if (minWidth > inner) continue;
    // Give spare cells to the narrowest column first.
    for (let i = minWidth; i < inner; i++) widths[widths.indexOf(Math.min(...widths))]++;
    let offset = 0;
    for (const width of widths) {
      stops.push(offset);
      offset += width;
    }
    break;
  }
  const lines = [head, rail("┏" + "━".repeat(w - 4)) + hot("╱") + key("╱") + theme.fg("error", "╱")];

  // Longer bindings can span adjacent columns without shifting later items.
  for (const items of [metrics, shortcuts]) {
    let row = "";
    let column = 0;
    for (const item of items) {
      const length = visibleWidth(item);
      if (column >= stops.length || stops[column] + length > inner) {
        lines.push(" " + row);
        row = "";
        column = 0;
      }
      const end = stops[column] + length;
      row = fitToWidth(row, stops[column]) + (length > inner ? fitToWidth(item, inner) : item);
      do { column++; } while (column < stops.length && stops[column] < end + 2);
    }
    lines.push(" " + row);
  }
  return [...lines, rail("┗" + "─".repeat(w - 2) + "┛")];
}
