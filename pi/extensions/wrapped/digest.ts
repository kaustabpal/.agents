import type { LlmDigest, LlmDigestPrompt, Prompt, SessionMetadataSummary, WrappedStats } from "./types.js";

const TERSE_ACK = /^(?:yes|no|y|n|ok|okay|k|sure|go ahead|do it|continue|keep going|proceed|ship it|go on|thanks|thank you|looks good|lgtm|great|nice|done|sounds good)[.?!]*$/i;

export interface LlmDigestOptions {
  /** Maximum total characters across included user prompt texts. Defaults to 36,000 (~9k tokens). */
  maxPromptChars?: number;
  /** Maximum number of prompt items to include. Defaults to 320. */
  maxPrompts?: number;
  /** Keep terse one-word/approval prompts like "yes", "ok", "continue". Defaults to false. */
  includeTerse?: boolean;
}

function emptyMetadata(stats: WrappedStats): SessionMetadataSummary {
  const hourHistogram = new Array<number>(24).fill(0);
  const weekdayHistogram = new Array<number>(7).fill(0);
  const projectMap = new Map<string, { sessions: Set<string>; prompts: number; toolCalls: number }>();
  let toolCalls = 0;

  for (const p of stats.prompts) {
    const d = new Date(p.ts);
    hourHistogram[d.getHours()]++;
    weekdayHistogram[d.getDay()]++;
    toolCalls += p.calls;
    let proj = projectMap.get(p.project);
    if (!proj) {
      proj = { sessions: new Set(), prompts: 0, toolCalls: 0 };
      projectMap.set(p.project, proj);
    }
    proj.sessions.add(p.session);
    proj.prompts++;
    proj.toolCalls += p.calls;
  }

  return {
    assistantTurns: 0,
    toolCalls,
    toolErrors: 0,
    toolSuccessRate: 100,
    compactions: 0,
    generationMs: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    topModels: [],
    topProjects: [...projectMap.entries()]
      .map(([name, v]) => ({
        name,
        sessions: v.sessions.size,
        prompts: v.prompts,
        toolCalls: v.toolCalls,
        tokens: 0,
      }))
      .sort((a, b) => b.prompts - a.prompts || b.sessions - a.sessions),
    hourHistogram,
    weekdayHistogram,
    longestStreakRange: null,
  };
}

function promptSignalScore(p: Prompt): number {
  let score = 0;
  // Session-opening prompts define the task/intent.
  if (!p.followUp) score += 25;
  // Prompts that drove substantial agent work carry high signal.
  score += Math.min(20, p.calls * 1.5);
  // Prefer clear, self-contained prompts over 1-2 word fragments.
  if (p.words >= 6 && p.words <= 80) score += 15;
  else if (p.words >= 4) score += 8;
  // Slight boost for reflective / questioning / opinionated cues.
  if (/\?/.test(p.text)) score += 6;
  if (!p.text.includes("…")) score += 4;
  return score;
}

function toDigestPrompt(p: Prompt): LlmDigestPrompt {
  return {
    date: p.date,
    hour: new Date(p.ts).getHours(),
    project: p.project,
    text: p.text,
    words: p.words,
    calls: p.calls,
    followUp: p.followUp,
  };
}

/**
 * Builds a deterministic, token-budgeted digest directly from cached WrappedStats
 * (zero JSONL disk reads) for downstream LLM calls.
 *
 * When a user's full year of scrubbed user prompts fits within budget, all are
 * included; otherwise prompts are deterministically stratified across time buckets,
 * sessions, and projects while prioritizing high-signal prompts.
 */
export function buildLlmDigest(stats: WrappedStats, options: LlmDigestOptions = {}): LlmDigest {
  const maxPromptChars = Math.max(500, options.maxPromptChars ?? 36_000);
  const maxPrompts = Math.max(1, options.maxPrompts ?? 320);
  const includeTerse = options.includeTerse ?? false;

  const metadata = stats.metadata ?? emptyMetadata(stats);
  const readable = stats.prompts.filter(p => p.text.length > 0);

  // Deduplicate identical normalized prompts and optionally filter terse approvals.
  const seenText = new Set<string>();
  const candidates: Prompt[] = [];
  for (const p of readable) {
    if (!includeTerse && TERSE_ACK.test(p.text)) continue;
    const norm = p.text.toLowerCase();
    if (seenText.has(norm)) continue;
    seenText.add(norm);
    candidates.push(p);
  }

  const totalCandidateChars = candidates.reduce((acc, p) => acc + p.text.length, 0);
  const fitsAll = candidates.length <= maxPrompts && totalCandidateChars <= maxPromptChars;

  let chosen: Prompt[];
  let strategy: "all" | "stratified";
  let charCount = 0;

  if (fitsAll) {
    chosen = candidates;
    strategy = "all";
    charCount = totalCandidateChars;
  } else {
    strategy = "stratified";
    // Bucket by YYYY-MM when spanning multiple months, otherwise by YYYY-MM-DD.
    const distinctMonths = new Set(candidates.map(p => p.date.slice(0, 7)));
    const bucketKey = distinctMonths.size >= 2
      ? (p: Prompt) => p.date.slice(0, 7)
      : (p: Prompt) => p.date;

    const bucketMap = new Map<string, Prompt[]>();
    for (const p of candidates) {
      const k = bucketKey(p);
      let list = bucketMap.get(k);
      if (!list) {
        list = [];
        bucketMap.set(k, list);
      }
      list.push(p);
    }

    // Sort each bucket by signal descending, tie-breaking deterministically by timestamp.
    const buckets = [...bucketMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, list]) => list.sort((a, b) => promptSignalScore(b) - promptSignalScore(a) || a.ts - b.ts));

    // Round-robin across time buckets, prioritizing unseen sessions first for broad coverage.
    chosen = [];
    const chosenSet = new Set<Prompt>();
    const seenSessions = new Set<string>();
    const cursors = new Array<number>(buckets.length).fill(0);

    // Pass 1: one top prompt per unseen session across time buckets.
    // Pass 2: fill remaining budget with highest-signal remaining prompts across buckets.
    for (const uniqueSessionPass of [true, false]) {
      let progressed = true;
      while (progressed && chosen.length < maxPrompts && charCount < maxPromptChars) {
        progressed = false;
        for (let b = 0; b < buckets.length; b++) {
          if (chosen.length >= maxPrompts || charCount >= maxPromptChars) break;
          const list = buckets[b];
          let idx = uniqueSessionPass ? cursors[b] : 0;
          while (idx < list.length) {
            const p = list[idx];
            idx++;
            if (chosenSet.has(p)) continue;
            if (uniqueSessionPass && seenSessions.has(p.session)) continue;
            if (charCount + p.text.length > maxPromptChars && chosen.length > 0) continue;
            chosen.push(p);
            chosenSet.add(p);
            seenSessions.add(p.session);
            charCount += p.text.length;
            progressed = true;
            break;
          }
          if (uniqueSessionPass) cursors[b] = idx;
        }
      }
    }

    chosen.sort((a, b) => a.ts - b.ts);
  }

  return {
    scopeLabel: stats.scopeLabel,
    year: stats.year,
    counts: {
      sessions: stats.sessions,
      activeDays: stats.activeDays,
      longestStreak: stats.longestStreak,
      totalPrompts: stats.prompts.length,
      readablePrompts: readable.length,
    },
    metadata,
    sampling: {
      included: chosen.length,
      totalReadable: readable.length,
      truncated: chosen.length < readable.length,
      strategy,
      charCount,
    },
    prompts: chosen.map(toDigestPrompt),
  };
}
