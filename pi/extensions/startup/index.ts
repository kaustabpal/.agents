import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { getKeybindings } from "@earendil-works/pi-tui";
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { renderBootPanel } from "./layout.js";
import type { KeyMap, ModeAvailability } from "./layout.js";
import { collectAgentStats, collectHostStats } from "./stats.js";

/** Boot type-on duration; the panel is static after this. */
const BOOT_MS = 720;
const FRAME_MS = 45;

/** Read shortcuts.toggleMode from an extension config; fall back to default. */
function readToggleMode(configName: string, fallback: string): string {
  const path = join(homedir(), ".pi", "agent", "configs", configName);
  try {
    if (existsSync(path)) {
      const cfg = JSON.parse(readFileSync(path, "utf8"));
      const k = cfg?.shortcuts?.toggleMode;
      if (typeof k === "string" && k.trim()) return k.trim();
    }
  } catch {}
  return fallback;
}

export default function startup(pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    if (!ctx.hasUI) return;

    const kb = getKeybindings();
    const keyMap: KeyMap = {
      "app.model.cycleForward": kb.getKeys("app.model.cycleForward")[0] ?? "ctrl+p",
      "app.thinking.cycle": kb.getKeys("app.thinking.cycle")[0] ?? "shift+tab",
      "chat-mode.toggle": readToggleMode("chat-mode.json", "ctrl+shift+c"),
      "plan-mode.toggle": readToggleMode("plan-mode.json", "ctrl+shift+l"),
    };
    const host = collectHostStats(ctx.cwd);
    const agent = collectAgentStats(
      ctx.model?.id,
      ctx.model?.provider,
      ctx.thinkingLevel ?? pi.getThinkingLevel(),
    );
    // Mode extensions set these globals eagerly at module load, so their
    // presence means the shortcut is bound; absence means the tip would go stale.
    const modes = (): ModeAvailability => ({
      chat: typeof (globalThis as Record<string, unknown>).__chatMode === "object",
      plan: typeof (globalThis as Record<string, unknown>).__planMode === "object",
    });

    ctx.ui.setHeader((tui, theme) => {
      const started = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = (): void => {
        tui.requestRender();
        if (Date.now() - started < BOOT_MS) timer = setTimeout(tick, FRAME_MS);
        else timer = undefined;
      };
      timer = setTimeout(tick, FRAME_MS);

      return {
        render(termWidth: number): string[] {
          const elapsed = Date.now() - started;
          const progress = termWidth < 60 ? 1 : Math.min(1, elapsed / BOOT_MS);
          return renderBootPanel({
            theme,
            host,
            agent,
            termWidth,
            keyMap,
            modes: modes(),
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
