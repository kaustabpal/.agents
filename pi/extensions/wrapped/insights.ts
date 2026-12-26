import type { Prompt } from "./types.js";

const stop = new Set(`
about above actually add after again ago all already also always amazing and another any apply
are around asked awesome back based because before being better both build but button call can
change changes check click code come continue cool could create current currently did different
does doing don't done donot each else enough even every everything exactly example excited
explain file files first fix for from get give given going good great has have hello help here
how instead into its just keep know last let let's like liked line little look looks love loved
make maybe more most much must need needs new next nice not now once one only original other
our out page per perfect please post prefer prompt put rather really remove right run same
section see seems session set should show simplify simply single some something start still
such sure take tell text than that the their them then there these they thing things think this
those through too try trying two understand update use used using very want was way well what
when where which whole why will with without work working would write wrong yes you your
`.split(/\s+/));

export const positive = /\b(?:i (?:really |absolutely )?(?:love|like|loved|liked|enjoy)|i['’]?m (?:so |really )?excited|this is (?:amazing|beautiful|perfect|awesome)|wow)\b/i;
export const curious = /^(?:…\s*)?(?:(?:please |can you |could you )?(?:explain|teach me|walk me through)|(?:why|how|what|where|when|who|which|is|are|do|does|can|could|would|will|should|did)\b.*\?)/i;
export const opinion = /\b(?:i (?:want|prefer|like|love|hate|don['’]?t like)|keep|instead|rather than|remove|avoid|too (?:much|big|small)|simplify|don['’]?t change)\b/i;

function praise(p: Prompt): string {
  const match = p.text.match(positive);
  if (!match || /(?:not|never|if|would|do) $/i.test(p.text.slice(0, match.index))) return "";
  return p.text.slice(match.index! + match[0].length).split(/[.!?;>,]|\bbut\b/i)[0]
    .trim().toLowerCase().split(/\s+/).slice(0, 7).join(" ");
}

function terms(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}’']+|[.!?,;:]/gu) ?? [];
  const found = new Set<string>();
  let prev = "";
  for (const word of words) {
    if (word.length < 3 || word.length > 22 || stop.has(word) || /['’]/.test(word)) {
      prev = "";
      continue;
    }
    if (prev) found.add(prev + " " + word);
    if (word.length >= 4 || /^(?:api|css|git|sql|ios|svg|gpu|llm|cli|web)$/.test(word)) found.add(word);
    prev = word;
  }
  return [...found];
}

export function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(item);
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length);
}

export function day(p: Prompt) {
  return new Date(p.ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function count(n: number, noun: string) {
  return `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;
}

// Count a phrase at most once per prompt. Spread across days, explicit reactions
// and distinct conversations matter more than repeating a word in a long paste.
export function subjects(prompts: Prompt[]) {
  const index = new Map<string, Prompt[]>();
  for (const p of prompts) {
    if (!p.text || p.words > 120) continue;
    for (const term of terms(p.text)) {
      if (!index.has(term)) index.set(term, []);
      index.get(term)!.push(p);
    }
  }
  const ranked = [];
  for (const [name, hits] of index) {
    if (hits.length < 2) continue;
    const days = new Set(hits.map(p => p.date)).size;
    const sessions = new Set(hits.map(p => p.session)).size;
    const reactions = hits.filter(p => terms(praise(p)).includes(name));
    const titled = new Set(hits.filter(p => p.title.toLowerCase().replace(/-/g, " ").includes(name)).map(p => p.session)).size;
    const score = (Math.sqrt(hits.length) + Math.sqrt(sessions) + days + 3 * Math.sqrt(titled) + 5 * Math.sqrt(reactions.length))
      * (name.includes(" ") ? 1.45 : 1);
    ranked.push({ name, hits, days, sessions, reactions, score });
  }
  return ranked.sort((a, b) => b.score - a.score);
}

export function different(name: string, others: string[]) {
  return !others.some(other => name.split(" ").some(w => other.split(" ").some(v =>
    w === v || (w.length >= 5 && w.slice(0, 5) === v.slice(0, 5)))));
}

export function example(hits: Prompt[]) {
  // Prefer a self-contained sentence over a fragment or a pasted brief.
  const quality = (p: Prompt) => Math.abs(13 - p.words) + (p.text.includes("…") ? 40 : 0);
  return hits.reduce((a, b) => quality(a) <= quality(b) ? a : b);
}

export function quote(p: Prompt, length = 104) {
  const text = p.text.length > length ? p.text.slice(0, length - 1).replace(/\s+\S*$/, "") + "…" : p.text;
  return `“${text}”`;
}
