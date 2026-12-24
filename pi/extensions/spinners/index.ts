import type { ExtensionAPI, ExtensionContext, ThemeColor } from "@earendil-works/pi-coding-agent";
import { allocateImageId, getCapabilities, getCellDimensions, getKeybindings, renderImage } from "@earendil-works/pi-tui";
import { loadConfig } from "./config.js";
import { orbitalFrames, pulseFrames } from "./pulse.js";
import { harmonicPng } from "./harmonics.js";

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

  let frames: string[] = [];
  let columns = 0;
  let imageId: number | undefined;
  let wave = false;

  function indicator(ctx: ExtensionContext, active: boolean) {
    wave = active;
    ctx.ui.setWorkingIndicator({ frames: wave ? [""] : frames, intervalMs: 65 });
  }

  function refresh(ctx: ExtensionContext) {
    const paint = (token: string, text: string) => {
      try { return ctx.ui.theme.fg(token as ThemeColor, text); }
      catch { return text; }
    };
    const elapsed = duration(Date.now() - started);
    const estimate = Math.ceil(characters / 4).toLocaleString("en-US");
    const tokens = !characters ? "" : columns < 56 ? ` ↓~${estimate}` : ` · ↓ ~${estimate} tokens`;
    let signal = "";
    if (wave) {
      // Reserve the loader margins, phase label, separator, elapsed time and any output estimate.
      const columns = Math.min(240, (process.stdout.columns ?? 80) - 16 - elapsed.length - tokens.length);
      if (columns >= 8) {
        const cell = getCellDimensions();
        const heightPx = Math.max(12, Math.min(22, cell.heightPx));
        const widthPx = Math.max(2, Math.min(2400, Math.round(columns * cell.widthPx * heightPx / cell.heightPx)));
        const png = harmonicPng(widthPx, heightPx, (Date.now() - started) / 1000);
        const image = renderImage(png.toString("base64"), { widthPx, heightPx }, {
          maxWidthCells: columns, maxHeightCells: 1, moveCursor: false, imageId: imageId ??= allocateImageId(),
        });
        if (image) signal = image.sequence + " ".repeat(image.columns + 1);
      }
    }
    ctx.ui.setWorkingMessage(
      paint(themeTokens.verb, label.toUpperCase()) + "  " + signal +
      paint(themeTokens.separator, themeTokens.separatorIcon + " ") +
      paint(themeTokens.status, elapsed + tokens),
    );
  }

  function phase(ctx: ExtensionContext, next: string) {
    if (!timer || label === next) return;
    label = next;
    const active = label === "Thinking" && animation === "harmonics" && getCapabilities().images === "kitty";
    if (wave !== active) {
      indicator(ctx, active);
      clearInterval(timer);
      timer = setInterval(() => refresh(ctx), active ? 65 : 1000);
    }
    refresh(ctx);
  }

  pi.on("session_start", (_, ctx) => {
    if (!ctx.hasUI) return;
    const key = getKeybindings().getKeys("app.thinking.toggle")[0] ?? "ctrl+t";
    ctx.ui.setHiddenThinkingLabel(`⬡  ${key} to expand`);
    updateFrames(ctx);
    indicator(ctx, false);
  });

  function updateFrames(ctx: ExtensionContext) {
    columns = process.stdout.columns ?? 80;
    const makeFrames = animation === "pulse" ? pulseFrames : orbitalFrames;
    frames = makeFrames(ctx.ui.theme, {
      bands: [
        { from: 0, color: "accent", unfilledColor: "#503529" },
        { from: 33, color: "warning", unfilledColor: "#494036" },
        { from: 66, color: "error", unfilledColor: "#4c3331" },
      ],
    }, columns);
  }

  // Only the thinking phase needs live graphics. Pi animates the other phases.
  pi.on("turn_start", (_, ctx) => {
    if (!ctx.hasUI) return;
    started ||= Date.now();
    characters = 0;
    const resized = columns !== (process.stdout.columns ?? 80);
    if (resized) updateFrames(ctx);
    if (wave || resized) indicator(ctx, false);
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
    if (ctx.hasUI && wave) indicator(ctx, false);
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
