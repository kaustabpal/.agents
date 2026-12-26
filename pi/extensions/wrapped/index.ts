import { saveCard } from "./export.js";
import { copyToClipboard, type ExtensionAPI, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { analyzePiSessions } from "./analyzer.js";
import { buildShareCard, renderSlide, SLIDE_COUNT, SLIDE_TITLES, type StoryLoadState } from "./slides.js";
import { rollHero } from "./hybrid.js";
import { buildFallbackStory } from "./story.js";

const FRAME_MS = 65; // ~15 FPS smooth shader animation
const WIPE_MS = 320;
const REVEAL_MS = 420;

interface ParsedArgs {
  year: number | null | undefined;
  noAi: boolean;
  fresh: boolean;
  extras?: boolean;
  invalid?: string;
}

export function parseWrappedArgs(raw: string): ParsedArgs {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  let year: number | null | undefined = undefined;
  let noAi = true;
  let fresh = false;
  let extras = false;

  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (low === "--extras") {
      extras = true;
    } else if (low === "--ai" || low === "--hybrid") {
      noAi = false;
    } else if (low === "--no-ai") {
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
  return extras ? { year, noAi, fresh, extras } : { year, noAi, fresh };
}

async function openWrappedDeck(args: string, ctx: ExtensionCommandContext): Promise<void> {
  const parsed = parseWrappedArgs(args);
  if (parsed.invalid) {
    ctx.ui.notify(`Unknown option "${parsed.invalid}". Usage: /wrapped [year|all] [--hybrid] [--fresh] [--extras]`, "warning");
    return;
  }

  ctx.ui.setStatus("wrapped", "Scanning Pi sessions…");
  let stats;
  try {
    stats = await analyzePiSessions({ year: parsed.year, fresh: parsed.fresh });
  } finally {
    ctx.ui.setStatus("wrapped", undefined);
  }

  const fallback = buildFallbackStory(stats, !!parsed.extras);
  const pages = parsed.extras ? SLIDE_COUNT : 2;
  if (!ctx.hasUI) {
    ctx.ui.notify(buildShareCard(stats, fallback), "info");
    return;
  }

  await ctx.ui.custom<void>((tui, theme, _, done) => {
    let slide = 0;
    let scrollOffset = 0;
    let maxScroll = 0;
    let titleRow = 1;
    let footerRow = 0;
    let wideFooter = false;


    let paused = false;
    let timeSec = 0;
    let lastTick = Date.now();
    let slideEnteredAt = Date.now();
    let aiAbort: AbortController | undefined;
    let notice = "";
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;

    const storyState: StoryLoadState = { status: "fallback", story: fallback };

    const flash = (msg: string) => {
      notice = msg;
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        notice = "";
        tui.requestRender();
      }, 2800);
      tui.requestRender();
    };

    const runStoryGeneration = (fresh: boolean) => {
      if (stats.sessions === 0) return;
      if (parsed.noAi) return flash("Use /wrapped --hybrid for model-guided artwork");
      aiAbort?.abort();
      const controller = new AbortController();
      aiAbort = controller;
      storyState.status = "loading";
      tui.requestRender();

      void rollHero(ctx, stats, fallback, controller.signal, fresh)
        .then((story) => {
          if (controller.signal.aborted) return;
          storyState.story = story;
          storyState.status = "ready";
          slideEnteredAt = Date.now();
          flash(fresh ? "New composition ready" : "Artwork ready · E shows the art scores");
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          storyState.status = storyState.story.modelName ? "ready" : "fallback";
          const msg = err instanceof Error ? err.message : String(err);
          flash(`Keeping current card (${msg})`);
        })
        .finally(() => {
          if (aiAbort === controller) aiAbort = undefined;
          tui.requestRender();
        });
    };

    // Kick off LLM synthesis immediately in the background only when the user opts in.
    if (!parsed.noAi && stats.sessions > 0) {
      runStoryGeneration(parsed.fresh);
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
      slide = ((next % pages) + pages) % pages;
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
        const maxRows = Math.max(14, Math.min(38, tui.terminal.rows - (tui.terminal.rows > 16 ? 3 : 2)));
        const bodyHeight = Math.max(8, maxRows - (parsed.extras ? 7 : 6));

        const edge = (s: string) => "\x1b[38;2;38;212;229m" + s + "\x1b[39m";
        const rule = (l: string, r: string) => edge(l + "─".repeat(Math.max(0, width - 2)) + r);
        const row = (content: string) => {
          const clipped = truncateToWidth(content, inner);
          const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
          return edge("│") + theme.bg("toolPendingBg", " " + clipped + pad + " ") + edge("│");
        };

        const h = storyState.story.hero;
        const title = slide === 0 ? `PI WRAPPED  //  ${stats.scopeLabel}` : SLIDE_TITLES[slide].toUpperCase();
        const tag = storyState.status === "loading" ? "Composing…" : slide === 0 ? (h ? "#" + h.edition : "") : "PRIVATE  ·  " + (slide + 1) + "/" + pages;
        const gap = inner - visibleWidth(title) - visibleWidth(tag);
        const fullHeader = "\x1b[38;2;207;255;50m" + theme.bold(title) + "\x1b[39m" +
          (gap > 0 ? " ".repeat(gap) + theme.fg("dim", tag) : "");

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

        const out: string[] = [rule("╭", "╮")];
        titleRow = out.length;
        out.push(row(fullHeader));
        out.push(rule("├", "┤"));

        for (let i = 0; i < bodyHeight; i++) {
          out.push(row(bodyLines[scrollOffset + i] ?? ""));
        }

        out.push(rule("├", "┤"));
        footerRow = out.length;
        const controls = storyState.status === "loading" ? "Designing with your model · Esc close" :
          (slide ? "Space card · E evidence" + (slide === 1 ? " · S save" : "") : "Space SWOT · E scores · S card · A art") +
          (parsed.noAi ? "" : " · R remix");
        const leftControls = notice ? theme.fg("success", notice) :
          theme.fg("muted", controls + (maxScroll ? " · ↑↓" : "") + " · Esc close");
        wideFooter = !!parsed.extras && inner >= 56;
        if (parsed.extras) out.push(row(theme.fg("dim", wideFooter
          ? "1 Print  2 Flip  3 Review  4 Museum  5 Iceberg  6 Letter"
          : "1–6 browse · S save · P pause")));
        const outFooter = row(leftControls);
        out.push(outFooter, rule("╰", "╯"));

        return out.map((l) => truncateToWidth(l, width, ""));
      },
      handleInput(key) {
        if (matchesKey(key, "escape") || matchesKey(key, "ctrl+c") || key === "q" || key === "Q") {
          cleanup();
          return done(undefined);
        }
        if (matchesKey(key, "space") || key === " ") return goTo(slide ? 0 : 1);
        if (["s","S","a","A"].includes(key)) {
          const shown = storyState.story.hero;
          if (!shown) return;
          if (storyState.status === "loading") return flash("Still composing…");
          try { flash("Saved · " + saveCard(stats, shown, undefined, key.toLowerCase() === "a" ? "art" : slide === 1).split(/[\\/]/).slice(-2).join("/")); }
          catch { flash("Could not write to Downloads"); }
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
          scrollOffset = Math.max(0, scrollOffset - 1);
          tui.requestRender();
          return;
        }
        if (key.length === 1 && key >= "1" && key <= String(pages)) {
          return goTo(Number(key) - 1);
        }
        if (key === "e" || key === "E") {
          if (!stats.sessions) return flash("Open a story card to see its source prompts");
          storyState.evidence = !storyState.evidence;
          scrollOffset = 0;
          tui.requestRender();
          return;
        }
        if (key === "p" || key === "P") {
          paused = !paused;
          lastTick = Date.now();
          tui.requestRender();
          return;
        }
        if (key === "c" || key === "C") {
          if (storyState.status === "loading") return flash("Still composing…");
          return doCopy();
        }
        if (key === "r" || key === "R") {
          runStoryGeneration(true);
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
          if (event.y === footerRow + 1 && event.x >= 2) {
            const x = event.x - 2;
            const starts = [0, 9, 17, 27, 37, 48];
            if (wideFooter) goTo(starts.filter(pos => pos <= x).length - 1);
            return { handled: true, render: true };
          }
          if (event.y === titleRow) { goTo(0); return { handled: true, render: true }; }
          if (event.y > titleRow && event.y < footerRow) {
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
    description: "Generative art card · /wrapped [year|all] [--hybrid uses your model with aggregate stats] [--fresh] [--extras]",
    handler: (args, ctx) => openWrappedDeck(args, ctx),
  });
}
