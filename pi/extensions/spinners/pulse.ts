import type { Theme } from "@earendil-works/pi-coding-agent";
import { resolveColorToRgb } from "../footer/theme.js";
import type { StatusLineSegmentOptions } from "../footer/types.js";

function cellPainter(theme: Theme, bar: StatusLineSegmentOptions["contextBar"], position: number) {
  const band = bar?.bands?.findLast(b => b.from <= position);
  const bright = resolveColorToRgb(theme, band?.color ?? "accent");
  const dim = resolveColorToRgb(theme, band?.unfilledColor ?? bar?.unfilledColor ?? "borderMuted");
  return (light: number, glyph: string) => {
    if (!bright || !dim) return theme.fg(light > 0.45 ? "accent" : "dim", glyph);
    const mix = (key: "r" | "g" | "b") => Math.round(dim[key] + light * (bright[key] - dim[key]));
    return `\x1b[38;2;${mix("r")};${mix("g")};${mix("b")}m${glyph}`;
  };
}

// One row of three four-cell rings. The middle ring runs backwards.
// Phase offsets keep the three highlights from changing cells in unison.
export function orbitalFrames(theme: Theme, bar: StatusLineSegmentOptions["contextBar"], terminal = "") {
  // Rex bundles the Material Design pair with matching, edge-to-edge glyph bounds.
  const [solid, outline] = terminal === "rex" ? ["\u{F02D8}", "\u{F02D9}"] : ["⬢", "⬡"];
  const rings = [0, 50, 100].map(position => cellPainter(theme, bar, position));
  const starts = [0, 1, 3];
  return Array.from({ length: 12 }, (_, frame) => {
    let text = "";
    for (const [ring, paint] of rings.entries()) {
      // Advance one ring per tick, including the transition back to frame zero.
      const ticks = Math.floor((frame + ring) / 3);
      const active = (starts[ring] + (ring === 1 ? -ticks : ticks) + 4) % 4;
      for (let cell = 0; cell < 4; cell++) {
        text += cell === active ? paint(1, solid) : paint(0, outline);
      }
    }
    return text + "\x1b[0m";
  });
}

const CELLS = 9;
const STEPS = 36;

// A single light crosses the footer's color bands, easing at either end.
// Keep the track fixed so the moving light never reads as percent complete.
export function pulseFrames(theme: Theme, bar: StatusLineSegmentOptions["contextBar"]) {
  const track = Array.from({ length: CELLS }, (_, i) => {
    return cellPainter(theme, bar, i * 100 / CELLS);
  });
  return Array.from({ length: STEPS }, (_, step) => {
    const center = (CELLS - 1) * (1 - Math.cos(2 * Math.PI * step / STEPS)) / 2;
    return track.map((paint, i) => paint(Math.exp(-0.55 * (i - center) ** 2), "▋")).join("") + "\x1b[0m";
  });
}
