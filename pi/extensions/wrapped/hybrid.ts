import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { uuidv7 } from "@earendil-works/pi-ai";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { clean } from "./analyzer.js";
import { buildLlmDigest } from "./digest.js";
import type { ArtMotif, ArtPalette, Card, Hero, WrappedStats, WrappedStory } from "./types.js";

const CACHE_SCHEMA = "card-v5";

const VALID_MOTIFS: readonly ArtMotif[] = ["cathedral", "astrolabe", "topography", "lattice", "vortex", "horizon"];
const VALID_PALETTES: readonly ArtPalette[] = ["cyberpunk", "solar-noir", "jade-circuit", "ultraviolet", "glacial-forge"];

const SYSTEM_PROMPT = `You are designing a collectible, publicly shareable 2-sided trading card summarizing a software engineer's year working with Pi (a coding agent).
You are given lightweight session metadata and scrubbed excerpts of their user prompts from the year.
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact shape:
{
  "archetype": "Grounded 2-3 word software engineering archetype title (max 22 chars, inspired by 16Personalities adapted strictly to engineering — e.g. Systems Architect, Systems Logician, Rapid Prototyper, Iterative Tinkerer, Performance Engineer, Interface Craftsman, Infrastructure Builder, Edge-Case Auditor, Pragmatic Shipper, First-Principles Dev, Debugging Strategist)",
  "description": "A crisp, publicly shareable 2-sentence portrait strictly in second person ('you' / 'your', never 'they' / 'their') describing WHO this engineer is: how they think, how they work, their core engineering strengths, and what makes their approach distinctive (115 to 175 chars total, complete sentences). NEVER mention specific projects, products, repos, posts, extensions, tools, or topics they worked on.",
  "motif": "one of: cathedral | astrolabe | topography | lattice | vortex | horizon",
  "palette": "one of: cyberpunk | solar-noir | jade-circuit | ultraviolet | glacial-forge",
  "art": { "spread": 0-100, "alignment": 0-100, "contrast": 0-100, "echo": 0-100 },
  "attributes": [
    { "name": "Curiosity", "value": 1-99, "reason": "One crisp grounded sentence (<=88 chars)" },
    { "name": "Precision", "value": 1-99, "reason": "One crisp grounded sentence (<=88 chars)" },
    { "name": "Articulation", "value": 1-99, "reason": "One crisp grounded sentence (<=88 chars)" },
    { "name": "Iteration", "value": 1-99, "reason": "One crisp grounded sentence (<=88 chars)" }
  ],
  "swot": {
    "strength": "Specific, share-safe engineering collaboration strength observed in how they work (<=180 chars)",
    "weakness": "Specific, constructive collaboration blind spot observed in how they work (<=180 chars)",
    "opportunity": "Concrete, high-leverage engineering habit they could adopt next year (<=180 chars)",
    "threat": "Specific risk in how they collaborate with coding agents to watch out for (<=180 chars)"
  }
}

Strict rules:
- Stay 100% grounded in software engineering. NEVER use fantasy, mystical, or gaming titles like Alchemist, Wizard, Mage, Sorcerer, Oracle, Weaver, Ninja, Samurai, Paladin, Hero, or Sage.
- Keep ALL card text strictly share-safe and project-agnostic: describe the engineer's mindset, habits, strengths, and working style — NEVER mention specific projects, repos, products, companies, blog posts, extensions, file names, or subject domains that could reveal what they are working on.
- Choose "motif" to match the archetype's visual character:
  - "cathedral": towering geometric monoliths & stepped structures (architects, systems/infra builders)
  - "astrolabe": precision orbital rings & geometric core (logicians, analysts, debuggers)
  - "topography": dramatic mountain ridges, sky & luminous contour lines (explorers, tinkerers, researchers)
  - "lattice": faceted geometric crystal planes & sharp seams (craftsmen, refactorers, performance engineers)
  - "vortex": sculptural swirling aurora ribbons & energy eye (rapid prototypers, experimenters)
  - "horizon": ringed cyber-sun over reflective perspective grid waters (strategists, shippers, product engineers)
- Choose "palette" to complement the archetype ("cyberpunk" is our flagship electric cyan/magenta/lime palette; "solar-noir", "jade-circuit", "ultraviolet", and "glacial-forge" provide distinct collector moods).
- Ground every trait in patterns across the prompts and telemetry without quoting or naming private work.
- Use plain ASCII punctuation only (no emojis, no curly quotes).`;

