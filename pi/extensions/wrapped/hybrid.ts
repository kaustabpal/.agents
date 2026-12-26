import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { uuidv7 } from "@earendil-works/pi-ai";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { Hero, WrappedStats, WrappedStory } from "./types.js";

export function buildDesignPrompt(stats: WrappedStats, h: Hero) {
  return JSON.stringify({
    sessions:stats.sessions, prompts:stats.prompts.length, days:stats.activeDays,
    level:h.level, style:h.personality, readableSessions:h.sample,
    sessionPercentages:Object.fromEntries(h.attributes.map(a=>[a.name,a.value])),
  });
}

const director = `Interpret this developer's measured session percentages as an abstract art print.
Return only JSON with a short original artwork title in "name" (English letters and spaces, max 18 characters)
and four integer visual scores from 0 to 100: "spread", "alignment", "contrast", "echo".
Let Curiosity guide spread (how widely the paths explore), Precision guide alignment (how tightly lines track),
Articulation guide contrast (how clearly colors separate), and Iteration guide echo (how many paths repeat).
Translate the relative strengths into a distinct visual composition. These are artistic weights, not ability scores.
No people, titles of jobs, known works, explanations or markdown.`;

export function applyDesign(local: WrappedStory, raw: string): WrappedStory {
  if (!local.hero) return local;
  const data = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  const score = (key: string): number => {
    const n = data?.[key];
    if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error("Invalid art score: " + key);
    return n;
  };
  const art = { spread: score("spread"), alignment: score("alignment"), contrast: score("contrast"), echo: score("echo") };
  const name = typeof data.name === "string" && /^[a-z][a-z '-]{0,17}$/i.test(data.name.trim())
    ? data.name.trim() : local.hero.name;
  const hero: Hero = { ...local.hero, name, art, medium: "AI-guided print" };
  hero.edition = createHash("sha256").update(JSON.stringify(hero)).digest("hex").slice(0,8).toUpperCase();
  const cards = local.cards.slice();
  cards[0] = { ...cards[0], title: hero.name, eyebrow: hero.medium };
  return { ...local, hero, cards };
}

function cacheFile(stats: WrappedStats, hero: Hero, provider: string, id: string) {
  const dir = join(process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"), "tmp", "wrapped-designs");
  const key = createHash("sha256").update(JSON.stringify(["abstract-v1", provider, id, process.env.PI_CODING_AGENT_SESSION_DIR, stats.scopeLabel, hero.attributes.map(a=>a.value), hero.personality])).digest("hex");
  return { dir, path: join(dir, key + ".json") };
}

// Store only validated art scores and the title. No session data or model transcript.
export function keepDesign(stats: WrappedStats, story: WrappedStory, provider: string, id: string) {
  const h = story.hero;
  if (!h) return;
  const { dir, path } = cacheFile(stats, h, provider, id);
  const data = { ...h.art, name:h.name };
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, JSON.stringify(data), { mode: 0o600 });
  } catch { /* A read-only profile can still display and export the card. */ }
}

export async function rollHero(ctx: ExtensionCommandContext, stats: WrappedStats, local: WrappedStory, signal: AbortSignal, fresh = false) {
  const { model, modelRegistry } = ctx;
  if (!local.hero || !model) throw new Error("No active model");
  if (!fresh) {
    try {
      const raw = readFileSync(cacheFile(stats, local.hero, model.provider, model.id).path, "utf8");
      return { ...applyDesign(local, raw), modelName: model.name || model.id };
    } catch { /* Missing or invalid saved design. */ }
  }
  if (!modelRegistry.hasConfiguredAuth(model)) throw new Error("No active model");
  const response = await modelRegistry.complete(model, {
    systemPrompt: director,
    messages: [{ role: "user", content: buildDesignPrompt(stats, local.hero), timestamp: Date.now() }],
  }, { signal, cacheRetention: "none", sessionId: uuidv7(), maxTokens: 2048 });
  if (signal.aborted || response.stopReason === "aborted") throw new Error("Cancelled");
  if (response.stopReason === "error") throw new Error("Model request failed");
  const result = applyDesign(local, response.content.map(b => b.type === "text" ? b.text : "").join(""));
  keepDesign(stats, result, model.provider, model.id);
  return { ...result, modelName: model.name || model.id };
}
