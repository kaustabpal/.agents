import { copyToClipboard, type ExtensionAPI, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { analyzePiSessions } from "./analyzer.js";
import { type AiSummaryState, generateAiSummary } from "./ai-summary.js";
import { buildShareCard, renderSlide, SLIDE_COUNT, SLIDE_TITLES } from "./slides.js";

const SPINNER_FRAMES = ["·", "⬡", "⬢", "⬡"];

interface ParsedArgs {
  year: number | null | undefined;
  noAi: boolean;
  fresh: boolean;
  invalid?: string;
}

export function parseWrappedArgs(raw: string): ParsedArgs {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  let year: number | null | undefined = undefined;
  let noAi = false;
  let fresh = false;

  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (low === "--no-ai") {
      noAi = true;
    } else if (low === "--fresh" || low === "--refresh") {
      fresh = true;
    } else if (low === "all") {
      year = null;
    } else if (/^20\d{2}$/.test(low)) {
      year = Number(low);
    } else {
      return { year, noAi, fresh, invalid: tok };
    }
  }
  return { year, noAi, fresh };
}

async function openWrappedDeck(args: string, ctx: ExtensionCommandContext): Promise<void> {
  const parsed = parseWrappedArgs(args);
  if (parsed.invalid) {
    ctx.ui.notify(`Unknown option "${parsed.invalid}". Usage: /wrapped [year|all] [--no-ai] [--fresh]`, "warning");
    return;
  }

  ctx.ui.setStatus("wrapped", "Scanning Pi sessions…");
  let stats;
  try {
    stats = await analyzePiSessions({ year: parsed.year, fresh: parsed.fresh });
  } finally {
    ctx.ui.setStatus("wrapped", undefined);
  }

  if (!ctx.hasUI) {
    ctx.ui.notify(buildShareCard(stats), "info");
    return;
  }

  await ctx.ui.custom<void>((tui, theme, _, done) => {
    let slide = 0;
    let scrollOffset = 0;
    let maxScroll = 0;
    let tabRow = 1;
    let footerRow = 0;
    let tabSpans: Array<{ start: number; end: number; index: number }> = [];
    let aiAbort: AbortController | undefined;
    let spinnerFrame = 0;
    let spinnerTimer: ReturnType<typeof setInterval> | undefined;
    let copyNotice = "";
    let copyTimer: ReturnType<typeof setTimeout> | undefined;

    const aiState: AiSummaryState = parsed.noAi
      ? { status: "unavailable" }
      : { status: "idle" };

    const stopSpinner = () => {
      if (spinnerTimer) {
        clearInterval(spinnerTimer);
        spinnerTimer = undefined;
      }
    };

    const cleanup = () => {
      aiAbort?.abort();
      aiAbort = undefined;
      stopSpinner();
      if (copyTimer) {
        clearTimeout(copyTimer);
        copyTimer = undefined;
      }
    };

    const flashCopy = (msg: string) => {
      copyNotice = msg;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyNotice = "";
        tui.requestRender();
      }, 2500);
      tui.requestRender();
    };

    const triggerAi = (force = false) => {
      if (stats.sessions === 0) return;
      if (!force && (aiState.status === "loading" || aiState.status === "ready")) return;
      aiAbort?.abort();
      const controller = new AbortController();
      aiAbort = controller;
      aiState.status = "loading";
      aiState.error = undefined;

      stopSpinner();
      spinnerTimer = setInterval(() => {
        spinnerFrame = (spinnerFrame + 1) % SPINNER_FRAMES.length;
        tui.requestRender();
      }, 140);
      tui.requestRender();

      void generateAiSummary(ctx, stats, controller.signal)
        .then(({ text, modelName }) => {
          if (controller.signal.aborted) return;
          aiState.status = "ready";
          aiState.text = text;
          aiState.modelName = modelName;
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          aiState.status = "error";
          aiState.error = err instanceof Error ? err.message : String(err);
        })
        .finally(() => {
          if (aiAbort === controller) {
            aiAbort = undefined;
            stopSpinner();
            tui.requestRender();
          }
        });
    };

    const goTo = (next: number) => {
      slide = ((next % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
      scrollOffset = 0;
      if (slide === SLIDE_COUNT - 1 && !parsed.noAi && aiState.status === "idle") {
        triggerAi(false);
      }
      tui.requestRender();
    };

    const doCopy = () => {
      const card = buildShareCard(stats, aiState.status === "ready" ? aiState.text : undefined);
      void copyToClipboard(card)
        .then(() => flashCopy("Copied Wrapped card to clipboard"))
        .catch((err: unknown) => flashCopy(`Copy failed: ${err instanceof Error ? err.message : String(err)}`));
    };

    return {
      invalidate() {},
      render(width) {
        const inner = Math.max(20, width - 4);
        const maxRows = Math.max(12, Math.min(26, tui.terminal.rows - (tui.terminal.rows > 16 ? 4 : 2)));
        const bodyHeight = Math.max(6, maxRows - 6);

        const edge = (s: string) => theme.fg("border", s);
        const rule = (l: string, r: string) => edge(l + "─".repeat(Math.max(0, width - 2)) + r);
        const row = (content: string, bg: "toolPendingBg" | "selectedBg" = "toolPendingBg") => {
          const clipped = truncateToWidth(content, inner);
          const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
          return edge("│") + theme.bg(bg, " " + clipped + pad + " ") + edge("│");
        };

        // Top tab bar with clickable slide pills
        tabSpans = [];
        let cursorX = 2; // "│ "
        const tabParts: string[] = [];
        for (let i = 0; i < SLIDE_TITLES.length; i++) {
          const label = `${i + 1} ${SLIDE_TITLES[i]}`;
          const rendered = i === slide
            ? theme.fg("accent", theme.bold(label))
            : theme.fg("dim", label);
          const w = visibleWidth(label);
          tabSpans.push({ start: cursorX, end: cursorX + w, index: i });
          tabParts.push(rendered);
          cursorX += w + 2;
        }
        const tabLine = tabParts.join("  ");
        const slideCounter = theme.fg("dim", `${slide + 1}/${SLIDE_COUNT}`);
        const headerGap = Math.max(1, inner - visibleWidth(tabLine) - visibleWidth(slideCounter));
        const fullHeader = visibleWidth(tabLine) + visibleWidth(slideCounter) + 1 <= inner
          ? tabLine + " ".repeat(headerGap) + slideCounter
          : tabLine;

        const bodyLines = renderSlide(
          slide,
          stats,
          aiState,
          theme,
          inner,
          bodyHeight,
          SPINNER_FRAMES[spinnerFrame],
        );

        maxScroll = Math.max(0, bodyLines.length - bodyHeight);
        scrollOffset = Math.max(0, Math.min(maxScroll, scrollOffset));

        const out: string[] = [rule("╭", "╮")];
        tabRow = out.length;
        out.push(row(fullHeader));
        out.push(rule("├", "┤"));

        for (let i = 0; i < bodyHeight; i++) {
          out.push(row(bodyLines[scrollOffset + i] ?? ""));
        }

        out.push(rule("├", "┤"));
        footerRow = out.length;
        const leftControls = copyNotice
          ? theme.fg("success", copyNotice)
          : theme.fg("muted", "←/→") + theme.fg("dim", " slides  ·  ") +
            theme.fg("muted", "1–7") + theme.fg("dim", " jump  ·  ") +
            theme.fg("muted", "c") + theme.fg("dim", " copy  ·  ") +
            theme.fg("muted", slide === SLIDE_COUNT - 1 ? "r" : "a") + theme.fg("dim", slide === SLIDE_COUNT - 1 ? " regenerate  ·  " : " AI summary  ·  ") +
            theme.fg("muted", "Esc") + theme.fg("dim", " close");
        const rightMeta = theme.fg("dim", `${stats.scanMs}ms`);
        const footGap = Math.max(1, inner - visibleWidth(leftControls) - visibleWidth(rightMeta));
        const footerLine = visibleWidth(leftControls) + visibleWidth(rightMeta) + 1 <= inner
          ? leftControls + " ".repeat(footGap) + rightMeta
          : leftControls;
        out.push(row(footerLine));
        out.push(rule("╰", "╯"));

        return out.map((l) => truncateToWidth(l, width, ""));
      },
      handleInput(key) {
        if (matchesKey(key, "escape") || matchesKey(key, "ctrl+c") || key === "q" || key === "Q") {
          cleanup();
          return done(undefined);
        }
        if (matchesKey(key, "right") || matchesKey(key, "space") || matchesKey(key, "enter") || key === "l") {
          return goTo(slide + 1);
        }
        if (matchesKey(key, "left") || matchesKey(key, "backspace") || key === "h") {
          return goTo(slide - 1);
        }
        if (matchesKey(key, "down") || key === "j") {
          scrollOffset = Math.min(maxScroll, scrollOffset + 1);
          tui.requestRender();
          return;
        }
        if (matchesKey(key, "up") || key === "k") {
          scrollOffset = Math.max(0, scrollOffset - 1);
          tui.requestRender();
          return;
        }
        if (key >= "1" && key <= String(SLIDE_COUNT)) {
          return goTo(Number(key) - 1);
        }
        if (key === "c" || key === "C") {
          return doCopy();
        }
        if (key === "a" || key === "A") {
          slide = SLIDE_COUNT - 1;
          scrollOffset = 0;
          triggerAi(false);
          return;
        }
        if (key === "r" || key === "R") {
          slide = SLIDE_COUNT - 1;
          scrollOffset = 0;
          triggerAi(true);
          return;
        }
      },
      handleMouse(event) {
        if (event.type === "wheel" && event.wheelDelta) {
          if (maxScroll > 0) {
            scrollOffset = Math.max(0, Math.min(maxScroll, scrollOffset + Math.sign(event.wheelDelta)));
          } else {
            goTo(slide + Math.sign(event.wheelDelta));
          }
          return { handled: true, render: true };
        }
        if (event.type === "click" && event.button === "left") {
          if (event.y === tabRow) {
            const hit = tabSpans.find((s) => event.x >= s.start && event.x < s.end);
            if (hit) {
              goTo(hit.index);
              return { handled: true, render: true };
            }
          }
          if (event.y > tabRow && event.y < footerRow) {
            goTo(slide + 1);
            return { handled: true, render: true };
          }
        }
        return undefined;
      },
    };
  }, { overlay: true, overlayOptions: { width: "88%" } });
}

export default function wrapped(pi: ExtensionAPI) {
  pi.registerCommand("wrapped", {
    description: "Spotify Wrapped-style summary of your Pi sessions (/wrapped [year|all] [--no-ai] [--fresh])",
    handler: (args, ctx) => openWrappedDeck(args, ctx),
  });
}
