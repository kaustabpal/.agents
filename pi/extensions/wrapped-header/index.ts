/**
 * Wrapped header extension
 *
 * On session start, replaces Pi's startup header with a compact, animated
 * PI WRAPPED card covering the rolling last 30 days. Clickable slide tabs and
 * the card body flip through the wrapped story; Ctrl+Shift+W advances too.
 * `/wrapped` still opens the full interactive deck.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { analyzePiSessions } from "../wrapped/analyzer.js";
import { buildFallbackStory } from "../wrapped/story.js";
import { createWrappedHeader, type WrappedHeaderComponent } from "./header.js";

export const HEADER_WINDOW_DAYS = 30;

export default function wrappedHeader(pi: ExtensionAPI) {
  let header: WrappedHeaderComponent | undefined;

  pi.registerShortcut("ctrl+shift+w", {
    description: "Flip the Wrapped header card",
    handler: () => {
      header?.next();
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    if (!ctx.hasUI) return;
    try {
      const stats = await analyzePiSessions({ windowDays: HEADER_WINDOW_DAYS });
      const story = buildFallbackStory(stats);
      ctx.ui.setHeader((tui, theme) => {
        header = createWrappedHeader(tui, theme, stats, story);
        return header;
      });
    } catch {
      // Keep the built-in header when sessions cannot be analyzed.
    }
  });

  pi.on("session_shutdown", () => {
    header?.dispose();
    header = undefined;
  });
}
