import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, type Dirent } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type {
  Archetype,
  DayActivity,
  HabitSignals,
  MarathonSession,
  ModelHealth,
  ProjectEntry,
  RankedEntry,
  SessionDigest,
  ToolEntry,
  WrappedStats,
} from "./types.js";

const CACHE_VERSION = 4;
const ACTIVE_GAP_CAP_MS = 15 * 60_000;

interface CachePayload {
  version: number;
  entries: Record<string, SessionDigest>;
}

function localDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatMinuteOfDay(min: number): string {
  const h24 = Math.floor(min / 60) % 24;
  const m = min % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function deriveProjectName(cwd: string, filePath: string): string {
  const cleaned = cwd.trim().replace(/\/+$/, "");
  if (cleaned) {
    const home = homedir().replace(/\/+$/, "");
    if (cleaned === home) return "~";
    const parts = cleaned.split("/").filter(Boolean);
    if (parts.length >= 2) {
      const parent = parts[parts.length - 2];
      const leaf = parts[parts.length - 1];
      if (parent === "content" || parent === "posts" || parent === "src" || parent === "packages") {
        return parts[parts.length - 3] ? `${parts[parts.length - 3]}/${leaf}` : leaf;
      }
      return leaf;
    }
    return basename(cleaned) || cleaned;
  }
  const folder = basename(dirname(filePath)).replace(/^--+|--+$/g, "");
  const segments = folder.split("-").filter(Boolean);
  return segments.at(-1) || "unknown";
}

function collectJsonlFiles(rootDir: string): Array<{ filePath: string; mtimeMs: number; size: number }> {
  const out: Array<{ filePath: string; mtimeMs: number; size: number }> = [];
  if (!existsSync(rootDir)) return out;

  const stack = [rootDir];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        try {
          const st = statSync(full);
          if (st.size > 0) out.push({ filePath: full, mtimeMs: st.mtimeMs, size: st.size });
        } catch {
          // Ignore disappeared files.
        }
      }
    }
  }
  return out;
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "string" && value.length >= 8) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function extractUserText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b: any) => b?.type === "text" && typeof b.text === "string")
    .map((b: any) => b.text)
    .join(" ");
}

function lateNightRank(min: number): number {
  // Rank 22:00..23:59 as 0..119, and 00:00..04:59 as 120..419 so 3:15 AM beats 11:50 PM.
  return min < 300 ? min + 1440 : min;
}

/**
 * Fast streaming scan of a single Pi session JSONL file.
 * Skips JSON.parse on giant toolResult lines while extracting usage, tools,
 * session titles, and lightweight behavioral habit counts.
 */
