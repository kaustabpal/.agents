import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { renderBootPanel } from "./layout.js";
import { bootClock, collectHostStats } from "./stats.js";

/** Boot type-on duration; the panel is static after this. */
const TYPE_ON_MS = 2200;
const FRAME_MS = 55;

export default function startup(pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    if (!ctx.hasUI) return;

    const host = collectHostStats(ctx.cwd);
    const clock = bootClock();

    ctx.ui.setHeader((tui, theme) => {
      const started = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = (): void => {
        tui.requestRender();
        if (Date.now() - started < TYPE_ON_MS) timer = setTimeout(tick, FRAME_MS);
        else timer = undefined;
      };
      timer = setTimeout(tick, FRAME_MS);

      return {
        render(termWidth: number): string[] {
          const elapsed = Date.now() - started;
          const progress = termWidth < 60 ? 1 : Math.min(1, elapsed / TYPE_ON_MS);
          return renderBootPanel({
            theme,
            host,
            clock,
            termWidth,
            progress,
            frame: Math.floor(elapsed / 70),
          });
        },
        invalidate() {},
        dispose() {
          if (timer) clearTimeout(timer);
          timer = undefined;
        },
      };
    });
  });
}
