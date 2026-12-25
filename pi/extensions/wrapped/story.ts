import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { type Message, uuidv7 } from "@earendil-works/pi-ai";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { WrappedStats, WrappedStory } from "./types.js";

const STORY_CACHE_VERSION = 4;

interface StoryCacheFile {
  version: number;
  entries: Record<string, { sessionCount: number; story: WrappedStory }>;
}

const SYSTEM_PROMPT = `You are creating a flashy, witty, deeply personal "Spotify Wrapped" story deck for a software engineer based on their Pi coding agent session metadata.

Return ONLY valid JSON matching this exact shape (no markdown code fences, no commentary outside JSON):
{
  "headline": "Short punchy 3-6 word title for their year (no emojis)",
  "subhead": "One vivid sentence capturing their year in motion",
  "archetypeTitle": "Original 2-4 word developer archetype invented strictly from this user's real work and habits. NEVER use cliché words: Alchemist, Wizard, Ninja, Guru, Architect, Commander, Maestro, Maverick, Virtuoso",
  "archetypeRarity": "Short 2-3 word label describing their vibe (optional subtitle)",
  "archetypeTagline": "ONE sharp, memorable dictionary-style sentence (max 88 chars) defining this archetype from how they actually build. Crisp plain English — no generic poetry or metaphors",
  "archetypeTraits": [
    "KNOWN FOR: ultra-punchy 3-5 word phrase naming what they are unmistakably known for from their real logs (no prefix, just the phrase)",
    "DEAD GIVEAWAY: ultra-punchy 3-5 word telltale habit or quote/quirk that gives them away instantly (no prefix, just the phrase)"
  ],
  "eras": [
    { "name": "Era title (2-4 words)", "vibe": "2-3 word mood tag", "blurb": "One punchy sentence about what they actually built in this era, naming real projects/themes." },
    { "name": "...", "vibe": "...", "blurb": "..." },
    { "name": "...", "vibe": "...", "blurb": "..." }
  ],
  "funFacts": [
    { "label": "Short playful badge (2-4 words)", "fact": "One hilarious, uncanny, affectionate fun fact grounded in their real habits (prompt length, late-night clock, politeness, reverts, tool obsessions, streaks, etc.)." },
    { "label": "...", "fact": "..." },
    { "label": "...", "fact": "..." },
    { "label": "...", "fact": "..." }
  ],
  "codingVibe": "Evocative 4-7 word soundtrack/atmosphere label (e.g. 'Lo-Fi Terminal Glow at 11 PM')",
  "signatureMove": "One cheeky sentence describing their unmistakable workflow move",
  "guiltyPleasure": "One affectionate, playful roast based on their real patterns",
  "spiritTool": "Tool name + witty 5-8 word reason why it's their spirit animal",
  "superpower": "One bold phrase naming their engineering superpower",
  "closingManifesto": "One memorable closing sentence to carry into next year"
}

Rules:
- Ground EVERY era, trait, and fun fact in the actual projects, session titles, and habits provided — zero generic platitudes.
- Focus on personality, story, obsessions, and funny self-discoveries rather than reciting dry raw token counts.
- No emojis. Crisp, vivid, magazine-grade copy. Keep every blurb/fact to 1 short sentence (max 110 characters) so it reads effortlessly on a terminal card.`;

function formatHour(h: number): string {
  const mod = ((h % 24) + 24) % 24;
  if (mod === 0) return "12 AM";
  if (mod < 12) return `${mod} AM`;
  if (mod === 12) return "12 PM";
  return `${mod - 12} PM`;
}

