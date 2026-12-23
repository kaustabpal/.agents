import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { renderBootPanel } from "./layout.js";
import { bootClock, collectHostStats } from "./stats.js";

export default function startup(pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    if (!ctx.hasUI) return;

    const host = collectHostStats(ctx.cwd);
    const clock = bootClock();

    ctx.ui.setHeader((_tui, theme) => ({
      render(termWidth: number): string[] {
        return renderBootPanel({ theme, host, clock, termWidth });
      },
      invalidate() {},
    }));
  });
}
