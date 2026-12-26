import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_MOTIFS, ALL_PALETTES } from "./avatar.js";
import { clean, resolveAgentDir } from "./analyzer.js";
import { buildLlmDigest } from "./digest.js";
import type {
  ArtMotif,
  ArtPalette,
  Card,
  Hero,
  HostCommandContext,
  HostModel,
  HostModelResponse,
  WrappedStats,
  WrappedStory,
} from "./types.js";

const CACHE_SCHEMA = "card-v5";

const SYSTEM_PROMPT = `You are designing a collectible, publicly shareable 2-sided trading card summarizing a software engineer's year working with Pi (a coding agent).
You are given lightweight session metadata, scrubbed excerpts of their user prompts from the year, and a curated shortlist of visual motifs and palettes seeded uniquely for this user.
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact shape:
{
  "archetype": "Grounded 2-3 word software engineering archetype title (max 26 chars, 2 words preferred, inspired by 16Personalities adapted strictly to engineering — e.g. Systems Architect, Systems Logician, Rapid Prototyper, Iterative Tinkerer, Performance Engineer, Interface Craftsman, Infrastructure Builder, Edge-Case Auditor, Pragmatic Shipper, First-Principles Engineer, Debugging Strategist)",
  "description": "A crisp, publicly shareable 2-sentence portrait strictly in second person ('you' / 'your', never 'they' / 'their') describing WHO this engineer is: how they think, how they work, their core engineering strengths, and what makes their approach distinctive (115 to 175 chars total, complete sentences). NEVER mention specific projects, products, repos, posts, extensions, tools, or topics they worked on.",
  "motif": "choose one from candidateMotifs in the user payload",
  "palette": "choose one from candidatePalettes in the user payload",
  "art": { "spread": 0-100, "alignment": 0-100, "contrast": 0-100, "echo": 0-100 }
}

Strict rules:
- Stay 100% grounded in software engineering. NEVER use fantasy, mystical, or gaming titles like Alchemist, Wizard, Mage, Sorcerer, Oracle, Weaver, Ninja, Samurai, Paladin, Hero, or Sage.
- Keep ALL card text strictly share-safe and project-agnostic: describe the engineer's mindset, habits, strengths, and working style — NEVER mention specific projects, repos, products, companies, blog posts, extensions, file names, or subject domains that could reveal what they are working on.
- ALWAYS pick "motif" from the user payload's candidateMotifs and "palette" from candidatePalettes so different users get truly unique cards.
- Visual motif reference:
  - "cathedral": stepped monolithic spires & eclipse halo
  - "astrolabe": tilted celestial orbital rings & geometric core
  - "topography": ridged mountain ranges & glowing elevation isolines
  - "lattice": faceted stained-glass Voronoi geometry
  - "vortex": silky domain-warped aurora ribbons
  - "horizon": ringed cyber-sun over reflective perspective grid waters
  - "circuit": silicon processor die & radiating octilinear PCB bus traces
  - "wavefield": sculptural 3D harmonic interference wave ridges
  - "portal": infinite recursive perspective polygon tunnel
  - "constellation": luminous network graph topology over deep-space nebula
  - "monolith": colossal tilted obsidian slab with volumetric god-rays & glyphs
  - "prism": glass wedge splitting starlight into spectral refraction beams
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

export interface RemixOptions {
  avoidMotif?: ArtMotif;
  avoidPalette?: ArtPalette;
  remixNonce?: number;
}

function pickSeededSubset<T>(items: readonly T[], count: number, seed: number, exclude?: T): T[] {
  const pool = exclude ? items.filter(x => x !== exclude) : items.slice();
  // Deterministic Fisher-Yates shuffle seeded by user fingerprint + remix nonce
  let s = (seed || 0x9e3779b9) >>> 0;
  const next = () => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export function buildCardPrompt(stats: WrappedStats, hero: Hero, remix: RemixOptions = {}): string {
  const digest = buildLlmDigest(stats, { maxPromptChars: 28_000, maxPrompts: 240 });
  const meta = digest.metadata;
  const nonce = remix.remixNonce ?? 0;
  const motifSeed = (hero.seed ^ Math.imul(nonce + 1, 0x85ebca6b)) >>> 0;
  const paletteSeed = (hero.seed ^ Math.imul(nonce + 7, 0xc2b2ae35)) >>> 0;
  const candidateMotifs = pickSeededSubset(ALL_MOTIFS, 3, motifSeed, remix.avoidMotif);
  const candidatePalettes = pickSeededSubset(ALL_PALETTES, 3, paletteSeed, remix.avoidPalette);

  const payload = {
    year: stats.scopeLabel,
    candidateMotifs,
    candidatePalettes,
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

function clampTitle(text: unknown, maxLen: number, fallback: string): string {
  if (typeof text !== "string") return fallback;
  const s = normalizeAscii(text).replace(/^["']+|["']+$/g, "").replace(/[.!?…]+$/g, "").trim();
  if (!s) return fallback;
  if (s.length <= maxLen) return s;
  // Never append "..." to an archetype title; cleanly drop trailing words if over budget.
  const trimmed = s.slice(0, maxLen).replace(/\s+\S*$/, "").replace(/[,;:/-]+$/, "").trim();
  return trimmed || s.slice(0, maxLen).trim();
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
  const archetype = clampTitle(rawArchetype, 32, localHero?.personality ?? "Systems Builder");

  const rawDesc = data?.description ?? data?.tagline;
  const description = clampSentences(
    rawDesc,
    240,
    localHero?.description ?? "You build relentlessly with Pi, turning sharp questions into shipped code.",
  );

  const motifRaw = typeof data?.motif === "string" ? data.motif.trim().toLowerCase() : "";
  const motif: ArtMotif = (ALL_MOTIFS as readonly string[]).includes(motifRaw)
    ? (motifRaw as ArtMotif)
    : (localHero?.motif ?? "cathedral");

  const paletteRaw = typeof data?.palette === "string" ? data.palette.trim().toLowerCase() : "";
  const palette: ArtPalette = (ALL_PALETTES as readonly string[]).includes(paletteRaw)
    ? (paletteRaw as ArtPalette)
    : (localHero?.palette ?? "cyberpunk");

  return { archetype, description, motif, palette, art };
}

export function applyCard(local: WrappedStory, raw: string, modelName?: string): WrappedStory {
  if (!local.hero) return local;
  const parsed = parseCardJson(raw, local);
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
    aiGenerated: true,
  };
  const edition = createHash("sha256")
    .update(JSON.stringify({
      archetype: baseHero.personality,
      motif: baseHero.motif,
      palette: baseHero.palette,
      art: baseHero.art,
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
  const backCard: Card = {
    eyebrow: "Card back",
    title: `PI FOIL // ${hero.edition}`,
    intro: "",
    rows: [],
  };

  return { hero, cards: [frontCard, backCard], modelName };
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
  const dir = join(resolveAgentDir(), "tmp", "foil-designs");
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