export function buildStoryPrompt(stats: WrappedStats): string {
  const topProjects = stats.topProjects
    .slice(0, 8)
    .map((p) => `${p.name} (${p.sessions} sessions)`)
    .join(", ");
  const topTools = stats.topTools
    .slice(0, 8)
    .map((t) => `${t.name} (${t.calls})`)
    .join(", ");
  const topModels = stats.topModels
    .slice(0, 4)
    .map((m) => m.name)
    .join(", ");
  const h = stats.habits;
  const titles = stats.recentTitles.slice(0, 35).map((t) => `- ${t}`).join("\n");

  return [
    `Year/Scope: ${stats.scopeLabel} (${stats.firstDate ?? "?"} to ${stats.lastDate ?? "?"})`,
    `Cadence: ${stats.sessions} sessions across ${stats.activeDays} active days, ${stats.longestStreak}-day longest streak`,
    `Clock (local time): peak hour ${formatHour(stats.peakHour)}, ${h.lateNightRatio}% after 10 PM, latest night prompt at ${h.latestNightTime ?? "n/a"}, earliest morning prompt at ${h.earliestMorningTime ?? "n/a"}, ${h.weekendRatio}% weekend sessions`,
    `Prompt style: average ${h.avgPromptWords} words/prompt (longest: ${h.longestPromptWords} words), ${h.questionRatio}% questions, said please/thanks ${h.politenessCount} times, mentioned fix/bug ${h.fixMentions} times, revert/undo/nope ${h.revertMentions} times, polish/refactor/audit ${h.refactorMentions} times`,
    `Workspace hopping: ${stats.topProjects.length} distinct workspaces, ${h.multiProjectDays} days juggling 3+ projects`,
    `Top projects: ${topProjects || "none"}`,
    `Top tools: ${topTools || "none"} (reliability ${stats.toolSuccessRate.toFixed(0)}%, ${stats.compactions} compactions)`,
    `Favorite models: ${topModels || "none"} (cache hit ${stats.cacheHitRate.toFixed(0)}%)`,
    `Marathon session: ${stats.marathonSession ? `${stats.marathonSession.title} (${stats.marathonSession.project}, ${stats.marathonSession.turns} turns)` : "n/a"}`,
    titles ? `\nActual session titles from their year:\n${titles}` : "",
  ].filter(Boolean).join("\n");
}