export async function parseSessionFile(filePath: string, mtimeMs: number, size: number): Promise<SessionDigest | null> {
  let id = basename(filePath, ".jsonl");
  let cwd = "";
  let title = "";
  let firstTs = Number.POSITIVE_INFINITY;
  let lastTs = 0;
  let prevActivityTs = 0;
  let activeMs = 0;
  let userMessages = 0;
  let assistantTurns = 0;
  let compactions = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let reasoningTokens = 0;
  let totalTokens = 0;
  let cost = 0;
  let generationMs = 0;
  let durationSamples = 0;
  const turnDurations: number[] = [];
  let thinkingBlocks = 0;
  let toolCallsTotal = 0;
  let toolErrorsTotal = 0;

  let promptWordsTotal = 0;
  let longestPromptWords = 0;
  let questionPrompts = 0;
  let politenessCount = 0;
  let fixMentions = 0;
  let revertMentions = 0;
  let refactorMentions = 0;
  let lateNightMinute: number | null = null;
  let earlyMorningMinute: number | null = null;

  const models: SessionDigest["models"] = {};
  const thinkingLevels: Record<string, number> = {};
  const tools: Record<string, number> = {};
  const toolErrorsByName: Record<string, number> = {};
  const hours = new Array<number>(24).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  const months = new Array<number>(12).fill(0);
  const monthSessions = new Array<number>(12).fill(0);

  const recordTs = (ts: number | null) => {
    if (!ts) return;
    if (ts < firstTs) firstTs = ts;
    if (ts > lastTs) lastTs = ts;
    if (prevActivityTs > 0 && ts > prevActivityTs) {
      const gap = ts - prevActivityTs;
      if (gap <= ACTIVE_GAP_CAP_MS) activeMs += gap;
    }
    if (ts > prevActivityTs) prevActivityTs = ts;
  };

  const trackClockExtremes = (ts: number | null) => {
    if (!ts) return;
    const d = new Date(ts);
    const min = d.getHours() * 60 + d.getMinutes();
    if (min >= 22 * 60 || min < 5 * 60) {
      if (lateNightMinute === null || lateNightRank(min) > lateNightRank(lateNightMinute)) {
        lateNightMinute = min;
      }
    } else if (min >= 5 * 60 && min < 10 * 60) {
      if (earlyMorningMinute === null || min < earlyMorningMinute) {
        earlyMorningMinute = min;
      }
    }
  };

  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });

  try {
    for await (const line of rl) {
      if (!line) continue;

      if (line.includes('"role":"toolResult"')) {
        if (line.includes('"isError":true')) {
          toolErrorsTotal++;
          const toolMatch = line.match(/"toolName":"([^"]+)"/);
          if (toolMatch?.[1]) {
            toolErrorsByName[toolMatch[1]] = (toolErrorsByName[toolMatch[1]] ?? 0) + 1;
          }
        }
        continue;
      }

      if (line.startsWith('{"type":"custom"') || line.startsWith('{"type":"context_edit"')) {
        continue;
      }

      let obj: any;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }

      const type = obj?.type;
      if (type === "session") {
        if (typeof obj.id === "string" && obj.id) id = obj.id;
        if (typeof obj.cwd === "string") cwd = obj.cwd;
        recordTs(parseTimestamp(obj.timestamp));
      } else if (type === "session_info") {
        if (typeof obj.name === "string" && obj.name.trim()) {
          title = obj.name.trim();
        }
      } else if (type === "compaction") {
        compactions++;
        recordTs(parseTimestamp(obj.timestamp));
      } else if (type === "message" && obj.message) {
        const msg = obj.message;
        const ts = parseTimestamp(msg.timestamp ?? obj.timestamp);
        if (msg.role === "user") {
          userMessages++;
          recordTs(ts);
          trackClockExtremes(ts);

          const text = extractUserText(msg.content).trim();
          if (text) {
            const words = text.split(/\s+/).filter(Boolean).length;
            promptWordsTotal += words;
            if (words > longestPromptWords) longestPromptWords = words;
            if (text.includes("?")) questionPrompts++;
            const low = text.toLowerCase();
            if (/\b(please|thanks|thank you|thx)\b/.test(low)) politenessCount++;
            if (/\b(fix|bug|broken|error|crash|fail)\b/.test(low)) fixMentions++;
            if (/\b(revert|undo|rollback|nope)\b/.test(low)) revertMentions++;
            if (/\b(refactor|clean|polish|audit|simplify)\b/.test(low)) refactorMentions++;
          }
        } else if (msg.role === "assistant") {
          assistantTurns++;
          recordTs(ts);

          const modelName = typeof msg.model === "string" && msg.model ? msg.model : "unknown";
          const usage = msg.usage ?? {};
          const inp = Number(usage.input) || 0;
          const out = Number(usage.output) || 0;
          const cr = Number(usage.cacheRead) || 0;
          const cw = Number(usage.cacheWrite) || 0;
          const reas = Number(usage.reasoning) || 0;
          const tot = Number(usage.totalTokens) || (inp + out + cr + cw);
          const msgCost = Number(usage.cost?.total) || 0;

          inputTokens += inp;
          outputTokens += out;
          cacheReadTokens += cr;
          cacheWriteTokens += cw;
          reasoningTokens += reas;
          totalTokens += tot;
          cost += msgCost;

          let m = models[modelName];
          if (m === undefined) {
            m = {
              turns: 0, tokens: 0, outputTokens: 0, cost: 0,
              inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0,
              generationMs: 0, durationSamples: 0, thinkingBlocks: 0, toolCallsTotal: 0,
              turnDurations: [],
            };
            models[modelName] = m;
          }
          m.turns++;
          m.tokens += tot;
          m.outputTokens += out;
          m.cost += msgCost;
          m.inputTokens += inp;
          m.cacheReadTokens += cr;
          m.cacheWriteTokens += cw;
          m.reasoningTokens += reas;

          if (typeof msg.thinkingLevel === "string" && msg.thinkingLevel) {
            thinkingLevels[msg.thinkingLevel] = (thinkingLevels[msg.thinkingLevel] ?? 0) + 1;
          }

          if (typeof msg.durationMs === "number" && Number.isFinite(msg.durationMs) && msg.durationMs > 0 && msg.durationMs < 3_600_000) {
            generationMs += msg.durationMs;
            durationSamples++;
            turnDurations.push(msg.durationMs);
            m.generationMs += msg.durationMs;
            m.durationSamples++;
            m.turnDurations.push(msg.durationMs);
          }

          if (Array.isArray(msg.content)) {
            for (const block of msg.content) {
              if (!block || typeof block !== "object") continue;
              if (block.type === "thinking" && typeof block.thinking === "string" && block.thinking.trim()) {
                thinkingBlocks++;
                m.thinkingBlocks++;
              } else if (block.type === "toolCall" && typeof block.name === "string" && block.name) {
                toolCallsTotal++;
                m.toolCallsTotal++;
                tools[block.name] = (tools[block.name] ?? 0) + 1;
              }
            }
          }

          if (ts) {
            const d = new Date(ts);
            hours[d.getHours()]++;
            weekdays[d.getDay()]++;
            months[d.getMonth()] += tot;
          }
        }
      }
    }
  } catch {
    return null;
  }

  if (userMessages === 0 && assistantTurns === 0) return null;

  if (!Number.isFinite(firstTs)) firstTs = mtimeMs;
  if (lastTs === 0) lastTs = firstTs;
  const startDate = new Date(firstTs);
  const year = startDate.getFullYear();
  monthSessions[startDate.getMonth()] = 1;

  if (activeMs < generationMs) activeMs = generationMs;

  return {
    id,
    filePath,
    mtimeMs,
    size,
    year,
    date: localDateKey(firstTs),
    firstTs,
    lastTs,
    activeMs,
    cwd,
    project: deriveProjectName(cwd, filePath),
    title,
    userMessages,
    assistantTurns,
    compactions,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens,
    totalTokens,
    cost,
    generationMs,
    durationSamples,
    turnDurations,
    thinkingBlocks,
    toolCallsTotal,
    toolErrorsTotal,
    promptWordsTotal,
    longestPromptWords,
    questionPrompts,
    politenessCount,
    fixMentions,
    revertMentions,
    refactorMentions,
    lateNightMinute,
    earlyMorningMinute,
    models,
    thinkingLevels,
    tools,
    toolErrorsByName,
    hours,
    weekdays,
    months,
    monthSessions,
  };
}

