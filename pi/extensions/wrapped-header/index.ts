/**
 * Wrapped header extension
 *
 * On session start, replaces Pi's startup header with a compact Phosphor
 * stats card covering the rolling last 30 days. Uses cached digests for
 * instant startup, refreshes incrementally in the background, and updates
 * live when switching models.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { aggregateSessionDigests, loadCachedSnapshot, loadSessionDigests } from "./analyzer.js";
import {
  createWrappedHeader,
  withModelDisplayNames,
  type ModelInfoLike,
  type WrappedHeaderComponent,
} from "./header.js";
import type { DigestSnapshot, WrappedStats } from "./types.js";

export const HEADER_WINDOW_DAYS = 30;

function getRegistryModels(ctx: ExtensionContext): readonly ModelInfoLike[] {
  return typeof ctx.modelRegistry?.getAll === "function" ? ctx.modelRegistry.getAll() : [];
}

function buildDisplayStats(
  snapshot: DigestSnapshot,
  modelId: string | undefined,
  models: readonly ModelInfoLike[],
): WrappedStats {
  const stats = aggregateSessionDigests(snapshot, {
    windowDays: HEADER_WINDOW_DAYS,
    modelFilter: modelId,
  });
  return withModelDisplayNames(stats, models);
}

export default function wrappedHeader(pi: ExtensionAPI) {
  let runId = 0;
  let activeSnapshot: DigestSnapshot | null = null;
  let activeModelId: string | undefined;
  let activeModels: readonly ModelInfoLike[] = [];
  let headerComponent: WrappedHeaderComponent | null = null;
  let tuiRef: TUI | null = null;

  const mountOrUpdate = (ctx: ExtensionContext, stats: WrappedStats) => {
    if (headerComponent) {
      headerComponent.update(stats);
      tuiRef?.requestRender();
      return;
    }
    ctx.ui.setHeader((tui, theme) => {
      tuiRef = tui;
      const component = createWrappedHeader(theme, stats);
      headerComponent = component;
      const baseDispose = component.dispose.bind(component);
      return {
        render: (width: number) => component.render(width),
        update: (nextStats: WrappedStats) => component.update(nextStats),
        invalidate: () => component.invalidate(),
        dispose: () => {
          baseDispose();
          if (headerComponent === component) {
            headerComponent = null;
            tuiRef = null;
          }
        },
      };
    });
  };

  pi.on("session_start", (_event, ctx) => {
    if (!ctx.hasUI) return;
    const currentRun = ++runId;
    headerComponent = null;
    tuiRef = null;
    activeModelId = ctx.model?.id;
    activeModels = getRegistryModels(ctx);

    try {
      const cached = loadCachedSnapshot();
      if (cached) {
        activeSnapshot = cached;
        mountOrUpdate(ctx, buildDisplayStats(cached, activeModelId, activeModels));
      }
    } catch {
      // Fall through to async refresh.
    }

    void loadSessionDigests({ windowDays: HEADER_WINDOW_DAYS })
      .then((fresh) => {
        if (currentRun !== runId) return;
        const hadHeader = headerComponent !== null;
        activeSnapshot = fresh;
        if (!hadHeader || fresh.changed) {
          mountOrUpdate(ctx, buildDisplayStats(fresh, activeModelId, activeModels));
        }
      })
      .catch(() => {
        // Keep the built-in or cached header when sessions cannot be analyzed.
      });
  });

  pi.on("model_select", (event, ctx) => {
    if (!ctx.hasUI) return;
    activeModelId = event.model?.id ?? ctx.model?.id;
    activeModels = getRegistryModels(ctx);
    if (!activeSnapshot) return;
    try {
      mountOrUpdate(ctx, buildDisplayStats(activeSnapshot, activeModelId, activeModels));
    } catch {
      // Non-fatal UI refresh failure.
    }
  });
}
