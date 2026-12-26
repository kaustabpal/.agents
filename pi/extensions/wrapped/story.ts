import { behavior } from "./behavior.js";
import { character } from "./character.js";
import type { Card, WrappedStats, WrappedStory } from "./types.js";

/**
 * Local 2-sided fallback card (Front + Procedural Back) used if no active model/auth is available.
 */
export function buildFallbackStory(stats: WrappedStats): WrappedStory {
  if (!stats.prompts.length) return { cards: [] };
  const profile = behavior(stats);
  const hero = character(stats, profile);
  const cards: Card[] = [
    { eyebrow: hero.medium, title: hero.personality, intro: hero.description, rows: [] },
    { eyebrow: "Card back", title: `PI WRAPPED // ${hero.edition}`, intro: "", rows: [] },
  ];
  return { cards, hero };
}
