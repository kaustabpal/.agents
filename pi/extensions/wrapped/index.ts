import { copyToClipboard, type ExtensionAPI, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { analyzePiSessions } from "./analyzer.js";
import { getPalette, type RGB3 } from "./avatar.js";
import { formatBorderStats, saveCard } from "./export.js";
import { loadCachedCard, rollCard } from "./hybrid.js";
import { buildShareCard, renderSlide, SLIDE_COUNT, type StoryLoadState } from "./slides.js";
import { buildFallbackStory } from "./story.js";

const FRAME_MS = 65; // ~15 FPS smooth shader animation
const WIPE_MS = 320;
const REVEAL_MS = 420;

function tint(c: RGB3, s: string): string {
  return `\x1b[38;2;${c[0]};${c[1]};${c[2]}m${s}\x1b[39m`;
}

function buildTopBorder(width: number, leftLabel: string, rightLabel: string, borderColor: RGB3, labelColor: RGB3): string {
  const inner = Math.max(0, width - 2);
  const left = ` ${leftLabel} `;
  const right = rightLabel ? ` ${rightLabel} ` : "";
  const minDashes = 3;
  if (left.length + right.length + minDashes > inner) {
    const compact = truncateToWidth(leftLabel, Math.max(4, inner - 4));
    const fill = Math.max(0, inner - compact.length - 3);
    return tint(borderColor, "╭─") + tint(labelColor, ` ${compact} `) + tint(borderColor, "─".repeat(fill) + "╮");
  }
  const mid = Math.max(1, inner - left.length - right.length - 2);
  return (
    tint(borderColor, "╭─") +
    tint(labelColor, left) +
    tint(borderColor, "─".repeat(mid)) +
    (right ? tint(borderColor, right) : "") +
    tint(borderColor, "─╮")
  );
}

function buildBottomBorder(width: number, centerLabel: string, borderColor: RGB3, labelColor: RGB3): string {
  const inner = Math.max(0, width - 2);
  const clipped = truncateToWidth(centerLabel, Math.max(4, inner - 4));
  const pill = ` ${clipped} `;
  const rem = Math.max(0, inner - pill.length);
  const left = Math.floor(rem / 2);
  const right = rem - left;
  return (
    tint(borderColor, "╰" + "─".repeat(left)) +
    tint(labelColor, pill) +
    tint(borderColor, "─".repeat(right) + "╯")
  );
}

async function openWrappedDeck(ctx: ExtensionCommandContext): Promise<void> {
  ctx.ui.setStatus("wrapped", "Scanning Pi sessions…");
  let stats;
  try {
    stats = await analyzePiSessions();
  } finally {
    ctx.ui.setStatus("wrapped", undefined);
  }

  const fallback = buildFallbackStory(stats);
  const activeModel = ctx.model;
  const modelLabel = activeModel ? (activeModel.name || activeModel.id) : undefined;
  const cachedAi = activeModel
    ? loadCachedCard(stats, fallback, activeModel.provider, activeModel.id, modelLabel)
    : null;

  if (!ctx.hasUI) {
    let story = cachedAi ?? fallback;
    if (!cachedAi && stats.sessions > 0 && activeModel) {
      try {
        story = await rollCard(ctx, stats, fallback, new AbortController().signal, false);
      } catch {
        story = fallback;
      }
    }
    ctx.ui.notify(buildShareCard(stats, story), "info");
    return;
  }

  await ctx.ui.custom<void>((tui, theme, _, done) => {
    let slide = 0;
    let scrollOffset = 0;
    let maxScroll = 0;
    let footerRow = 0;

    let paused = false;
    let timeSec = 0;
    let lastTick = Date.now();
    let slideEnteredAt = Date.now();
    let aiAbort: AbortController | undefined;
    let notice = "";
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;

    const needsInitialGen = !cachedAi && stats.sessions > 0;
    const storyState: StoryLoadState = {
      status: needsInitialGen ? "loading" : cachedAi ? "ready" : "fallback",
      story: cachedAi ?? fallback,
      modelLabel,
    };

    const flash = (msg: string) => {
      notice = msg;
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        notice = "";
        tui.requestRender();
      }, 2800);
      tui.requestRender();
    };

    const runCardGeneration = (fresh: boolean) => {
      if (stats.sessions === 0) return;
      aiAbort?.abort();
      const controller = new AbortController();
      aiAbort = controller;
      storyState.status = "loading";
      storyState.evidence = false;
      scrollOffset = 0;
      tui.requestRender();

      void rollCard(ctx, stats, fallback, controller.signal, fresh)
        .then((story) => {
          if (controller.signal.aborted) return;
          storyState.story = story;
          storyState.status = "ready";
          slideEnteredAt = Date.now();
          flash(fresh ? "Remixed card ready" : "Card ready · Space flips to SWOT");
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          storyState.status = storyState.story.modelName ? "ready" : "fallback";
          const msg = err instanceof Error ? err.message : String(err);
          flash(`Using local card (${msg})`);
        })
        .finally(() => {
          if (aiAbort === controller) aiAbort = undefined;
          tui.requestRender();
        });
    };

    if (needsInitialGen) {
      runCardGeneration(false);
    }

    const animTimer = setInterval(() => {
      const now = Date.now();
      if (!paused) {
        timeSec += (now - lastTick) / 1000;
        tui.requestRender();
      }
      lastTick = now;
    }, FRAME_MS);

    const cleanup = () => {
      clearInterval(animTimer);
      aiAbort?.abort();
      aiAbort = undefined;
      if (noticeTimer) {
        clearTimeout(noticeTimer);
        noticeTimer = undefined;
      }
    };

    const goTo = (next: number) => {
      if (storyState.status === "loading") return;
      slide = ((next % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
      storyState.evidence = false;
      scrollOffset = 0;
      slideEnteredAt = Date.now();
      tui.requestRender();
    };

    const doCopy = () => {
      const card = buildShareCard(stats, storyState.story);
      void copyToClipboard(card)
        .then(() => flash("Copied Wrapped card to clipboard"))
        .catch((err: unknown) => flash(`Copy failed: ${err instanceof Error ? err.message : String(err)}`));
    };

    return {
      invalidate() {},
      render(width) {
        const inner = Math.max(24, width - 4);
        const maxRows = Math.max(18, Math.min(42, tui.terminal.rows - (tui.terminal.rows > 16 ? 3 : 2)));
        // 2 card border rows (top + bottom) + 1 quiet controls line outside the card
        const bodyHeight = Math.max(12, maxRows - 3);

        const h = storyState.story.hero;
        const pal = getPalette(h?.palette);
        const isLoading = storyState.status === "loading";
        const borderCol = pal.primary;
        const labelCol = pal.highlight;

        const row = (content: string) => {
          const clipped = truncateToWidth(content, inner);
          const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
          return tint(borderCol, "│") + theme.bg("toolPendingBg", " " + clipped + pad + " ") + tint(borderCol, "│");
        };

        const topLeft = `PI WRAPPED · ${stats.scopeLabel}`;
        const topRight = isLoading ? "GENERATING…" : (h ? `#${h.edition}` : "");
        const bottomLabel = formatBorderStats(stats);

        const elapsedSinceEnter = Date.now() - slideEnteredAt;
        const wipeProgress = paused ? 1 : Math.min(1, elapsedSinceEnter / WIPE_MS);
        const revealProgress = paused ? 1 : Math.min(1, elapsedSinceEnter / REVEAL_MS);

        const bodyLines = renderSlide({
          index: slide,
          stats,
          state: storyState,
          theme,
          width: inner,
          bodyHeight,
          timeSec,
          wipeProgress,
          revealProgress,
        });

        maxScroll = Math.max(0, bodyLines.length - bodyHeight);
        scrollOffset = Math.max(0, Math.min(maxScroll, scrollOffset));

        const out: string[] = [buildTopBorder(width, topLeft, topRight, borderCol, labelCol)];
        for (let i = 0; i < bodyHeight; i++) {
          out.push(row(bodyLines[scrollOffset + i] ?? ""));
        }
        out.push(buildBottomBorder(width, bottomLabel, borderCol, labelCol));

        footerRow = out.length;
        const controls = isLoading
          ? `Generating with ${modelLabel || "active model"} · Esc cancel`
          : (slide ? "Space front · S save" : "Space back · S save · A art") + " · R remix · C copy · Esc close";
        const statusLine = notice
          ? "  " + theme.fg("success", notice)
          : "  " + theme.fg("muted", controls + (maxScroll ? " · ↑↓" : ""));
        out.push(statusLine);

        return out.map((l) => truncateToWidth(l, width, ""));
      },
      handleInput(key) {
        if (matchesKey(key, "escape") || matchesKey(key, "ctrl+c") || key === "q" || key === "Q") {
          cleanup();
          return done(undefined);
        }
        if (storyState.status === "loading") return;
        if (matchesKey(key, "space") || key === " ") return goTo(slide ? 0 : 1);
        if (["s", "S", "a", "A"].includes(key)) {
          const shown = storyState.story.hero;
          if (!shown) return;
          try {
            const target = key.toLowerCase() === "a" ? "art" : slide === 1;
            const saved = saveCard(stats, shown, undefined, target, storyState.story.cards[1]);
            flash("Saved · " + saved.split(/[\\/]/).slice(-2).join("/"));
          } catch {
            flash("Could not write to Downloads");
          }
          return;
        }
        if (matchesKey(key, "right") || matchesKey(key, "enter") || key === "l") {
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
          scrollOffset = Math.max(0, Math.min(maxScroll, scrollOffset - 1));
          tui.requestRender();
          return;
        }
        if (key === "1" || key === "2") {
          return goTo(Number(key) - 1);
        }
        if (key === "p" || key === "P") {
          paused = !paused;
          lastTick = Date.now();
          tui.requestRender();
          return;
        }
        if (key === "c" || key === "C") {
          return doCopy();
        }
        if (key === "r" || key === "R") {
          runCardGeneration(true);
          return;
        }
      },
      handleMouse(event) {
        if (storyState.status === "loading") return undefined;
        if (event.type === "wheel" && event.wheelDelta) {
          if (maxScroll > 0) {
            scrollOffset = Math.max(0, Math.min(maxScroll, scrollOffset + Math.sign(event.wheelDelta)));
          } else {
            goTo(slide + Math.sign(event.wheelDelta));
          }
          return { handled: true, render: true };
        }
        if (event.type === "click" && event.button === "left") {
          if (event.y > 0 && event.y < footerRow - 1) {
            goTo(slide + 1);
            return { handled: true, render: true };
          }
        }
        return undefined;
      },
    };
  }, { overlay: true, overlayOptions: { width: 68, margin: 1 } });
}

export default function wrapped(pi: ExtensionAPI) {
  pi.registerCommand("wrapped", {
    description: "2026 Pi trading card powered by your active model",
    handler: (_args, ctx) => openWrappedDeck(ctx),
  });
}
