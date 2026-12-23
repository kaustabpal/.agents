import type { Theme } from "@earendil-works/pi-coding-agent";
import { resolveColorToRgb } from "../footer/theme.js";
import type { StatusLineSegmentOptions } from "../footer/types.js";

const CELLS = 9;
const STEPS = 36;

// A single light crosses the footer's color bands, easing at either end.
// Keep the track fixed so the moving light never reads as percent complete.
export function pulseFrames(theme: Theme, bar: StatusLineSegmentOptions["contextBar"]) {
  const track = Array.from({ length: CELLS }, (_, i) => {
    const band = bar?.bands?.findLast(b => b.from <= i * 100 / CELLS);
    const bright = resolveColorToRgb(theme, band?.color ?? "accent");
    const dim = resolveColorToRgb(theme, band?.unfilledColor ?? bar?.unfilledColor ?? "borderMuted");
    return (light: number) => {
      if (!bright || !dim) return theme.fg(light > 0.45 ? "accent" : "dim", "▋");
      const mix = (key: "r" | "g" | "b") => Math.round(dim[key] + light * (bright[key] - dim[key]));
      return `\x1b[38;2;${mix("r")};${mix("g")};${mix("b")}m▋`;
    };
  });
  return Array.from({ length: STEPS }, (_, step) => {
    const center = (CELLS - 1) * (1 - Math.cos(2 * Math.PI * step / STEPS)) / 2;
    return track.map((paint, i) => paint(Math.exp(-0.55 * (i - center) ** 2))).join("") + "\x1b[0m";
  });
}