function formatCompactTokens(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

function topHours(hist: number[]): string[] {
  return hist
    .map((count, hour) => ({ hour, count }))
    .filter(h => h.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map(h => `${String(h.hour).padStart(2, "0")}:00 (${h.count})`);
}

export function buildCardPrompt(stats: WrappedStats, hero: Hero): string {
  const digest = buildLlmDigest(stats, { maxPromptChars: 28_000, maxPrompts: 240 });
  const meta = digest.metadata;
  const payload = {
    year: stats.scopeLabel,
    counts: {
      ...digest.counts,
      level: hero.level,
      tier: hero.tier,
    },
    telemetry: {
      assistantTurns: meta.assistantTurns,
      toolCalls: meta.toolCalls,
      toolErrors: meta.toolErrors,
      toolSuccessRate: meta.toolSuccessRate,
      compactions: meta.compactions,
      generationHours: +(meta.generationMs / 3_600_000).toFixed(1),
      totalTokens: formatCompactTokens(meta.tokens.total),
      topModels: meta.topModels.slice(0, 4).map(m => ({ name: m.name, turns: m.turns })),
      distinctProjects: meta.topProjects.length,
      peakLocalHours: topHours(meta.hourHistogram),
      longestStreakRange: meta.longestStreakRange,
    },
    sampling: digest.sampling,
    userPrompts: digest.prompts.map(p => ({
      d: p.date,
      h: p.hour,
      calls: p.calls,
      f: p.followUp ? 1 : 0,
      text: p.text,
    })),
  };
  return JSON.stringify(payload);
}

function normalizeAscii(text: string): string {
  return clean(
    text
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/[—–]/g, "-")
      .replace(/…/g, "..."),
  );
}

function clampSentences(text: unknown, maxLen: number, fallback: string): string {
  if (typeof text !== "string") return fallback;
  const s = normalizeAscii(text);
  if (!s) return fallback;
  if (s.length <= maxLen) return s;
  // Prefer ending cleanly at the last complete sentence boundary within maxLen.
  const slice = s.slice(0, maxLen);
  const lastStop = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "));
  if (lastStop >= Math.floor(maxLen * 0.5)) {
    return slice.slice(0, lastStop + 1).trim();
  }
  if (/[.!?]$/.test(slice)) return slice;
  return slice.slice(0, Math.max(1, maxLen - 1)).replace(/\s+\S*$/, "").replace(/[,;:-]+$/, "").trim() + ".";
}

function clampText(text: unknown, maxLen: number, fallback: string): string {
  if (typeof text !== "string") return fallback;
  const s = normalizeAscii(text);
  if (!s) return fallback;
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(1, maxLen - 3)).replace(/\s+\S*$/, "").trim() + "...";
}

function clampScore(value: unknown, key: string, min = 0, max = 100): number {
  const n = typeof value === "number" ? Math.round(value) : Number.NaN;
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error("Invalid score: " + key);
  }
  return n;
}

function extractJsonPayload(raw: string): any {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model response did not contain JSON");
  }
  return JSON.parse(trimmed.slice(start, end + 1));
}

export interface ValidatedCardData {
  archetype: string;
  description: string;
  motif: ArtMotif;
  palette: ArtPalette;
  art: { spread: number; alignment: number; contrast: number; echo: number };
  attributes: { name: string; value: number; reason: string }[];
  swot: { strength: string; weakness: string; opportunity: string; threat: string };
}