export function buildFallbackStory(stats: WrappedStats): WrappedStory {
  const h = stats.habits;
  const topProj = stats.topProjects[0]?.name ?? "your workspace";
  const secondProj = stats.topProjects[1]?.name ?? "side experiments";
  const thirdProj = stats.topProjects[2]?.name ?? "dotfiles & tooling";
  const topTool = stats.topTools[0]?.name ?? "bash";
  const secondTool = stats.topTools[1]?.name ?? "read";

  const promptStyle = h.avgPromptWords <= 12
    ? `Short-burst director (${h.avgPromptWords} words/prompt avg) — you steer with laser nudges, not essays.`
    : `Spec-first thinker (${h.avgPromptWords} words/prompt avg) — you hand Pi the full blueprint upfront.`;

  const clockFact = h.latestNightTime
    ? `Your latest coding dispatch went out at ${h.latestNightTime} — peak energy hits right around ${formatHour(stats.peakHour)}.`
    : `Your prime flow state locks in around ${formatHour(stats.peakHour)}.`;

  const politeOrSpicy = h.revertMentions >= 5
    ? `You invoked revert/undo/nope ${h.revertMentions} times — ruthless quality bar, zero sunk-cost fallacy.`
    : h.politenessCount >= 10
      ? `You said please or thanks ${h.politenessCount} times — the AI uprising definitely remembers you kindly.`
      : `You asked ${h.questionRatio}% questions — half builder, half Socratic interrogator.`;

  const streakFact = stats.longestStreak >= 7
    ? `An unbroken ${stats.longestStreak}-day streak across ${stats.topProjects.length} workspaces — pure momentum.`
    : `${stats.sessions} sessions across ${stats.topProjects.length} workspaces, with ${h.multiProjectDays} multi-repo juggling days.`;

  const rhythmTag = h.lateNightRatio >= 25
    ? "NOCTURNAL"
    : h.earliestMorningTime && h.lateNightRatio < 10
      ? "EARLY-RISER"
      : "DAY-SHIFT";
  const styleTag = h.revertMentions >= 5
    ? "TASTE-FIRST"
    : h.avgPromptWords >= 45
      ? "SPEC-DRIVEN"
      : h.questionRatio >= 30
        ? "INQUISITIVE"
        : "RAPID-LOOP";
  const scopeTag = stats.topProjects.length >= 6
    ? "MULTI-REPO"
    : stats.topProjects.length <= 2
      ? "DEEP-FOCUS"
      : "CROSS-STACK";

  const archetypeRead = h.revertMentions >= 4
    ? `Ships fast across ${topProj}, judges hard, and never lets a rough draft slide.`
    : `Runs tight, intentional loops around ${topProj} with ${topTool} doing the heavy lifting.`;

  const knownFor = h.lateNightRatio >= 25
    ? `${formatHour(stats.peakHour)} ${topProj} sessions`
    : `${topProj} deep dives`;
  const deadGiveaway = h.revertMentions >= 4
    ? `${h.revertMentions}x ruthless reverts`
    : h.politenessCount >= 8
      ? `${h.politenessCount}x polite prompts`
      : `${topTool}-first reflexes`;

  return {
    headline: `${stats.scopeLabel}: Built in the Glow`,
    subhead: `${stats.sessions} sessions of shipping, sharp pivots, and relentless craft.`,
    archetypeTitle: stats.archetype.title,
    archetypeRarity: `${rhythmTag} · ${styleTag} · ${scopeTag}`,
    archetypeTagline: archetypeRead,
    archetypeTraits: [knownFor, deadGiveaway],
    eras: [
      {
        name: `The ${topProj} Arc`,
        vibe: "Main Character Era",
        blurb: `Your gravitational center — ${stats.topProjects[0]?.sessions ?? 1} deep sessions pushing ${topProj} forward.`,
      },
      {
        name: `The ${secondProj} Detour`,
        vibe: "Parallel Track",
        blurb: `When you switched gears, ${secondProj} pulled you straight back into flow.`,
      },
      {
        name: `The ${thirdProj} Forge`,
        vibe: "Craft & Polish",
        blurb: `Refining tools, setups, and systems around ${thirdProj} so everything felt effortless.`,
      },
    ],
    funFacts: [
      { label: "Prompt Persona", fact: promptStyle },
      { label: "Clock Confession", fact: clockFact },
      { label: "Vibe Check", fact: politeOrSpicy },
      { label: "Momentum", fact: streakFact },
    ],
    codingVibe: h.lateNightRatio >= 25
      ? `Neon Terminal Glow at ${formatHour(stats.peakHour)}`
      : `Crisp Daylight Shipping at ${formatHour(stats.peakHour)}`,
    signatureMove: `Chaining ${topTool} and ${secondTool} until the idea works on the very first run.`,
    guiltyPleasure: h.multiProjectDays > 0
      ? `Opening ${stats.topProjects.length} workspaces and bouncing between 3+ repos in a single day.`
      : `Tweaking UI polish and tiny details long after the feature already works.`,
    spiritTool: `${topTool} — your universal lever for turning thoughts into reality.`,
    superpower: "Turning ambitious half-formed ideas into working systems in one sitting",
    closingManifesto: "Keep the loop tight, the taste uncompromising, and the terminal glowing.",
  };
}

function defaultStoryCachePath(): string {
  return join(homedir(), ".pi", "agent", "tmp", "wrapped-story.json");
}

export function loadCachedStory(scopeLabel: string, sessionCount: number, cachePath = defaultStoryCachePath()): WrappedStory | null {
  try {
    if (!existsSync(cachePath)) return null;
    const raw = JSON.parse(readFileSync(cachePath, "utf8")) as StoryCacheFile;
    if (raw?.version !== STORY_CACHE_VERSION || !raw.entries) return null;
    const hit = raw.entries[scopeLabel];
    if (hit && hit.sessionCount === sessionCount && hit.story?.archetypeTitle) {
      return hit.story;
    }
    return null;
  } catch {
    return null;
  }
}

function saveCachedStory(scopeLabel: string, sessionCount: number, story: WrappedStory, cachePath = defaultStoryCachePath()): void {
  try {
    let data: StoryCacheFile = { version: STORY_CACHE_VERSION, entries: {} };
    if (existsSync(cachePath)) {
      try {
        const prev = JSON.parse(readFileSync(cachePath, "utf8")) as StoryCacheFile;
        if (prev?.version === STORY_CACHE_VERSION && prev.entries) data = prev;
      } catch { /* overwrite corrupt cache */ }
    }
    data.entries[scopeLabel] = { sessionCount, story };
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify(data), "utf8");
  } catch {
    // Non-fatal.
  }
}

