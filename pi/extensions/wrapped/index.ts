import { analyzePiSessions } from "./analyzer.js";
import { getPalette, type RGB3 } from "./avatar.js";
import { formatBorderStats, formatSavePath, saveCard } from "./export.js";
import { loadCachedCard, resolveActiveModel, rollCard } from "./hybrid.js";
import { buildShareCard, renderSlide, SLIDE_COUNT, type StoryLoadState } from "./slides.js";
import { buildFallbackStory } from "./story.js";
import { matchesKey, truncateToWidth, visibleWidth } from "./tui-utils.js";
import type { HostCommandContext, HostExtensionAPI, HostTheme } from "./types.js";
import { saveCardVideo } from "./video.js";

const FRAME_MS = 65; // ~15 FPS smooth shader animation
const WIPE_MS = 320;
const REVEAL_MS = 420;

function tint(c: RGB3, s: string): string {
  return `\x1b[38;2;${c[0]};${c[1]};${c[2]}m${s}\x1b[39m`;
}

function solidTag(bg: RGB3, fg: RGB3, text: string): string {
  return `\x1b[48;2;${bg[0]};${bg[1]};${bg[2]};38;2;${fg[0]};${fg[1]};${fg[2]};1m${text}\x1b[0m`;
}

// Cyberpunk TCG top HUD rail aligned strictly to `width` columns.
function buildCyberTopRail(width: number, rightBadge: string, accent: RGB3, ink: RGB3): string {
  const inner = Math.max(4, width - 2);
  const badgeText = ` ${rightBadge} `;
  const leftBracket = "━━━";
  const rightTail = "─";
  const fill = Math.max(1, inner - visibleWidth(leftBracket) - badgeText.length - rightTail.length);
  return (
    tint(accent, "╭") +
    tint(accent, leftBracket) +
    tint(accent, "─".repeat(fill)) +
    solidTag(accent, ink, badgeText) +
    tint(accent, rightTail + "╮")
  );
}

// Cyberpunk TCG bottom collector strip aligned strictly to `width` columns with zero truncation.
function buildCyberBottomRail(
  width: number,
  yearLabel: string,
  edition: string,
  statsLabel: string,
  primary: RGB3,
  accent: RGB3,
  highlight: RGB3,
  ink: RGB3,
): string {
  const inner = Math.max(4, width - 2);
  const leftLead = "─";
  const leftPart = edition
    ? solidTag(accent, ink, ` ${yearLabel} `) + solidTag(primary, ink, ` #${edition} `) + tint(primary, " ┃▏┃")
    : solidTag(accent, ink, ` ${yearLabel} `);
  const leftW = visibleWidth(leftLead) + visibleWidth(leftPart);
  const availStats = inner - leftW - 4;
  if (availStats < 8) {
    const pad = Math.max(0, inner - leftW);
    return tint(primary, "╰" + leftLead) + leftPart + tint(primary, "─".repeat(pad) + "╯");
  }
  const clippedStats = truncateToWidth(statsLabel, availStats);
  const rightPart = ` ${clippedStats} `;
  const rightTail = "─";
  const mid = Math.max(1, inner - leftW - visibleWidth(rightPart) - rightTail.length);
  return (
    tint(primary, "╰" + leftLead) +
    leftPart +
    tint(primary, "─".repeat(mid)) +
    tint(highlight, rightPart) +
    tint(primary, rightTail + "╯")
  );
}

function safeFg(theme: HostTheme, token: string, text: string): string {
  try {
    return theme.fg(token, text);
  } catch {
    return text;
  }
}

function safeBg(theme: HostTheme, token: string, text: string): string {
  if (typeof theme.bg !== "function") return text;
  try {
    return theme.bg(token, text);
  } catch {
    return text;
  }
}