export function parseCardJson(raw: string, local: WrappedStory): ValidatedCardData {
  const data = extractJsonPayload(raw);
  const localHero = local.hero;
  const artSrc = data?.art ?? data;
  const art = {
    spread: clampScore(artSrc?.spread, "spread", 0, 100),
    alignment: clampScore(artSrc?.alignment, "alignment", 0, 100),
    contrast: clampScore(artSrc?.contrast, "contrast", 0, 100),
    echo: clampScore(artSrc?.echo, "echo", 0, 100),
  };

  const rawArchetype = data?.archetype ?? data?.personality ?? data?.name;
  const archetype = clampText(rawArchetype, 24, localHero?.personality ?? "Systems Builder");

  const rawDesc = data?.description ?? data?.tagline;
  const description = clampSentences(
    rawDesc,
    240,
    localHero?.description ?? "You build relentlessly with Pi, turning sharp questions into shipped code.",
  );

  const motifRaw = typeof data?.motif === "string" ? data.motif.trim().toLowerCase() : "";
  const motif: ArtMotif = (VALID_MOTIFS as readonly string[]).includes(motifRaw)
    ? (motifRaw as ArtMotif)
    : (localHero?.motif ?? "cathedral");

  const paletteRaw = typeof data?.palette === "string" ? data.palette.trim().toLowerCase() : "";
  const palette: ArtPalette = (VALID_PALETTES as readonly string[]).includes(paletteRaw)
    ? (paletteRaw as ArtPalette)
    : (localHero?.palette ?? "cyberpunk");

  const defaultAttrNames = ["Curiosity", "Precision", "Articulation", "Iteration"];
  const rawAttrs = Array.isArray(data?.attributes) ? data.attributes : [];
  const attributes = defaultAttrNames.map((fallbackName, idx) => {
    const match = rawAttrs.find(
      (a: any) => typeof a?.name === "string" && a.name.toLowerCase() === fallbackName.toLowerCase(),
    ) ?? rawAttrs[idx];
    const localAttr = localHero?.attributes[idx];
    const value = match && typeof match.value === "number" && Number.isFinite(match.value) && match.value >= 0 && match.value <= 100
      ? Math.max(1, Math.min(99, Math.round(match.value)))
      : Math.max(1, Math.min(99, localAttr?.value ?? 50));
    const reason = clampText(match?.reason, 96, localAttr?.meaning ?? "Observed across your 2026 sessions.");
    return {
      name: fallbackName,
      value,
      reason,
    };
  });

  const localSwot = local.cards[1]?.rows ?? [];
  const swotSrc = data?.swot ?? {};
  const swot = {
    strength: clampText(swotSrc.strength, 185, localSwot[0]?.text ?? "Consistent collaboration across sessions."),
    weakness: clampText(swotSrc.weakness, 185, localSwot[1]?.text ?? "No recurring blind spot identified yet."),
    opportunity: clampText(swotSrc.opportunity, 185, localSwot[2]?.text ?? "State one concrete acceptance check up front."),
    threat: clampText(swotSrc.threat, 185, localSwot[3]?.text ?? "Long edit chains can drift from the original goal."),
  };

  return { archetype, description, motif, palette, art, attributes, swot };
}

