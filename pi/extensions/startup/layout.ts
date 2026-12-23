import type { Theme } from "@earendil-works/pi-coding-agent";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";

import { bold, centerText, fitToWidth } from "./helpers.js";
import type { LoadedCounts } from "./discovery.js";

const PI_ART = [
  "██████╗ ██╗",
  "██╔══██╗██║",
  "██████╔╝██║",
  "██╔═══╝ ██║",
  "╚═╝     ╚═╝",
];

function buildLeftColumn(theme: Theme, colWidth: number): string[] {
  return [
    "",
    ...PI_ART.map((line) => centerText(bold(theme.fg("accent", line)), colWidth)),
  ];
}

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

function buildTipsColumn(theme: Theme, keyMap: KeyMap, modes: ModeAvailability): string[] {
  const key = (s: string) => theme.fg("warning", s);
  const modelKey = keyMap["app.model.cycleForward"];
  const thinkingKey = keyMap["app.thinking.cycle"];
  const tips = [
    "",
    ` ${key("/")} for commands`,
    ` ${key("!")} to run bash`,
  ];
  // Only advertise toggles for modes that are actually installed — the mode
  // extensions set __chatMode / __planMode at load, so their absence means the
  // shortcut is unbound and the tip would be stale.
  if (modes.chat) tips.push(` ${key(keyMap["chat-mode.toggle"])} toggle chat mode`);
  if (modes.plan) tips.push(` ${key(keyMap["plan-mode.toggle"])} toggle plan mode`);
  tips.push(
    ` ${key(modelKey)} cycle model`,
    ` ${key(thinkingKey)} cycle thinking`,
  );
  return tips;
}

function buildRightColumn(theme: Theme, counts: LoadedCounts): string[] {
  const dim = (s: string) => theme.fg("dim", s);
  const { models, contextFiles, extensions, skills, promptTemplates, mcpServers } = counts;
  const itemPrefix = dim("· ");
  const countLines: string[] = [
    ` ${itemPrefix}${theme.fg(models > 0 ? "success" : "dim", `${models}`)} model${models !== 1 ? "s" : ""}`,
    ` ${itemPrefix}${theme.fg(extensions > 0 ? "success" : "dim", `${extensions}`)} extension${extensions !== 1 ? "s" : ""}`,
    ` ${itemPrefix}${theme.fg(skills > 0 ? "success" : "dim", `${skills}`)} skill${skills !== 1 ? "s" : ""}`,
    ` ${itemPrefix}${theme.fg(mcpServers > 0 ? "success" : "dim", `${mcpServers}`)} MCP config${mcpServers !== 1 ? "s" : ""}`,
    ` ${itemPrefix}${theme.fg(promptTemplates > 0 ? "success" : "dim", `${promptTemplates}`)} prompt template${promptTemplates !== 1 ? "s" : ""}`,
    ` ${itemPrefix}${theme.fg(contextFiles > 0 ? "success" : "dim", `${contextFiles}`)} context file${contextFiles !== 1 ? "s" : ""}`,
  ];

  return ["", ...countLines, ""];
}

export function renderBox(
  theme: Theme,
  counts: LoadedCounts,
  termWidth: number,
  keyMap: KeyMap,
  modes: ModeAvailability,
): string[] {
  const minLayoutWidth = 44;
  if (termWidth < minLayoutWidth) return [];

  const boxWidth = Math.min(termWidth, Math.max(76, Math.min(termWidth - 2, 82)));
  const leftCol = 20;
  const tipsCol = boxWidth >= 70 ? boxWidth - leftCol - 30 : 0;
  const configCol = boxWidth - leftCol - tipsCol - 2;
  const hChar = "─";
  const separator = (s: string) => theme.fg("border", s);
  const dim = (s: string) => theme.fg("dim", s);

  const leftLines = buildLeftColumn(theme, leftCol);
  const configLines = buildRightColumn(theme, counts);
  const tipsLines = buildTipsColumn(theme, keyMap, modes);

  const lines: string[] = [];
  lines.push("");

  const mark = theme.fg("accent", "⬢") + theme.fg("warning", "⬢") + theme.fg("error", "⬢");
  const title = separator("┌── ") + mark + dim(` pi.dev agent v${VERSION} `);
  lines.push(title + separator(hChar.repeat(boxWidth - visibleWidth(title) - 1) + "┐"));

  const maxRows = Math.max(leftLines.length, configLines.length, tipsLines.length);
  for (let i = 0; i < maxRows; i++) {
    const left   = fitToWidth(leftLines[i]   ?? "", leftCol);
    const config = fitToWidth(configLines[i] ?? "", configCol);
    const tips   = tipsCol ? fitToWidth(tipsLines[i] ?? "", tipsCol) : "";
    lines.push(separator("│") + left + config + tips + separator("│"));
  }

  lines.push(separator("└") + separator(hChar.repeat(boxWidth - 2)) + separator("┘"));
  lines.push("");

  return lines;
}
