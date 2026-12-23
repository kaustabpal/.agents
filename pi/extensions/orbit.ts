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
  return width >= 60 ? 10 : width >= 24 ? 3 : 0;
}

export function transcript(theme: Theme, role: Lane, glyph: string, width: number, raw: readonly string[]) {
  const pad = inset(width);
  if (!pad) return [...raw];
  const first = raw.findIndex(line => stripTerminalSequences(line).trim());
  const paint = (s: string) => theme.fg(colors[role], s);
  const lead = pad === 10 ? plate(paint, role.padEnd(5)) + " " : " ";
  const rest = " ".repeat(pad - 2) + theme.fg("borderMuted", "│ ");
  return raw.map((line, i) => (i < first || first < 0 || (role === "YOU" && !stripTerminalSequences(line).trim()) ? " ".repeat(pad)
    : i === first ? lead + paint(glyph) + " " : rest) + line);
}