function loadCache(cachePath: string): Record<string, SessionDigest> {
  try {
    if (!existsSync(cachePath)) return {};
    const parsed = JSON.parse(readFileSync(cachePath, "utf8")) as CachePayload;
    if (parsed?.version !== CACHE_VERSION || typeof parsed.entries !== "object") return {};
    return parsed.entries;
  } catch {
    return {};
  }
}

function saveCache(cachePath: string, entries: Record<string, SessionDigest>): void {
  try {
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify({ version: CACHE_VERSION, entries }), "utf8");
  } catch {
    // Non-fatal cache write failure.
  }
}

export function computeLongestStreak(dates: string[]): { length: number; range: [string, string] | null } {
  if (dates.length === 0) return { length: 0, range: null };
  const sorted = [...new Set(dates)].sort();
  let bestLen = 1;
  let bestStart = sorted[0];
  let bestEnd = sorted[0];
  let curLen = 1;
  let curStart = sorted[0];

  const toDayNumber = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  };

  for (let i = 1; i < sorted.length; i++) {
    const diff = toDayNumber(sorted[i]) - toDayNumber(sorted[i - 1]);
    if (diff === 1) {
      curLen++;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
        bestEnd = sorted[i];
      }
    } else {
      curLen = 1;
      curStart = sorted[i];
    }
  }
  return { length: bestLen, range: [bestStart, bestEnd] };
}