export function resolveActiveModel(ctx: HostCommandContext): HostModel | undefined {
  return ctx.model ?? ctx.models?.current?.();
}

async function completeWithActiveModel(
  ctx: HostCommandContext,
  model: HostModel,
  userContent: string,
  signal: AbortSignal,
): Promise<HostModelResponse> {
  const request = {
    systemPrompt: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent, timestamp: Date.now() }],
  };
  const baseOpts = { signal, cacheRetention: "none", sessionId: randomUUID(), maxTokens: 4096 };

  // Path 1: Pi (@earendil-works/pi-coding-agent) modelRegistry.complete
  const registry = ctx.modelRegistry;
  if (typeof registry?.complete === "function") {
    if (typeof registry.hasConfiguredAuth === "function" && !registry.hasConfiguredAuth(model)) {
      throw new Error("No model auth configured");
    }
    return registry.complete(model, request, baseOpts);
  }

  // Path 2: Oh My Pi / facade ctx.models.complete
  if (typeof ctx.models?.complete === "function") {
    return ctx.models.complete(model, request, baseOpts);
  }

  // Path 3: Oh My Pi (@oh-my-pi/pi-ai) or upstream Pi (@mariozechner/pi-ai) dynamic SDK fallback
  if (registry && (typeof registry.getApiKeyAndHeaders === "function" || typeof registry.getApiKey === "function")) {
    if (typeof registry.hasConfiguredAuth === "function" && !registry.hasConfiguredAuth(model)) {
      throw new Error("No model auth configured");
    }
    let apiKey: string | undefined;
    let headers: Record<string, string> | undefined;
    if (typeof registry.getApiKeyAndHeaders === "function") {
      const auth = await registry.getApiKeyAndHeaders(model);
      if (auth?.ok === false) throw new Error("No model auth configured");
      apiKey = auth?.apiKey;
      headers = auth?.headers;
    } else if (typeof registry.getApiKey === "function") {
      apiKey = await registry.getApiKey(model);
    }

    const aiPackages = ["@oh-my-pi/pi-ai", "@mariozechner/pi-ai", "@earendil-works/pi-ai"];
    for (const pkg of aiPackages) {
      try {
        const mod = (await import(pkg)) as { complete?: (...args: unknown[]) => Promise<HostModelResponse> };
        if (typeof mod.complete === "function") {
          return mod.complete(model, request, { ...baseOpts, apiKey, headers });
        }
      } catch {
        // Try next runtime package
      }
    }
  }

  throw new Error("Active runtime does not expose model completion");
}

export async function rollCard(
  ctx: HostCommandContext,
  stats: WrappedStats,
  local: WrappedStory,
  signal: AbortSignal,
  fresh = false,
  remix: RemixOptions = {},
): Promise<WrappedStory> {
  const model = resolveActiveModel(ctx);
  if (!local.hero || !model) throw new Error("No active model");
  const modelName = model.name || model.id;

  if (!fresh) {
    const cached = loadCachedCard(stats, local, model.provider, model.id, modelName);
    if (cached) return cached;
  }

  const response = await completeWithActiveModel(
    ctx,
    model,
    buildCardPrompt(stats, local.hero, remix),
    signal,
  );

  if (signal.aborted || response.stopReason === "aborted") throw new Error("Cancelled");
  if (response.stopReason === "error") throw new Error("Model request failed");

  const text = response.content.map(b => (b.type === "text" ? b.text : "")).join("");
  const validated = parseCardJson(text, local);
  // Guarantee remix actually changes the visual world if the model ignored the shortlist.
  if (fresh && remix.avoidMotif && validated.motif === remix.avoidMotif) {
    const fallbackMotifs = pickSeededSubset(ALL_MOTIFS, 1, (local.hero.seed ^ ((remix.remixNonce ?? 1) * 2654435761)) >>> 0, remix.avoidMotif);
    validated.motif = fallbackMotifs[0];
  }
  if (fresh && remix.avoidPalette && validated.palette === remix.avoidPalette) {
    const fallbackPalettes = pickSeededSubset(ALL_PALETTES, 1, (local.hero.seed ^ ((remix.remixNonce ?? 1) * 1597334677)) >>> 0, remix.avoidPalette);
    validated.palette = fallbackPalettes[0];
  }
  keepCard(stats, validated, model.provider, model.id);
  return applyCard(local, JSON.stringify(validated), modelName);
}