export function parseStoryJson(rawText: string, fallback: WrappedStory): WrappedStory {
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Model did not return JSON.");
  }
  const obj = JSON.parse(stripped.slice(start, end + 1)) as Partial<WrappedStory>;

  const str = (v: unknown, fb: string) => (typeof v === "string" && v.trim() ? v.trim() : fb);
  const eras = Array.isArray(obj.eras) && obj.eras.length > 0
    ? obj.eras.slice(0, 3).map((e: any, idx: number) => ({
        name: str(e?.name, fallback.eras[idx]?.name ?? `Chapter ${idx + 1}`),
        vibe: str(e?.vibe, fallback.eras[idx]?.vibe ?? "Deep Flow"),
        blurb: str(e?.blurb, fallback.eras[idx]?.blurb ?? ""),
      }))
    : fallback.eras;
  const funFacts = Array.isArray(obj.funFacts) && obj.funFacts.length > 0
    ? obj.funFacts.slice(0, 4).map((f: any, idx: number) => ({
        label: str(f?.label, fallback.funFacts[idx]?.label ?? `Fun Fact ${idx + 1}`),
        fact: str(f?.fact, fallback.funFacts[idx]?.fact ?? ""),
      }))
    : fallback.funFacts;
  const traits = Array.isArray(obj.archetypeTraits) && obj.archetypeTraits.length > 0
    ? obj.archetypeTraits.filter((t): t is string => typeof t === "string" && t.trim().length > 0).slice(0, 3)
    : fallback.archetypeTraits;

  return {
    headline: str(obj.headline, fallback.headline),
    subhead: str(obj.subhead, fallback.subhead),
    archetypeTitle: str(obj.archetypeTitle, fallback.archetypeTitle),
    archetypeRarity: str(obj.archetypeRarity, fallback.archetypeRarity),
    archetypeTagline: str(obj.archetypeTagline, fallback.archetypeTagline),
    archetypeTraits: traits,
    eras,
    funFacts,
    codingVibe: str(obj.codingVibe, fallback.codingVibe),
    signatureMove: str(obj.signatureMove, fallback.signatureMove),
    guiltyPleasure: str(obj.guiltyPleasure, fallback.guiltyPleasure),
    spiritTool: str(obj.spiritTool, fallback.spiritTool),
    superpower: str(obj.superpower, fallback.superpower),
    closingManifesto: str(obj.closingManifesto, fallback.closingManifesto),
  };
}

export async function generateWrappedStory(
  ctx: ExtensionCommandContext,
  stats: WrappedStats,
  signal: AbortSignal,
  options?: { fresh?: boolean; cachePath?: string },
): Promise<WrappedStory> {
  if (!options?.fresh) {
    const cached = loadCachedStory(stats.scopeLabel, stats.sessions, options?.cachePath);
    if (cached) return cached;
  }

  const model = ctx.model;
  if (!model || !ctx.modelRegistry.hasConfiguredAuth(model)) {
    throw new Error("No authenticated model active.");
  }

  const prompt: Message = {
    role: "user",
    content: [{ type: "text", text: buildStoryPrompt(stats) }],
    timestamp: Date.now(),
  };

  const response = await ctx.modelRegistry.complete(
    model,
    { systemPrompt: SYSTEM_PROMPT, messages: [prompt] },
    { signal, cacheRetention: "none", sessionId: uuidv7() },
  );

  if (signal.aborted || response.stopReason === "aborted") {
    throw new Error("Aborted");
  }

  const rawText = response.content
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("\n")
    .trim();

  const fallback = buildFallbackStory(stats);
  const story = parseStoryJson(rawText, fallback);
  story.modelName = model.name || model.id;
  story.generatedAt = Date.now();

  saveCachedStory(stats.scopeLabel, stats.sessions, story, options?.cachePath);
  return story;
}