export function normalizeModelKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function modelMatches(modelName: string, filter: string): boolean {
  const f = normalizeModelKey(filter);
  const m = normalizeModelKey(modelName);
  if (!f || !m) return false;
  if (m === f) return true;
  return m.startsWith(f) && /^\d+$/.test(m.slice(f.length));
}

function classifyArchetype(stats: Omit<WrappedStats, "archetype">): Archetype {
  const totalHourTurns = stats.hourlyActivity.reduce((a, b) => a + b, 0) || 1;
  const lateNightTurns = [22, 23, 0, 1, 2, 3].reduce((sum, h) => sum + stats.hourlyActivity[h], 0);
  const earlyBirdTurns = [5, 6, 7, 8, 9].reduce((sum, h) => sum + stats.hourlyActivity[h], 0);
  const lateNightRatio = lateNightTurns / totalHourTurns;
  const earlyBirdRatio = earlyBirdTurns / totalHourTurns;

  const avgToolsPerTurn = stats.assistantTurns > 0 ? stats.toolCallsTotal / stats.assistantTurns : 0;
  const thinkingRatio = stats.assistantTurns > 0 ? stats.thinkingBlocks / stats.assistantTurns : 0;
  const avgTurnsPerSession = stats.sessions > 0 ? stats.assistantTurns / stats.sessions : 0;

  const reasons: string[] = [];
  if (lateNightRatio >= 0.25) reasons.push(`${Math.round(lateNightRatio * 100)}% of turns after 10 PM`);
  else if (earlyBirdRatio >= 0.25) reasons.push(`${Math.round(earlyBirdRatio * 100)}% of turns before 10 AM`);
  if (stats.cacheHitRate >= 80) reasons.push(`${stats.cacheHitRate.toFixed(0)}% prompt cache efficiency`);
  if (avgToolsPerTurn >= 1.5) reasons.push(`${avgToolsPerTurn.toFixed(1)} tool calls per turn`);
  if (thinkingRatio >= 0.6) reasons.push(`deep reasoning on ${Math.round(thinkingRatio * 100)}% of turns`);
  if (stats.topProjects.length >= 4) reasons.push(`${stats.topProjects.length} distinct workspaces`);

  if (lateNightRatio >= 0.28 && avgTurnsPerSession >= 12) {
    return {
      title: "Midnight Systems Architect",
      tagline: "Deep multi-turn builds when the world goes quiet.",
      reasons: reasons.slice(0, 3),
    };
  }
  if (lateNightRatio >= 0.28) {
    return {
      title: "After-Hours Builder",
      tagline: "Your sharpest shipping happens past 10 PM.",
      reasons: reasons.slice(0, 3),
    };
  }
  if (earlyBirdRatio >= 0.28) {
    return {
      title: "First-Light Shipper",
      tagline: "Clear head, early commits, zero friction.",
      reasons: reasons.slice(0, 3),
    };
  }
  if (thinkingRatio >= 0.65 && avgTurnsPerSession >= 14) {
    return {
      title: "Deep-Loop Strategist",
      tagline: "Long, high-reasoning sessions that push context to the edge.",
      reasons: reasons.slice(0, 3),
    };
  }
  if (avgToolsPerTurn >= 1.8) {
    return {
      title: "High-Leverage Automator",
      tagline: "Let the agent read, grep, edit, and verify at full throttle.",
      reasons: reasons.slice(0, 3),
    };
  }
  if (stats.topProjects.length >= 6) {
    return {
      title: "Polyglot Tinkerer",
      tagline: "Jumping fluidly across codebases, tools, and experiments.",
      reasons: reasons.slice(0, 3),
    };
  }
  return {
    title: "Precision Craftsperson",
    tagline: "Focused, steady sessions with tight feedback loops.",
    reasons: reasons.slice(0, 3),
  };
}

