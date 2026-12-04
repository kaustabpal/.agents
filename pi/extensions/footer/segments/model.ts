import type { RenderedSegment, SegmentContext } from "../types.js";
import { applyColor } from "../theme.js";
import { color } from "./helpers.js";

/** Resolve a config-driven short display label for the active model. */
function resolveNameOverride(ctx: SegmentContext): string | null {
  const overrides = ctx.options.model?.nameOverrides;
  if (!overrides) return null;
  const id = ctx.model?.id;
  const name = ctx.model?.name;
  const idShort = id?.split("/").pop();
  if (id && overrides[id]) return overrides[id];
  if (name && overrides[name]) return overrides[name];
  if (idShort && overrides[idShort]) return overrides[idShort];
  return null;
}

export const modelSegment = {
  id: "model" as const,
  render(ctx: SegmentContext): RenderedSegment {
    let modelName = ctx.model?.name || ctx.model?.id || "no-model";

    const override = resolveNameOverride(ctx);
    if (override) {
      modelName = override;
    } else if (modelName.startsWith("Claude ")) {
      modelName = modelName.slice(7);
    }

    let content = color(ctx, "model", modelName);

    if (ctx.model?.provider) {
      content += ` ${applyColor(ctx.theme, "dim", `(${ctx.model.provider})`)}`;
    }

    return { content, visible: true };
  },
};
