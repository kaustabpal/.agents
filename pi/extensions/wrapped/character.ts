import { createHash } from "node:crypto";
import { groupBy } from "./insights.js";
import type { Hero, Prompt, WrappedStats } from "./types.js";
import type { behavior } from "./behavior.js";

export const shortReply = /^(?:yes|no|ok|okay|go ahead|do it|continue|keep going|proceed|ship it|try again|again|why|thanks|go on|commit and push)[.?!]*$/i;
export function catchphrase(prompts: Prompt[]) {
  return groupBy(prompts.filter(p => p.followUp && shortReply.test(p.text)),
    p => p.text.toLowerCase().replace(/[.?!]+$/, ""))[0];
}

export function character(stats: WrappedStats, profile: ReturnType<typeof behavior>): Hero {
  const { prompts, longestStreak } = stats;
  const { kind, personality, tagline, attributes, sample } = profile;
  const name = ["Open Orbit", "Fine Lines", "Signal Bloom", "Afterimage", "Phase Lock",
    "Strange Attractor", "Impulse", "First Light"][kind];
  const [spread,alignment,contrast,echo] = attributes.map(a => a.value);
  const art = {spread,alignment,contrast,echo};
  const digest = createHash("sha256").update("flux-01/" + stats.scopeLabel + JSON.stringify(art));
  for (const p of prompts) digest.update(`|${p.ts},${p.words},${p.calls}`);
  const edition = digest.digest("hex").slice(0,8).toUpperCase();
  return {
    name, medium: "Generative print", art, personality, tagline, sample, edition, seed:parseInt(edition,16), attributes,
    level:Math.min(99,Math.ceil(Math.sqrt(prompts.length))),
    tier:longestStreak>=21?"Legendary":longestStreak>=7?"Epic":longestStreak>=3?"Rare":"Origin",
  };
}
