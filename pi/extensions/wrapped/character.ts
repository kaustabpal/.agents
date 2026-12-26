import { createHash } from "node:crypto";
import type { behavior } from "./behavior.js";
import { groupBy } from "./insights.js";
import type { ArtMotif, ArtPalette, Hero, Prompt, WrappedStats } from "./types.js";

export const shortReply = /^(?:yes|no|ok|okay|go ahead|do it|continue|keep going|proceed|ship it|try again|again|why|thanks|go on|commit and push)[.?!]*$/i;
export function catchphrase(prompts: Prompt[]) {
  return groupBy(prompts.filter(p => p.followUp && shortReply.test(p.text)),
    p => p.text.toLowerCase().replace(/[.?!]+$/, ""))[0];
}

const FALLBACK_ARCHETYPES: ReadonlyArray<{
  title: string;
  description: string;
  motif: ArtMotif;
  palette: ArtPalette;
}> = [
  {
    title: "Systems Logician",
    description: "You are intellectually curious and trace how systems behave beneath the surface before committing to an implementation.",
    motif: "astrolabe",
    palette: "cyberpunk",
  },
  {
    title: "Systems Architect",
    description: "You define crisp technical boundaries up front and steer agents with exacting constraints to protect code integrity.",
    motif: "cathedral",
    palette: "glacial-forge",
  },
  {
    title: "Context Engineer",
    description: "You lead with clear intent and concrete examples so every implementation lands close to the target on the first pass.",
    motif: "lattice",
    palette: "jade-circuit",
  },
  {
    title: "Rapid Prototyper",
    description: "You learn by shaping live code, pushing Pi through tight iteration loops until rough ideas turn into working tools.",
    motif: "vortex",
    palette: "cyberpunk",
  },
  {
    title: "Stack Strategist",
    description: "You pair architectural guardrails with decisive course corrections, guiding complex multi-file builds from idea to ship.",
    motif: "horizon",
    palette: "solar-noir",
  },
  {
    title: "Iterative Tinkerer",
    description: "You combine deep curiosity with fast hands-on experiments, testing bold hypotheses in code until the right design emerges.",
    motif: "topography",
    palette: "cyberpunk",
  },
  {
    title: "Pragmatic Shipper",
    description: "You keep momentum high with concise direction, trusting tight handoffs to move features smoothly across the finish line.",
    motif: "horizon",
    palette: "ultraviolet",
  },
  {
    title: "Software Builder",
    description: "Your 2026 engineering signature is taking shape. A few more sessions with Pi will reveal your distinct working style.",
    motif: "astrolabe",
    palette: "cyberpunk",
  },
];

export function character(stats: WrappedStats, profile: ReturnType<typeof behavior>): Hero {
  const { prompts, longestStreak } = stats;
  const { kind, tagline, attributes, sample } = profile;
  const preset = FALLBACK_ARCHETYPES[kind] ?? FALLBACK_ARCHETYPES[0];
  const [spread, alignment, contrast, echo] = attributes.map(a => a.value);
  const art = { spread, alignment, contrast, echo };
  const digest = createHash("sha256").update("card-v4/" + stats.scopeLabel + JSON.stringify(art));
  for (const p of prompts) digest.update(`|${p.ts},${p.words},${p.calls}`);
  const edition = digest.digest("hex").slice(0, 8).toUpperCase();
  return {
    name: preset.title,
    medium: "Procedural edition",
    motif: preset.motif,
    palette: preset.palette,
    art,
    personality: preset.title,
    tagline,
    description: preset.description,
    sample,
    edition,
    seed: parseInt(edition, 16),
    attributes: attributes.map(a => ({ ...a, value: Math.min(99, a.value) })),
    level: Math.min(99, Math.max(1, Math.ceil(Math.sqrt(prompts.length)))),
    tier: longestStreak >= 21 ? "Legendary" : longestStreak >= 7 ? "Epic" : longestStreak >= 3 ? "Rare" : "Origin",
  };
}
