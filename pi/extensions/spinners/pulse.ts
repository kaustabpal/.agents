import { allocateImageId, getCapabilities } from "@earendil-works/pi-tui";
import { honeycombFrame, type RGB } from "../footer/segments/honeycomb.js";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { resolveColorToRgb } from "../footer/theme.js";
import type { StatusLineSegmentOptions } from "../footer/types.js";

function cellPainter(theme: Theme, bar: StatusLineSegmentOptions["contextBar"], position: number) {
  const band = bar?.bands?.findLast(b => b.from <= position);
  const bright = resolveColorToRgb(theme, band?.color ?? "accent");
  const dim = resolveColorToRgb(theme, band?.unfilledColor ?? bar?.unfilledColor ?? "borderMuted");
  return (light: number, glyph: string, colors?: RGB[]) => {
    if (!bright || !dim) return theme.fg(light > 0.45 ? "accent" : "dim", glyph);
    const mix = (key: "r" | "g" | "b") => Math.round(dim[key] + light * (bright[key] - dim[key]));
    const rgb = { r: mix("r"), g: mix("g"), b: mix("b") };
    colors?.push(rgb);
    return `\x1b[38;2;${rgb.r};${rgb.g};${rgb.b}m${glyph}`;
  };
}

// One row of three four-cell rings. The middle ring runs backwards.
// Phase offsets keep the three highlights from changing cells in unison.
export function orbitalFrames(theme: Theme, bar: StatusLineSegmentOptions["contextBar"]) {
  const rings = [0, 50, 100].map(position => cellPainter(theme, bar, position));
  const steps = 45;
  const graphics = getCapabilities().images === "kitty";
  return Array.from({ length: steps }, (_, frame) => {
    let text = "";
    const colors: RGB[] = [];
    const filled: boolean[] = [];
    for (const [ring, paint] of rings.entries()) {
      const phase = ring / 3 + (ring === 1 ? -1 : 1) * frame / steps;
      for (let cell = 0; cell < 4; cell++) {
        const delta = cell - 4 * phase;
        const distance = delta - 4 * Math.round(delta / 4);
        const light = Math.exp(-1.3 * distance ** 2);
        const lit = light > 0.58;
        filled.push(lit);
        text += paint(light, lit ? "⬢" : "⬡", colors);
      }
    }
    // Each precomputed frame needs its own placement in Pi's image cache.
    if (graphics && colors.length === filled.length) {
      const strip = honeycombFrame(colors, filled, allocateImageId());
      if (strip) return strip;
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