async function openWrappedDeck(ctx: HostCommandContext): Promise<void> {
  ctx.ui.setStatus?.("foil", "Scanning sessions…");
  let stats;
  try {
    stats = await analyzePiSessions();
  } finally {
    ctx.ui.setStatus?.("foil", undefined);
  }

  const fallback = buildFallbackStory(stats);
  const activeModel = resolveActiveModel(ctx);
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
    let remixNonce = 0;
    let exportStatus = "";
    let saveMenuOpen = false;
    let saveChoice: 0 | 1 = 0; // 0 = Video (recommended), 1 = PNG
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
      const prevHero = storyState.story.hero;
      const remixOpts = fresh
        ? { avoidMotif: prevHero?.motif, avoidPalette: prevHero?.palette, remixNonce: ++remixNonce }
        : {};
      storyState.status = "loading";
      storyState.evidence = false;
      scrollOffset = 0;
      tui.requestRender();

      void rollCard(ctx, stats, fallback, controller.signal, fresh, remixOpts)
        .then((story) => {
          if (controller.signal.aborted) return;
          storyState.story = story;
          storyState.status = "ready";
          slideEnteredAt = Date.now();
          flash(fresh ? "Refreshed card ready" : "Card ready · Space flips to back");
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
        timeSec += ((now - lastTick) / 1000) * 0.65;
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

    const triggerSavePng = () => {
      const shown = storyState.story.hero;
      if (!shown || exportStatus) return;
      saveMenuOpen = false;
      exportStatus = "Saving PNG…";
      tui.requestRender();
      setTimeout(() => {
        try {
          const saved = saveCard(stats, shown);
          exportStatus = "";
          flash("Saved PNG · " + formatSavePath(saved));
        } catch {
          exportStatus = "";
          flash("Could not save PNG");
        }
      }, 40);
    };

    const triggerSaveVideo = () => {
      const shown = storyState.story.hero;
      if (!shown || exportStatus) return;
      saveMenuOpen = false;
      exportStatus = "Saving video… 0%";
      tui.requestRender();
      // Give the TUI one tick to paint "Saving video…" immediately before encoding begins.
      setTimeout(() => {
        void saveCardVideo(stats, shown, undefined, (pct) => {
          if (!exportStatus) return;
          exportStatus = pct >= 99 ? "Finalizing video…" : `Saving video… ${pct}%`;
          tui.requestRender();
        })
          .then(({ path, format }) => {
            exportStatus = "";
            const label = format === "mp4" ? "Saved MP4" : "Saved GIF";
            flash(`${label} · ` + formatSavePath(path));
          })
          .catch(() => {
            exportStatus = "";
            flash("Could not save video");
          })
          .finally(() => {
            exportStatus = "";
            tui.requestRender();
          });
      }, 40);
    };

    return {
      invalidate() {},
      dispose() {
        cleanup();
      },
      render(width) {
        const inner = Math.max(24, width - 4);
        const termRows = tui?.terminal?.rows ?? process.stdout.rows ?? 36;
        const maxRows = Math.max(18, Math.min(42, termRows - (termRows > 16 ? 3 : 2)));
        const bodyHeight = Math.max(12, maxRows - 3);

        const h = storyState.story.hero;
        const pal = getPalette(h?.palette);
        const isLoading = storyState.status === "loading";

        // Re-apply card background on right padding so inner ANSI resets (\x1b[0m) never leave gaps before the right rail.
        const row = (content: string) => {
          const clipped = truncateToWidth(content, inner);
          const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
          return (
            tint(pal.primary, "│") +
            safeBg(theme, "toolPendingBg", " ") +
            safeBg(theme, "toolPendingBg", clipped) +
            safeBg(theme, "toolPendingBg", pad + " ") +
            tint(pal.primary, "│")
          );
        };

        const rightBadge = isLoading
          ? "GENERATING…"
          : exportStatus
            ? exportStatus.toUpperCase()
            : slide === 0
              ? `PI FOIL · ${stats.scopeLabel}`
              : `CARD BACK · ${stats.scopeLabel}`;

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

        const out: string[] = [buildCyberTopRail(width, rightBadge, pal.primary, pal.void)];
        for (let i = 0; i < bodyHeight; i++) {
          out.push(row(bodyLines[scrollOffset + i] ?? ""));
        }
        const compactStats = formatBorderStats(stats).replace(" SESSIONS", " SESS").replace(" DAYS", "D");
        out.push(
          buildCyberBottomRail(
            width,
            stats.scopeLabel,
            isLoading ? "" : (h?.edition ?? ""),
            compactStats,
            pal.primary,
            pal.accent,
            pal.highlight,
            pal.void,
          ),
        );

        footerRow = out.length;
        const controls = isLoading
          ? `Generating with ${modelLabel || "active model"} · Esc cancel`
          : (slide ? "Space front" : "Space back") + " · S save · R refresh · Esc close";
        const videoOpt = saveChoice === 0
          ? solidTag(pal.primary, pal.void, " ▸ Video (recommended) ")
          : safeFg(theme, "muted", " Video (recommended) ");
        const pngOpt = saveChoice === 1
          ? solidTag(pal.primary, pal.void, " ▸ PNG ")
          : safeFg(theme, "muted", " PNG ");
        const savePromptLine = "  " + safeFg(theme, "text", "Save:") + " " + videoOpt + " " + pngOpt + safeFg(theme, "dim", "  ←→ Enter · Esc");
        const statusLine = exportStatus
          ? "  " + safeFg(theme, "accent", `◆ ${exportStatus}`)
          : saveMenuOpen
            ? savePromptLine
            : notice
              ? "  " + safeFg(theme, "success", notice)
              : "  " + safeFg(theme, "muted", controls + (maxScroll ? " · ↑↓" : ""));
        out.push(statusLine);

        return out.map((l) => truncateToWidth(l, width, ""));
      },
      handleInput(key) {
        if (saveMenuOpen) {
          if (matchesKey(key, "escape") || key === "s" || key === "S" || key === "q" || key === "Q") {
            saveMenuOpen = false;
            tui.requestRender();
            return;
          }
          if (matchesKey(key, "ctrl+c")) {
            cleanup();
            return done(undefined);
          }
          if (matchesKey(key, "left") || matchesKey(key, "right") || matchesKey(key, "tab") || key === "h" || key === "l") {
            saveChoice = saveChoice === 0 ? 1 : 0;
            tui.requestRender();
            return;
          }
          if (key === "1" || key === "v" || key === "V") return triggerSaveVideo();
          if (key === "2" || key === "p" || key === "P") return triggerSavePng();
          if (matchesKey(key, "enter") || matchesKey(key, "space") || key === " ") {
            return saveChoice === 0 ? triggerSaveVideo() : triggerSavePng();
          }
          return;
        }
        if (matchesKey(key, "escape") || matchesKey(key, "ctrl+c") || key === "q" || key === "Q") {
          cleanup();
          return done(undefined);
        }
        if (storyState.status === "loading") return;
        if (matchesKey(key, "space") || key === " ") return goTo(slide ? 0 : 1);
        if (key === "s" || key === "S") {
          if (!storyState.story.hero || exportStatus) return;
          saveChoice = 0;
          saveMenuOpen = true;
          tui.requestRender();
          return;
        }
        if (key === "v" || key === "V") {
          return triggerSaveVideo();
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
          const triggerSavePng = () => {
      const shown = storyState.story.hero;
      if (!shown || exportStatus) return;
      saveMenuOpen = false;
      exportStatus = "Saving PNG…";
      tui.requestRender();
      setTimeout(() => {
        try {
          const saved = saveCard(stats, shown);
          exportStatus = "";
          flash("Saved PNG · " + formatSavePath(saved));
        } catch {
          exportStatus = "";
          flash("Could not save PNG");
        }
      }, 40);
    };

    const triggerSaveVideo = () => {
      const shown = storyState.story.hero;
      if (!shown || exportStatus) return;
      saveMenuOpen = false;
      exportStatus = "Saving video… 0%";
      tui.requestRender();
      // Give the TUI one tick to paint "Saving video…" immediately before encoding begins.
      setTimeout(() => {
        void saveCardVideo(stats, shown, undefined, (pct) => {
          if (!exportStatus) return;
          exportStatus = pct >= 99 ? "Finalizing video…" : `Saving video… ${pct}%`;
          tui.requestRender();
        })
          .then(({ path, format }) => {
            exportStatus = "";
            const label = format === "mp4" ? "Saved MP4" : "Saved GIF";
            flash(`${label} · ` + formatSavePath(path));
          })
          .catch(() => {
            exportStatus = "";
            flash("Could not save video");
          })
          .finally(() => {
            exportStatus = "";
            tui.requestRender();
          });
      }, 40);
    };

    return { handled: true, render: true };
        }
        if (event.type === "click" && event.button === "left") {
          if (event.y > 0 && event.y < footerRow - 1) {
            goTo(slide + 1);
            const triggerSavePng = () => {
      const shown = storyState.story.hero;
      if (!shown || exportStatus) return;
      saveMenuOpen = false;
      exportStatus = "Saving PNG…";
      tui.requestRender();
      setTimeout(() => {
        try {
          const saved = saveCard(stats, shown);
          exportStatus = "";
          flash("Saved PNG · " + formatSavePath(saved));
        } catch {
          exportStatus = "";
          flash("Could not save PNG");
        }
      }, 40);
    };

    const triggerSaveVideo = () => {
      const shown = storyState.story.hero;
      if (!shown || exportStatus) return;
      saveMenuOpen = false;
      exportStatus = "Saving video… 0%";
      tui.requestRender();
      // Give the TUI one tick to paint "Saving video…" immediately before encoding begins.
      setTimeout(() => {
        void saveCardVideo(stats, shown, undefined, (pct) => {
          if (!exportStatus) return;
          exportStatus = pct >= 99 ? "Finalizing video…" : `Saving video… ${pct}%`;
          tui.requestRender();
        })
          .then(({ path, format }) => {
            exportStatus = "";
            const label = format === "mp4" ? "Saved MP4" : "Saved GIF";
            flash(`${label} · ` + formatSavePath(path));
          })
          .catch(() => {
            exportStatus = "";
            flash("Could not save video");
          })
          .finally(() => {
            exportStatus = "";
            tui.requestRender();
          });
      }, 40);
    };

    return { handled: true, render: true };
          }
        }
        return undefined;
      },
    };
  }, { overlay: true, overlayOptions: { width: 72, margin: 1 } });
}

export default function foil(pi: HostExtensionAPI) {
  pi.registerCommand("foil", {
    description: "2026 holographic engineering trading card powered by your active model",
    handler: (_args, ctx) => openWrappedDeck(ctx),
  });
}
