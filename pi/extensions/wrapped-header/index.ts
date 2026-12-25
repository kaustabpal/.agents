/**
 * Wrapped header extension
 *
 * On session start, replaces Pi's startup header with a compact Phosphor
 * stats card covering the rolling last 30 days. `/wrapped` still opens the
 * full interactive deck.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { analyzePiSessions } from "./analyzer.js";
import { createWrappedHeader, withModelDisplayNames } from "./header.js";

export const HEADER_WINDOW_DAYS = 30;

export default function wrappedHeader(pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    if (!ctx.hasUI) return;
    try {
      const activeModel = ctx.model;
      const stats = await analyzePiSessions({
        windowDays: HEADER_WINDOW_DAYS,
        modelFilter: activeModel?.id,
      });
      const models = typeof ctx.modelRegistry?.getAll === "function" ? ctx.modelRegistry.getAll() : [];
      const displayStats = withModelDisplayNames(stats, models);
      ctx.ui.setHeader((_tui, theme) => createWrappedHeader(theme, displayStats));
    } catch {
      // Keep the built-in header when sessions cannot be analyzed.
    }
  });
}
