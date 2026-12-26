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
    title: "Signal Logician",
    description: "You are intellectually curious and probe how systems work beneath the surface before committing to a build.",
    motif: "astrolabe",
    palette: "cyberpunk",
  },
  {
    title: "Systems Architect",
    description: "You set crisp technical boundaries up front and steer agents with exacting constraints to protect system integrity.",
    motif: "cathedral",
    palette: "glacial-forge",
  },
  {
    title: "Context Weaver",
    description: "You lead with the why behind every task, pairing clear intent with concrete examples so every iteration lands cleanly.",
    motif: "lattice",
    palette: "jade-circuit",
  },
  {
    title: "Rapid Tinkerer",
    description: "You learn by shaping live drafts, pushing Pi through tight feedback loops until rough ideas click into place.",
    motif: "vortex",
    palette: "cyberpunk",
  },
  {
    title: "Stack Director",
    description: "You combine firm architectural guardrails with decisive follow-ups, guiding complex changes from concept to ship.",
    motif: "horizon",
    palette: "solar-noir",
  },
  {
    title: "Kinetic Explorer",
    description: "You pair relentless curiosity with fast hands-on experiments, testing bold hypotheses in code until the signal emerges.",
    motif: "topography",
    palette: "cyberpunk",
  },
  {
    title: "Flow Strategist",
    description: "You delegate momentum in concise bursts, trusting tight handoffs to keep builds moving at full velocity.",
    motif: "horizon",
    palette: "ultraviolet",
  },
  {
    title: "First-Light Builder",
    description: "Your 2026 engineering signature is just taking shape. A few more sessions will reveal your unmistakable coding style.",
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
  const digest = createHash("sha256").update("card-v3/" + stats.scopeLabel + JSON.stringify(art));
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
