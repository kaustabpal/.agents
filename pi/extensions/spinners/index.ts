import type { ExtensionAPI, ExtensionContext, ThemeColor } from "@earendil-works/pi-coding-agent";
import { getKeybindings } from "@earendil-works/pi-tui";
import { getEffectiveConfig } from "../footer/config.js";
import { loadConfig } from "./config.js";
import { orbitalFrames, pulseFrames } from "./pulse.js";

function duration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return (hours ? `${hours}h ` : "") + (minutes ? `${minutes % 60}m ` : "") + `${seconds % 60}s`;
}

export default function spinners(pi: ExtensionAPI) {
  const { animation, themeTokens } = loadConfig();
  let started = 0;
  let characters = 0;
  let label = "";
  let timer: ReturnType<typeof setInterval> | undefined;

  function refresh(ctx: ExtensionContext) {
    const paint = (token: string, text: string) => {
      try { return ctx.ui.theme.fg(token as ThemeColor, text); }
      catch { return text; }
    };
    const elapsed = duration(Date.now() - started);
    const tokens = characters ? ` · ↓ ~${Math.ceil(characters / 4).toLocaleString("en-US")} tokens` : "";
    ctx.ui.setWorkingMessage(
      paint(themeTokens.verb, label.toUpperCase()) + "  " +
      paint(themeTokens.separator, themeTokens.separatorIcon + " ") +
      paint(themeTokens.status, elapsed + tokens),
    );
  }

  function phase(ctx: ExtensionContext, next: string) {
    if (!timer || label === next) return;
    label = next;
    refresh(ctx);
  }

  pi.on("session_start", (_, ctx) => {
    if (!ctx.hasUI) return;
    const key = getKeybindings().getKeys("app.thinking.toggle")[0] ?? "ctrl+t";
    ctx.ui.setHiddenThinkingLabel(`⬡ THINK  /  ${key} to expand`);
    const makeFrames = animation === "pulse" ? pulseFrames : orbitalFrames;
    const frames = makeFrames(ctx.ui.theme, getEffectiveConfig().segmentOptions.contextBar);
    ctx.ui.setWorkingIndicator({ frames, intervalMs: 65 });
  });

  // Pi animates the frames. Only refresh the text on phase changes and clock ticks.
  pi.on("turn_start", (_, ctx) => {
    if (!ctx.hasUI) return;
    started ||= Date.now();
    characters = 0;
    label = "Working";
    clearInterval(timer);
    timer = setInterval(() => refresh(ctx), 1000);
    refresh(ctx);
  });

  pi.on("message_update", ({ assistantMessageEvent: event }, ctx) => {
    if (!timer) return;
    switch (event.type) {
      case "thinking_start":
      case "thinking_delta":
        phase(ctx, "Thinking");
        break;
      case "toolcall_start":
      case "toolcall_delta":
        phase(ctx, "Preparing tool");
        break;
      case "text_delta":
        characters += event.delta.length;
        phase(ctx, "Writing");
        break;
    }
  });

  pi.on("tool_execution_start", (_, ctx) => phase(ctx, "Running tools"));

  function stop(ctx: ExtensionContext) {
    clearInterval(timer);
    timer = undefined;
    started = 0;
    if (ctx.hasUI) ctx.ui.setWorkingMessage();
  }

  pi.on("agent_end", (_, ctx) => stop(ctx));
  pi.on("session_shutdown", (_, ctx) => {
    stop(ctx);
    if (ctx.hasUI) {
      ctx.ui.setWorkingIndicator();
      ctx.ui.setHiddenThinkingLabel();
    }
  });
}
