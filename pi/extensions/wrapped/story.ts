import { behavior } from "./behavior.js";
import { character } from "./character.js";
import type { Card, WrappedStats, WrappedStory } from "./types.js";

/**
 * Local 2-sided fallback card (Front + SWOT) used immediately while the active
 * model composes, or if no model/auth is available.
 */
export function buildFallbackStory(stats: WrappedStats): WrappedStory {
  if (!stats.prompts.length) return { cards: [] };
  const profile = behavior(stats);
  const hero = character(stats, profile);
  const cards: Card[] = [
    { eyebrow: hero.medium, title: hero.name, intro: hero.tagline, rows: [] },
    profile.card,
  ];
  return { cards, hero };
}
