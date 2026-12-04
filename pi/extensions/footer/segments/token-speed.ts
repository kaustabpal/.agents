import type { RenderedSegment, SegmentContext } from "../types.js";

/**
 * Renders the live tokens-per-second readout supplied by an extension via
 * ctx.ui.setStatus("tokenSpeed", ...) (e.g. pi-token-speed).
 *
 * The status text is already themed/colorised by the producing extension, so it
 * is passed through verbatim. Hidden when no status is set.
 */
export const tokenSpeedSegment = {
  id: "token_speed" as const,
  render(ctx: SegmentContext): RenderedSegment {
    const text = ctx.extensionStatuses.get("tokenSpeed") ?? "";
    return { content: text, visible: text.length > 0 };
  },
};