export function applyCard(local: WrappedStory, raw: string, modelName?: string): WrappedStory {
  if (!local.hero) return local;
  const parsed = parseCardJson(raw, local);
  const attributes = parsed.attributes.map((a, i) => ({
    name: a.name,
    value: a.value,
    hits: local.hero!.attributes[i]?.hits ?? 0,
    meaning: a.reason,
  }));

  const medium = modelName ? clampText(modelName, 24, "AI edition") : "AI edition";
  const firstSentence = parsed.description.split(/(?<=[.!?])\s+/)[0] || parsed.description;
  const baseHero: Hero = {
    ...local.hero,
    name: parsed.archetype,
    personality: parsed.archetype,
    description: parsed.description,
    tagline: clampText(firstSentence, 64, parsed.description),
    motif: parsed.motif,
    palette: parsed.palette,
    art: parsed.art,
    medium,
    attributes,
    aiGenerated: true,
  };
  const edition = createHash("sha256")
    .update(JSON.stringify({
      archetype: baseHero.personality,
      motif: baseHero.motif,
      palette: baseHero.palette,
      art: baseHero.art,
      attributes: baseHero.attributes.map(a => a.value),
      seed: local.hero.seed,
    }))
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
  const hero: Hero = { ...baseHero, edition, seed: parseInt(edition, 16) };

  const frontCard: Card = {
    eyebrow: hero.medium,
    title: hero.personality,
    intro: hero.description,
    rows: [],
  };
  const swotCard: Card = {
    eyebrow: "AI interaction profile",
    title: "SWOT / " + hero.personality,
    intro: `Synthesized from ${hero.sample} sessions using ${modelName || "your active model"}.`,
    rows: [
      { label: "Strength", text: parsed.swot.strength },
      { label: "Weakness", text: parsed.swot.weakness },
      { label: "Opportunity", text: parsed.swot.opportunity },
      { label: "Threat", text: parsed.swot.threat },
    ],
  };

  return { hero, cards: [frontCard, swotCard], modelName };
}

function digestFingerprint(stats: WrappedStats): string {
  const lastTs = stats.prompts.at(-1)?.ts ?? 0;
  return createHash("sha256")
    .update(JSON.stringify([
      stats.scopeLabel,
      stats.sessions,
      stats.activeDays,
      stats.longestStreak,
      stats.prompts.length,
      lastTs,
      stats.metadata?.tokens.total ?? 0,
      stats.metadata?.toolCalls ?? 0,
    ]))
    .digest("hex")
    .slice(0, 16);
}

function cacheFile(stats: WrappedStats, provider: string, id: string) {
  const dir = join(process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"), "tmp", "wrapped-designs");
  const key = createHash("sha256")
    .update(JSON.stringify([
      CACHE_SCHEMA,
      provider,
      id,
      process.env.PI_CODING_AGENT_SESSION_DIR ?? "",
      digestFingerprint(stats),
    ]))
    .digest("hex");
  return { dir, path: join(dir, key + ".json") };
}

export function loadCachedCard(
  stats: WrappedStats,
  local: WrappedStory,
  provider: string,
  id: string,
  modelName?: string,
): WrappedStory | null {
  if (!local.hero || stats.sessions === 0) return null;
  try {
    const raw = readFileSync(cacheFile(stats, provider, id).path, "utf8");
    return applyCard(local, raw, modelName || id);
  } catch {
    return null;
  }
}

export function keepCard(stats: WrappedStats, data: ValidatedCardData, provider: string, id: string) {
  const { dir, path } = cacheFile(stats, provider, id);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, JSON.stringify(data), { mode: 0o600 });
  } catch {
    // A read-only profile can still display and export the card.
  }
}

export async function rollCard(
  ctx: ExtensionCommandContext,
  stats: WrappedStats,
  local: WrappedStory,
  signal: AbortSignal,
  fresh = false,
): Promise<WrappedStory> {
  const { model, modelRegistry } = ctx;
  if (!local.hero || !model) throw new Error("No active model");
  const modelName = model.name || model.id;

  if (!fresh) {
    const cached = loadCachedCard(stats, local, model.provider, model.id, modelName);
    if (cached) return cached;
  }

  if (!modelRegistry.hasConfiguredAuth(model)) throw new Error("No model auth configured");
  const response = await modelRegistry.complete(
    model,
    {
      systemPrompt: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildCardPrompt(stats, local.hero), timestamp: Date.now() }],
    },
    { signal, cacheRetention: "none", sessionId: uuidv7(), maxTokens: 4096 },
  );

  if (signal.aborted || response.stopReason === "aborted") throw new Error("Cancelled");
  if (response.stopReason === "error") throw new Error("Model request failed");

  const text = response.content.map(b => (b.type === "text" ? b.text : "")).join("");
  const validated = parseCardJson(text, local);
  keepCard(stats, validated, model.provider, model.id);
  return applyCard(local, JSON.stringify(validated), modelName);
}