export interface AnalyzeOptions {
  sessionsDir?: string;
  cachePath?: string;
  year?: number | null;
  /** Rolling window of the last N days. Takes precedence over `year`. */
  windowDays?: number;
  /** Restrict model health stats to this model id (case/alias tolerant). */
  modelFilter?: string;
  fresh?: boolean;
}

export async function analyzePiSessions(options: AnalyzeOptions = {}): Promise<WrappedStats> {
  const startMs = Date.now();
  const agent = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  const sessionsDir = options.sessionsDir ?? process.env.PI_CODING_AGENT_SESSION_DIR ?? join(agent, "sessions");
  const cachePath = options.cachePath ?? join(agent, "tmp", "wrapped-header-cache.json");

  const files = collectJsonlFiles(sessionsDir);
  const existingCache = options.fresh ? {} : loadCache(cachePath);
  const nextCache: Record<string, SessionDigest> = {};
  const allDigests: SessionDigest[] = [];

  const BATCH = 12;
  for (let i = 0; i < files.length; i += BATCH) {
    const slice = files.slice(i, i + BATCH);
    const parsed = await Promise.all(
      slice.map(async ({ filePath, mtimeMs, size }) => {
        const cached = existingCache[filePath];
        if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
          return cached;
        }
        return parseSessionFile(filePath, mtimeMs, size);
      }),
    );
    for (const digest of parsed) {
      if (digest) {
        nextCache[digest.filePath] = digest;
        allDigests.push(digest);
      }
    }
  }

  saveCache(cachePath, nextCache);

  const availableYears = [...new Set(allDigests.map((d) => d.year))].sort((a, b) => b - a);
  let windowCutoff: number | undefined;
  if (typeof options.windowDays === "number") {
    windowCutoff = Date.now() - options.windowDays * 86_400_000;
  }
  let targetYear: number | null;
  let scopeLabel: string;
  if (typeof windowCutoff === "number") {
    targetYear = null;
    scopeLabel = `Last ${options.windowDays} Days`;
  } else {
    targetYear = options.year === undefined ? new Date().getFullYear() : options.year;
    scopeLabel = targetYear === null ? "All Time" : String(targetYear);
  }
  let scoped: SessionDigest[];
  if (typeof windowCutoff === "number") {
    scoped = allDigests.filter((d) => d.lastTs >= windowCutoff);
  } else if (targetYear === null) {
    scoped = allDigests;
  } else {
    scoped = allDigests.filter((d) => d.year === targetYear);
  }

  let firstTs = Number.POSITIVE_INFINITY;
  let lastTs = 0;
  let userMessages = 0;
  let assistantTurns = 0;
  let compactions = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let reasoningTokens = 0;
  let totalTokens = 0;
  let totalCost = 0;
  let activeMs = 0;
  let generationMs = 0;
  let durationSamples = 0;
  let thinkingBlocks = 0;
  let toolCallsTotal = 0;
  let toolErrorsTotal = 0;

  let promptWordsTotal = 0;
  let longestPromptWords = 0;
  let questionPrompts = 0;
  let politenessCount = 0;
  let fixMentions = 0;
  let revertMentions = 0;
  let refactorMentions = 0;
  let latestNightMin: number | null = null;
  let earliestMorningMin: number | null = null;

  const modelMap = new Map<string, RankedEntry>();
  const projectMap = new Map<string, ProjectEntry>();
  const toolMap = new Map<string, ToolEntry>();
  const thinkingLevelMap = new Map<string, number>();
  const dailyActivity: Record<string, DayActivity> = {};
  const hourlyActivity = new Array<number>(24).fill(0);
  const weekdayActivity = new Array<number>(7).fill(0);
  const monthlyTokens = new Array<number>(12).fill(0);
  const monthlySessions = new Array<number>(12).fill(0);

  const allTurnDurations: number[] = [];
  let marathonSession: MarathonSession | null = null;

  let mhTurns = 0;
  let mhInput = 0;
  let mhOutput = 0;
  let mhCacheRead = 0;
  let mhCacheWrite = 0;
  let mhReasoning = 0;
  let mhTotal = 0;
  let mhGenMs = 0;
  let mhDurationSamples = 0;
  let mhThinking = 0;
  let mhTools = 0;
  const mhDurations: number[] = [];
  let mhMatched = false;

  for (const s of scoped) {
    if (s.firstTs < firstTs) firstTs = s.firstTs;
    if (s.lastTs > lastTs) lastTs = s.lastTs;
    userMessages += s.userMessages;
    assistantTurns += s.assistantTurns;
    compactions += s.compactions;
    inputTokens += s.inputTokens;
    outputTokens += s.outputTokens;
    cacheReadTokens += s.cacheReadTokens;
    cacheWriteTokens += s.cacheWriteTokens;
    reasoningTokens += s.reasoningTokens;
    totalTokens += s.totalTokens;
    totalCost += s.cost;
    activeMs += s.activeMs;
    generationMs += s.generationMs;
    durationSamples += s.durationSamples;
    for (const d of s.turnDurations ?? []) allTurnDurations.push(d);
    thinkingBlocks += s.thinkingBlocks;
    toolCallsTotal += s.toolCallsTotal;
    toolErrorsTotal += s.toolErrorsTotal;

    promptWordsTotal += s.promptWordsTotal ?? 0;
    if ((s.longestPromptWords ?? 0) > longestPromptWords) longestPromptWords = s.longestPromptWords;
    questionPrompts += s.questionPrompts ?? 0;
    politenessCount += s.politenessCount ?? 0;
    fixMentions += s.fixMentions ?? 0;
    revertMentions += s.revertMentions ?? 0;
    refactorMentions += s.refactorMentions ?? 0;

    if (s.lateNightMinute !== null && s.lateNightMinute !== undefined) {
      if (latestNightMin === null || lateNightRank(s.lateNightMinute) > lateNightRank(latestNightMin)) {
        latestNightMin = s.lateNightMinute;
      }
    }
    if (s.earlyMorningMinute !== null && s.earlyMorningMinute !== undefined) {
      if (earliestMorningMin === null || s.earlyMorningMinute < earliestMorningMin) {
        earliestMorningMin = s.earlyMorningMinute;
      }
    }

    for (const [name, m] of Object.entries(s.models)) {
      const entry = modelMap.get(name) ?? { name, count: 0, tokens: 0, outputTokens: 0, cost: 0 };
      entry.count += m.turns;
      entry.tokens += m.tokens;
      entry.outputTokens += m.outputTokens;
      entry.cost += m.cost;
      modelMap.set(name, entry);

      if (options.modelFilter && modelMatches(name, options.modelFilter)) {
        mhMatched = true;
        mhTurns += m.turns;
        mhInput += m.inputTokens ?? 0;
        mhOutput += m.outputTokens ?? 0;
        mhCacheRead += m.cacheReadTokens ?? 0;
        mhCacheWrite += m.cacheWriteTokens ?? 0;
        mhReasoning += m.reasoningTokens ?? 0;
        mhTotal += m.tokens;
        mhGenMs += m.generationMs ?? 0;
        mhDurationSamples += m.durationSamples ?? 0;
        mhThinking += m.thinkingBlocks ?? 0;
        mhTools += m.toolCallsTotal ?? 0;
        for (const duration of m.turnDurations ?? []) mhDurations.push(duration);
      }
    }

    const proj = projectMap.get(s.project) ?? {
      name: s.project,
      cwd: s.cwd,
      sessions: 0,
      turns: 0,
      tokens: 0,
      activeMs: 0,
    };
    proj.sessions++;
    proj.turns += s.assistantTurns;
    proj.tokens += s.totalTokens;
    proj.activeMs += s.activeMs;
    if (!proj.cwd && s.cwd) proj.cwd = s.cwd;
    projectMap.set(s.project, proj);

    for (const [toolName, count] of Object.entries(s.tools)) {
      const entry = toolMap.get(toolName) ?? { name: toolName, calls: 0, errors: 0 };
      entry.calls += count;
      toolMap.set(toolName, entry);
    }
    for (const [toolName, errs] of Object.entries(s.toolErrorsByName)) {
      const entry = toolMap.get(toolName) ?? { name: toolName, calls: 0, errors: 0 };
      entry.errors += errs;
      toolMap.set(toolName, entry);
    }

    for (const [level, count] of Object.entries(s.thinkingLevels)) {
      thinkingLevelMap.set(level, (thinkingLevelMap.get(level) ?? 0) + count);
    }

    let day = dailyActivity[s.date];
    if (day === undefined) {
      day = { date: s.date, sessions: 0, turns: 0, tokens: 0, projects: [] };
      dailyActivity[s.date] = day;
    }
    day.sessions++;
    day.turns += s.assistantTurns;
    day.tokens += s.totalTokens;
    if (!day.projects.includes(s.project)) day.projects.push(s.project);

    for (let h = 0; h < 24; h++) hourlyActivity[h] += s.hours[h] ?? 0;
    for (let w = 0; w < 7; w++) weekdayActivity[w] += s.weekdays[w] ?? 0;
    for (let m = 0; m < 12; m++) {
      monthlyTokens[m] += s.months[m] ?? 0;
      monthlySessions[m] += s.monthSessions[m] ?? 0;
    }

    const score = s.totalTokens + s.assistantTurns * 1000;
    const prevScore = marathonSession ? marathonSession.tokens + marathonSession.turns * 1000 : -1;
    if (score > prevScore) {
      marathonSession = {
        id: s.id,
        title: s.title || s.project,
        project: s.project,
        date: s.date,
        turns: s.assistantTurns,
        tokens: s.totalTokens,
        activeMs: s.activeMs,
        compactions: s.compactions,
      };
    }
  }

  const topModels = [...modelMap.values()].sort((a, b) => b.tokens - a.tokens || b.count - a.count);
  const topProjects = [...projectMap.values()].sort((a, b) => b.tokens - a.tokens || b.sessions - a.sessions);
  const topTools = [...toolMap.values()].sort((a, b) => b.calls - a.calls);
  const thinkingLevels = [...thinkingLevelMap.entries()]
    .map(([level, count]) => ({ level, count }))
    .sort((a, b) => b.count - a.count);

  if (windowCutoff !== undefined) {
    const cutoffDate = localDateKey(windowCutoff);
    for (const date of Object.keys(dailyActivity)) {
      if (date < cutoffDate) delete dailyActivity[date];
    }
  }
  const dayList = Object.values(dailyActivity);
  const peakDay = dayList.length > 0
    ? dayList.reduce((best, d) => (d.tokens > best.tokens ? d : best), dayList[0])
    : null;

  let peakHour = 0;
  for (let h = 1; h < 24; h++) {
    if (hourlyActivity[h] > hourlyActivity[peakHour]) peakHour = h;
  }

  const streak = computeLongestStreak(Object.keys(dailyActivity));
  const promptTokens = inputTokens + cacheReadTokens + cacheWriteTokens;
  const cacheHitRate = promptTokens > 0 ? (cacheReadTokens / promptTokens) * 100 : 0;
  const toolSuccessRate = toolCallsTotal > 0 ? Math.max(0, ((toolCallsTotal - toolErrorsTotal) / toolCallsTotal) * 100) : 100;
  const avgTurnMs = durationSamples > 0 ? generationMs / durationSamples : 0;
  allTurnDurations.sort((a, b) => a - b);
  const pickTurn = (p: number) => allTurnDurations.length > 0
    ? allTurnDurations[Math.min(allTurnDurations.length - 1, Math.floor(p * (allTurnDurations.length - 1)))]
    : 0;
  const medianTurnMs = pickTurn(0.5);
  const p95TurnMs = pickTurn(0.95);
  const maxTurnMs = allTurnDurations.length > 0 ? allTurnDurations[allTurnDurations.length - 1] : 0;

  let modelHealth: ModelHealth | null = null;
  if (options.modelFilter && mhMatched) {
    mhDurations.sort((a, b) => a - b);
    const pickMh = (p: number) => mhDurations.length > 0
      ? mhDurations[Math.min(mhDurations.length - 1, Math.floor(p * (mhDurations.length - 1)))]
      : 0;
    const mhPrompt = mhInput + mhCacheRead + mhCacheWrite;
    modelHealth = {
      modelName: options.modelFilter,
      turns: mhTurns,
      inputTokens: mhInput,
      outputTokens: mhOutput,
      cacheReadTokens: mhCacheRead,
      cacheWriteTokens: mhCacheWrite,
      reasoningTokens: mhReasoning,
      totalTokens: mhTotal,
      cacheHitRate: mhPrompt > 0 ? (mhCacheRead / mhPrompt) * 100 : 0,
      generationMs: mhGenMs,
      avgTurnMs: mhDurationSamples > 0 ? mhGenMs / mhDurationSamples : 0,
      medianTurnMs: pickMh(0.5),
      p95TurnMs: pickMh(0.95),
      maxTurnMs: mhDurations.length > 0 ? mhDurations[mhDurations.length - 1] : 0,
      avgTps: mhGenMs > 0 ? mhOutput / (mhGenMs / 1000) : 0,
      thinkingBlocks: mhThinking,
      toolCallsTotal: mhTools,
    };
  }

  const totalWeekTurns = weekdayActivity.reduce((a, b) => a + b, 0) || 1;
  const weekendRatio = ((weekdayActivity[0] + weekdayActivity[6]) / totalWeekTurns) * 100;
  const totalHourTurns = hourlyActivity.reduce((a, b) => a + b, 0) || 1;
  const lateNightRatio = ([22, 23, 0, 1, 2, 3].reduce((sum, h) => sum + hourlyActivity[h], 0) / totalHourTurns) * 100;

  const habits: HabitSignals = {
    avgPromptWords: userMessages > 0 ? Math.round(promptWordsTotal / userMessages) : 0,
    longestPromptWords,
    questionRatio: userMessages > 0 ? Math.round((questionPrompts / userMessages) * 100) : 0,
    politenessCount,
    fixMentions,
    revertMentions,
    refactorMentions,
    weekendRatio: Math.round(weekendRatio),
    lateNightRatio: Math.round(lateNightRatio),
    multiProjectDays: dayList.filter((d) => d.projects.length >= 3).length,
    latestNightTime: latestNightMin === null ? null : formatMinuteOfDay(latestNightMin),
    earliestMorningTime: earliestMorningMin === null ? null : formatMinuteOfDay(earliestMorningMin),
  };

  // Sample up to 45 diverse, high-signal session titles across the year.
  const titled = [...scoped].filter((s) => s.title.length > 0);
  const byWeight = [...titled].sort((a, b) => b.totalTokens - a.totalTokens).slice(0, 30);
  const byRecency = [...titled].sort((a, b) => b.firstTs - a.firstTs).slice(0, 15);
  const seenTitles = new Set<string>();
  const recentTitles: string[] = [];
  for (const s of [...byWeight, ...byRecency]) {
    const label = `${s.project}: ${s.title}`;
    if (!seenTitles.has(label)) {
      seenTitles.add(label);
      recentTitles.push(label);
    }
  }

  const base: Omit<WrappedStats, "archetype"> = {
    scopeLabel,
    year: targetYear,
    availableYears,
    firstDate: Number.isFinite(firstTs) ? localDateKey(firstTs) : null,
    lastDate: lastTs > 0 ? localDateKey(lastTs) : null,
    scanMs: Date.now() - startMs,
    totalFilesScanned: files.length,
    sessions: scoped.length,
    activeDays: dayList.length,
    userMessages,
    assistantTurns,
    compactions,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens,
    totalTokens,
    cacheHitRate,
    totalCost,
    activeMs,
    generationMs,
    avgTurnMs,
    medianTurnMs,
    p95TurnMs,
    maxTurnMs,
    thinkingBlocks,
    toolCallsTotal,
    toolErrorsTotal,
    toolSuccessRate,
    topModels,
    topProjects,
    topTools,
    thinkingLevels,
    hourlyActivity,
    weekdayActivity,
    monthlyTokens,
    monthlySessions,
    dailyActivity,
    peakHour,
    peakDay,
    longestStreak: streak.length,
    longestStreakRange: streak.range,
    marathonSession,
    recentTitles,
    habits,
    modelHealth,
  };

  return { ...base, archetype: classifyArchetype(base) };
}
