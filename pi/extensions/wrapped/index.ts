import { copyToClipboard, type ExtensionAPI, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { analyzePiSessions } from "./analyzer.js";
import { buildShareCard, renderSlide, SLIDE_COUNT, SLIDE_TITLES, type StoryLoadState } from "./slides.js";
import { buildFallbackStory, generateWrappedStory, loadCachedStory } from "./story.js";

const FRAME_MS = 65; // ~15 FPS smooth shader animation
const WIPE_MS = 320;
const REVEAL_MS = 420;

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

  const fallback = buildFallbackStory(stats);
  const cached = !parsed.fresh && !parsed.noAi
    ? loadCachedStory(stats.scopeLabel, stats.sessions)
    : null;

  if (!ctx.hasUI) {
    ctx.ui.notify(buildShareCard(stats, cached ?? fallback), "info");
    return;
  }

  await ctx.ui.custom<void>((tui, theme, _, done) => {
    let slide = 0;
    let scrollOffset = 0;
    let maxScroll = 0;
    let tabRow = 1;
    let footerRow = 0;
    let tabSpans: Array<{ start: number; end: number; index: number }> = [];

    let paused = false;
    let timeSec = 0;
    let lastTick = Date.now();
    let slideEnteredAt = Date.now();
    let aiAbort: AbortController | undefined;
    let notice = "";
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;

    const storyState: StoryLoadState = cached
      ? { status: "ready", story: cached }
      : { status: parsed.noAi || stats.sessions === 0 ? "fallback" : "loading", story: fallback };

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
      aiAbort?.abort();
      const controller = new AbortController();
      aiAbort = controller;
      storyState.status = "loading";
      tui.requestRender();

      void generateWrappedStory(ctx, stats, controller.signal, { fresh })
        .then((story) => {
          if (controller.signal.aborted) return;
          storyState.story = story;
          storyState.status = "ready";
          slideEnteredAt = Date.now();
          flash(fresh ? "Fresh AI story unlocked" : "AI story ready");
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          storyState.status = "fallback";
          const msg = err instanceof Error ? err.message : String(err);
          flash(`Using local story (${msg})`);
        })
        .finally(() => {
          if (aiAbort === controller) aiAbort = undefined;
          tui.requestRender();
        });
    };

    // Kick off LLM synthesis immediately in the background if not cached and not --no-ai.
    if (!cached && !parsed.noAi && stats.sessions > 0) {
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
      slide = ((next % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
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
        const maxRows = Math.max(14, Math.min(28, tui.terminal.rows - (tui.terminal.rows > 16 ? 3 : 2)));
        const bodyHeight = Math.max(8, maxRows - 6);

        const edge = (s: string) => theme.fg("border", s);
        const rule = (l: string, r: string) => edge(l + "─".repeat(Math.max(0, width - 2)) + r);
        const row = (content: string) => {
          const clipped = truncateToWidth(content, inner);
          const pad = " ".repeat(Math.max(0, inner - visibleWidth(clipped)));
          return edge("│") + theme.bg("toolPendingBg", " " + clipped + pad + " ") + edge("│");
        };

        // Top slide strip with clickable tabs
        tabSpans = [];
        let cursorX = 2;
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
        const statusDot = storyState.status === "loading"
          ? theme.fg("accent", "⬡ AI…")
          : storyState.status === "ready"
            ? theme.fg("success", "✦ AI")
            : theme.fg("dim", "local");
        const rightTag = `${statusDot}  ${theme.fg("dim", `${slide + 1}/${SLIDE_COUNT}`)}`;
        const headerGap = Math.max(1, inner - visibleWidth(tabLine) - visibleWidth(rightTag));
        const fullHeader = visibleWidth(tabLine) + visibleWidth(rightTag) + 1 <= inner
          ? tabLine + " ".repeat(headerGap) + rightTag
          : tabLine;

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
        tabRow = out.length;
        out.push(row(fullHeader));
        out.push(rule("├", "┤"));

        for (let i = 0; i < bodyHeight; i++) {
          out.push(row(bodyLines[scrollOffset + i] ?? ""));
        }

        out.push(rule("├", "┤"));
        footerRow = out.length;
        const leftControls = notice
          ? theme.fg("success", notice)
          : theme.fg("muted", "←/→") + theme.fg("dim", " cards  ·  ") +
            theme.fg("muted", "1–6") + theme.fg("dim", " jump  ·  ") +
            theme.fg("muted", "r") + theme.fg("dim", " remix AI  ·  ") +
            theme.fg("muted", "c") + theme.fg("dim", " copy  ·  ") +
            theme.fg("muted", "p") + theme.fg("dim", paused ? " play  ·  " : " pause  ·  ") +
            theme.fg("muted", "Esc") + theme.fg("dim", " close");
        const outFooter = row(leftControls);
        out.push(outFooter, rule("╰", "╯"));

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
    description: "Animated shader & AI-crafted Wrapped story deck for your Pi sessions (/wrapped [year|all] [--no-ai] [--fresh])",
    handler: (args, ctx) => openWrappedDeck(args, ctx),
  });
}
