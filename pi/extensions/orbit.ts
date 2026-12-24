import type { Theme } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences } from "@earendil-works/pi-tui";

// Reverse only the plate, leaving the terminal's own background behind the text.
export function plate(paint: (s: string) => string, text: string) {
  return "\x1b[7m" + paint(" " + text + " ") + "\x1b[27m";
}

export function lattice(theme: Theme) {
  return theme.fg("accent", "⬢⬡⬡⬡") + theme.fg("warning", "⬡⬡⬢⬡") + theme.fg("error", "⬡⬢⬡⬡");
}

const colors = { YOU: "warning", THINK: "muted", PI: "accent", TOOL: "border", ERROR: "error" } as const;
export type Lane = keyof typeof colors;

export function inset(width: number) {
  return width >= 24 ? 3 : 0;
}

export function transcript(theme: Theme, role: Lane, glyph: string, width: number, raw: readonly string[]) {
  const pad = inset(width);
  if (!pad) return [...raw];
  const first = raw.findIndex(line => stripTerminalSequences(line).trim());
  const paint = (s: string) => theme.fg(colors[role], s);
  const lead = " " + paint(glyph) + " ";
  const rest = " ".repeat(pad);
  const guide = " " + theme.fg("borderMuted", "│") + " ";
  let code = false;
  return raw.map((line, i) => {
    const fence = role === "PI" && stripTerminalSequences(line).trimStart().startsWith("```");
    const prefix = i === first ? lead : code || fence ? guide : rest;
    if (fence) code = !code;
    return prefix + line;
  });
}

// Native tools supply their own body. Styled tools already reserve a marker
// column, so replace one blank cell there instead of adding a second gutter.
export function guideTool(theme: Theme, raw: readonly string[], marker?: string) {
  const first = raw.findIndex(line => stripTerminalSequences(line).trim());
  const bar = theme.fg("borderMuted", "│");
  return raw.map((line, i) => {
    if (first < 0 || i < first) return line;
    if (marker) return " " + (i === first ? marker : bar) + " " + line;
    if (i === first) return line;
    return line.replace(/^( (?:\x1b\[[0-9;]*m)*) /, (_, start) => start + bar);
  });
}
