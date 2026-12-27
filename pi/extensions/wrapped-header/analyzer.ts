import { createReadStream, existsSync, readdirSync, readFileSync, statSync, type Dirent } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type {
  DigestSnapshot,
  ModelHealth,
  ModelSessionDigest,
  ProjectEntry,
  RankedEntry,
  SessionDigest,
  WrappedStats,
} from "./types.js";

const CACHE_VERSION = 7;

interface CachePayload {
  version: number;
  entries: Record<string, SessionDigest>;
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

function inferYearFromFile(filePath: string, mtimeMs: number): number {
  const match = basename(filePath).match(/^(20\d{2})-/);
  if (match) return Number(match[1]);
  return new Date(mtimeMs).getFullYear();
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "string" && value.length >= 8) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function isToolResultLine(line: string): boolean {
  if (!line.startsWith('{"type":"message"')) return false;
  const contentIdx = line.indexOf('"content":');
  const headEnd = contentIdx > 0 ? Math.min(contentIdx, 400) : Math.min(line.length, 400);
  return line.slice(0, headEnd).includes('"role":"toolResult"');
}

function createModelDigest(): ModelSessionDigest {
  return {
    turns: 0,
    tokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    generationMs: 0,
    durationSamples: 0,
    turnDurations: [],
    toolCallsTotal: 0,
    toolErrorsTotal: 0,
    compactions: 0,
    turnSamples: [],
    toolErrorSamples: [],
  };
}

/**
 * Fast streaming scan of a single Pi session JSONL file for header health metrics.
 * Skips JSON.parse on non-error toolResult lines (the largest lines in Pi logs)
 * while accurately attributing tool errors and compactions to the active model.
 */
export async function parseSessionFile(filePath: string, mtimeMs: number, size: number): Promise<SessionDigest | null> {
  let id = basename(filePath, ".jsonl");
  let cwd = "";
  let firstTs = Number.POSITIVE_INFINITY;
  let lastTs = 0;
  let userMessages = 0;
  let assistantTurns = 0;
  let compactions = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let totalTokens = 0;
  let generationMs = 0;
  let durationSamples = 0;
  let toolCallsTotal = 0;
  let toolErrorsTotal = 0;

  let lastModelName: string | null = null;
  const toolCallModelById = new Map<string, string>();
  const models: Record<string, ModelSessionDigest> = {};

  const recordTs = (ts: number | null) => {
    if (!ts) return;
    if (ts < firstTs) firstTs = ts;
    if (ts > lastTs) lastTs = ts;
  };

  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });

  try {
    for await (const line of rl) {
      if (!line) continue;

      if (isToolResultLine(line)) {
        if (!line.includes('"isError":true')) continue;
        let obj: any;
        try {
          obj = JSON.parse(line);
        } catch {
          continue;
        }
        if (obj?.type === "message" && obj.message?.role === "toolResult" && obj.message.isError === true) {
          toolErrorsTotal++;
          const callId = typeof obj.message.toolCallId === "string" ? obj.message.toolCallId : "";
          const owner = (callId ? toolCallModelById.get(callId) : undefined) ?? lastModelName;
          if (owner && models[owner]) {
            models[owner].toolErrorsTotal++;
            models[owner].toolErrorSamples.push(parseTimestamp(obj.timestamp) ?? 0);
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
      } else if (type === "compaction") {
        compactions++;
        if (lastModelName && models[lastModelName]) {
          models[lastModelName].compactions++;
        }
        recordTs(parseTimestamp(obj.timestamp));
      } else if (type === "message" && obj.message) {
        const msg = obj.message;
        const ts = parseTimestamp(msg.timestamp ?? obj.timestamp);
        if (msg.role === "user") {
          userMessages++;
          recordTs(ts);
        } else if (msg.role === "assistant") {
          assistantTurns++;
          recordTs(ts);

          const modelName = typeof msg.model === "string" && msg.model ? msg.model : "unknown";
          lastModelName = modelName;

          const usage = msg.usage ?? {};
          const inp = Number(usage.input) || 0;
          const out = Number(usage.output) || 0;
          const cr = Number(usage.cacheRead) || 0;
          const cw = Number(usage.cacheWrite) || 0;
          const tot = Number(usage.totalTokens) || (inp + out + cr + cw);

          inputTokens += inp;
          outputTokens += out;
          cacheReadTokens += cr;
          cacheWriteTokens += cw;
          totalTokens += tot;

          let m = models[modelName];
          if (m === undefined) {
            m = createModelDigest();
            models[modelName] = m;
          }
          m.turns++;
          m.tokens += tot;
          m.inputTokens += inp;
          m.outputTokens += out;
          m.cacheReadTokens += cr;
          m.cacheWriteTokens += cw;

          const failedTurn = msg.stopReason === "error" || msg.stopReason === "aborted";
          let turnDurationMs = 0;
          if (
            !failedTurn &&
            typeof msg.durationMs === "number" &&
            Number.isFinite(msg.durationMs) &&
            msg.durationMs > 0 &&
            msg.durationMs < 3_600_000
          ) {
            turnDurationMs = msg.durationMs;
            generationMs += msg.durationMs;
            durationSamples++;
            m.generationMs += msg.durationMs;
            m.durationSamples++;
            m.turnDurations.push(msg.durationMs);
          }

          let turnToolCalls = 0;
          if (Array.isArray(msg.content)) {
            for (const block of msg.content) {
              if (!block || typeof block !== "object") continue;
              if (block.type === "toolCall" && typeof block.name === "string" && block.name) {
                toolCallsTotal++;
                m.toolCallsTotal++;
                turnToolCalls++;
                if (typeof block.id === "string" && block.id) {
                  toolCallModelById.set(block.id, modelName);
                }
              }
            }
          }
          m.turnSamples.push([
            ts ?? 0,
            turnDurationMs,
            inp,
            out,
            cr,
            cw,
            turnToolCalls,
          ]);
        }
      }
    }
  } catch {
    return null;
  }

  if (userMessages === 0 && assistantTurns === 0) return null;

  if (!Number.isFinite(firstTs)) firstTs = mtimeMs;
  if (lastTs === 0) lastTs = firstTs;
  const year = new Date(firstTs).getFullYear();

  return {
    id,
    filePath,
    mtimeMs,
    size,
    year,
    firstTs,
    lastTs,
    cwd,
    project: deriveProjectName(cwd, filePath),
    userMessages,
    assistantTurns,
    compactions,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    totalTokens,
    generationMs,
    durationSamples,
    toolCallsTotal,
    toolErrorsTotal,
    models,
  };
}

function defaultAgentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
}

function resolvePaths(options: AnalyzeOptions): { sessionsDir: string; cachePath: string } {
  const agent = defaultAgentDir();
  return {
    sessionsDir: options.sessionsDir ?? process.env.PI_CODING_AGENT_SESSION_DIR ?? join(agent, "sessions"),
    cachePath: options.cachePath ?? join(agent, "tmp", "wrapped-header-cache.json"),
  };
}

function loadCache(cachePath: string): Record<string, SessionDigest> {
  try {
    if (!existsSync(cachePath)) return {};
    const parsed = JSON.parse(readFileSync(cachePath, "utf8")) as CachePayload;
    if (parsed?.version !== CACHE_VERSION || typeof parsed.entries !== "object" || parsed.entries === null) return {};
    return parsed.entries;
  } catch {
    return {};
  }
}

async function saveCacheAsync(cachePath: string, entries: Record<string, SessionDigest>): Promise<void> {
  const tmpPath = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await mkdir(dirname(cachePath), { recursive: true });
    await writeFile(tmpPath, JSON.stringify({ version: CACHE_VERSION, entries }), "utf8");
    await rename(tmpPath, cachePath);
  } catch {
    await rm(tmpPath, { force: true }).catch(() => {});
  }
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

/**
 * Synchronously read the on-disk digest cache for zero-latency startup rendering.
 * Returns null if no compatible cache exists yet.
 */
export function loadCachedSnapshot(options: Pick<AnalyzeOptions, "cachePath"> = {}): DigestSnapshot | null {
  const startMs = Date.now();
  const { cachePath } = resolvePaths(options);
  const entries = loadCache(cachePath);
  const digests = Object.values(entries);
  if (digests.length === 0) return null;
  const availableYears = [...new Set(digests.map((d) => d.year))].sort((a, b) => b - a);
  return {
    digests,
    availableYears,
    totalFilesScanned: digests.length,
    scanMs: Date.now() - startMs,
    changed: false,
  };
}

/**
 * Incrementally scan session JSONL files, skipping files untouched before
 * `windowDays` and writing the cache only when entries actually changed.
 */
export async function loadSessionDigests(options: AnalyzeOptions = {}): Promise<DigestSnapshot> {
  const startMs = Date.now();
  const { sessionsDir, cachePath } = resolvePaths(options);

  const files = collectJsonlFiles(sessionsDir);
  const existingCache = options.fresh ? {} : loadCache(cachePath);
  const nextCache: Record<string, SessionDigest> = {};
  const allDigests: SessionDigest[] = [];
  const yearsSet = new Set<number>();

  const windowCutoff =
    typeof options.windowDays === "number" ? Date.now() - options.windowDays * 86_400_000 : undefined;

  const filesToInspect: Array<{ filePath: string; mtimeMs: number; size: number }> = [];
  for (const file of files) {
    if (windowCutoff !== undefined && file.mtimeMs < windowCutoff) {
      yearsSet.add(inferYearFromFile(file.filePath, file.mtimeMs));
      continue;
    }
    filesToInspect.push(file);
  }

  let dirty = Boolean(options.fresh);
  const BATCH = 12;
  for (let i = 0; i < filesToInspect.length; i += BATCH) {
    const slice = filesToInspect.slice(i, i + BATCH);
    const parsed = await Promise.all(
      slice.map(async ({ filePath, mtimeMs, size }) => {
        const cached = existingCache[filePath];
        if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
          return cached;
        }
        dirty = true;
        return parseSessionFile(filePath, mtimeMs, size);
      }),
    );
    for (const digest of parsed) {
      if (digest) {
        nextCache[digest.filePath] = digest;
        allDigests.push(digest);
        yearsSet.add(digest.year);
      }
    }
  }

  if (!dirty) {
    const existingKeys = Object.keys(existingCache);
    const nextKeys = Object.keys(nextCache);
    if (existingKeys.length !== nextKeys.length) {
      dirty = true;
    } else {
      for (const key of existingKeys) {
        if (!(key in nextCache)) {
          dirty = true;
          break;
        }
      }
    }
  }

  if (dirty) {
    await saveCacheAsync(cachePath, nextCache);
  }

  const availableYears = [...yearsSet].sort((a, b) => b - a);
  return {
    digests: allDigests,
    availableYears,
    totalFilesScanned: files.length,
    scanMs: Date.now() - startMs,
    changed: dirty,
  };
}

function pickPercentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))];
}

const RECENCY_HALF_LIFE_DAYS = 7;

function recencyWeight(ts: number, now: number): number {
  if (!(ts > 0)) return 1;
  const ageDays = Math.max(0, (now - ts) / 86_400_000);
  return Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
}

function weightedPercentile(samples: Array<{ value: number; weight: number }>, q: number): number {
  if (samples.length === 0) return 0;
  samples.sort((a, b) => a.value - b.value);
  let total = 0;
  for (const sample of samples) total += sample.weight;
  if (total <= 0) return samples[0].value;
  const target = q * total;
  let cumulative = 0;
  for (const sample of samples) {
    cumulative += sample.weight;
    if (cumulative >= target) return sample.value;
  }
  return samples[samples.length - 1].value;
}

/**
 * Pure, in-memory aggregation from a loaded DigestSnapshot into WrappedStats.
 * Runs in <1 ms so model switches update the header without touching disk.
 */
export function aggregateSessionDigests(
  snapshot: DigestSnapshot,
  options: Pick<AnalyzeOptions, "year" | "windowDays" | "modelFilter"> = {},
): WrappedStats {
  const now = Date.now();
  const windowCutoff =
    typeof options.windowDays === "number" ? now - options.windowDays * 86_400_000 : undefined;

  let targetYear: number | null;
  let scopeLabel: string;
  if (windowCutoff !== undefined) {
    targetYear = null;
    scopeLabel = `Last ${options.windowDays} Days`;
  } else {
    targetYear = options.year === undefined ? new Date().getFullYear() : options.year;
    scopeLabel = targetYear === null ? "All Time" : String(targetYear);
  }

  const scoped =
    windowCutoff !== undefined
      ? snapshot.digests.filter((d) => d.lastTs >= windowCutoff)
      : targetYear === null
        ? snapshot.digests
        : snapshot.digests.filter((d) => d.year === targetYear);

  let userMessages = 0;
  let assistantTurns = 0;
  let compactions = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let totalTokens = 0;
  let generationMs = 0;
  let durationSamples = 0;
  let toolCallsTotal = 0;
  let toolErrorsTotal = 0;

  const modelMap = new Map<string, RankedEntry>();
  const projectMap = new Map<string, ProjectEntry>();
  const allTurnDurations: number[] = [];

  let mhSessions = 0;
  let mhTurns = 0;
  let mhInput = 0;
  let mhOutput = 0;
  let mhCacheRead = 0;
  let mhCacheWrite = 0;
  let mhTotal = 0;
  let mhGenMs = 0;
  let mhDurationSamples = 0;
  let mhTools = 0;
  let mhToolErrors = 0;
  let mhCompactions = 0;
  const mhDurations: number[] = [];
  const mhWeightedDurations: Array<{ value: number; weight: number }> = [];
  let mhWInput = 0;
  let mhWCacheRead = 0;
  let mhWCacheWrite = 0;
  let mhWTimedOutput = 0;
  let mhWGenMs = 0;
  let mhWDuration = 0;
  let mhWToolCalls = 0;
  let mhWToolErrors = 0;
  let mhMatched = false;

  for (const s of scoped) {
    userMessages += s.userMessages;
    assistantTurns += s.assistantTurns;
    compactions += s.compactions;
    inputTokens += s.inputTokens;
    outputTokens += s.outputTokens;
    cacheReadTokens += s.cacheReadTokens;
    cacheWriteTokens += s.cacheWriteTokens;
    totalTokens += s.totalTokens;
    generationMs += s.generationMs;
    durationSamples += s.durationSamples;
    toolCallsTotal += s.toolCallsTotal;
    toolErrorsTotal += s.toolErrorsTotal;

    let sessionMatchedModel = false;
    for (const [name, m] of Object.entries(s.models)) {
      const entry = modelMap.get(name) ?? { name, count: 0, tokens: 0, outputTokens: 0 };
      entry.count += m.turns;
      entry.tokens += m.tokens;
      entry.outputTokens += m.outputTokens;
      modelMap.set(name, entry);

      for (const d of m.turnDurations ?? []) allTurnDurations.push(d);

      if (options.modelFilter && modelMatches(name, options.modelFilter)) {
        mhMatched = true;
        sessionMatchedModel = true;
        mhTurns += m.turns;
        mhInput += m.inputTokens ?? 0;
        mhOutput += m.outputTokens ?? 0;
        mhCacheRead += m.cacheReadTokens ?? 0;
        mhCacheWrite += m.cacheWriteTokens ?? 0;
        mhTotal += m.tokens;
        mhGenMs += m.generationMs ?? 0;
        mhDurationSamples += m.durationSamples ?? 0;
        mhTools += m.toolCallsTotal ?? 0;
        mhToolErrors += m.toolErrorsTotal ?? 0;
        mhCompactions += m.compactions ?? 0;
        for (const duration of m.turnDurations ?? []) mhDurations.push(duration);
        for (const sample of m.turnSamples ?? []) {
          const [
            sampleTs = 0,
            durationMs = 0,
            sampleInput = 0,
            sampleOutput = 0,
            sampleCacheRead = 0,
            sampleCacheWrite = 0,
            calls = 0,
          ] = sample;
          const weight = recencyWeight(sampleTs, now);
          mhWInput += weight * sampleInput;
          mhWCacheRead += weight * sampleCacheRead;
          mhWCacheWrite += weight * sampleCacheWrite;
          if (durationMs > 0) {
            mhWTimedOutput += weight * sampleOutput;
            mhWGenMs += weight * durationMs;
            mhWDuration += weight;
            mhWeightedDurations.push({ value: durationMs, weight });
          }
          if (calls > 0) mhWToolCalls += weight * calls;
        }
        for (const errorTs of m.toolErrorSamples ?? []) {
          mhWToolErrors += recencyWeight(errorTs, now);
        }
      }
    }
    if (sessionMatchedModel) mhSessions++;

    const proj = projectMap.get(s.project) ?? {
      name: s.project,
      cwd: s.cwd,
      sessions: 0,
      turns: 0,
      tokens: 0,
    };
    proj.sessions++;
    proj.turns += s.assistantTurns;
    proj.tokens += s.totalTokens;
    if (!proj.cwd && s.cwd) proj.cwd = s.cwd;
    projectMap.set(s.project, proj);
  }

  const topModels = [...modelMap.values()].sort((a, b) => b.tokens - a.tokens || b.count - a.count);
  const topProjects = [...projectMap.values()].sort((a, b) => b.tokens - a.tokens || b.sessions - a.sessions);

  const promptTokens = inputTokens + cacheReadTokens + cacheWriteTokens;
  const cacheHitRate = promptTokens > 0 ? (cacheReadTokens / promptTokens) * 100 : 0;
  const toolSuccessRate =
    toolCallsTotal > 0 ? Math.max(0, ((toolCallsTotal - toolErrorsTotal) / toolCallsTotal) * 100) : 100;

  const avgTurnMs = durationSamples > 0 ? generationMs / durationSamples : 0;
  allTurnDurations.sort((a, b) => a - b);
  const medianTurnMs = pickPercentile(allTurnDurations, 0.5);
  const p95TurnMs = pickPercentile(allTurnDurations, 0.95);
  const maxTurnMs = allTurnDurations.length > 0 ? allTurnDurations[allTurnDurations.length - 1] : 0;

  let modelHealth: ModelHealth | null = null;
  if (options.modelFilter && mhMatched) {
    mhDurations.sort((a, b) => a - b);
    const mhPrompt = mhInput + mhCacheRead + mhCacheWrite;
    const weightedPrompt = mhWInput + mhWCacheRead + mhWCacheWrite;
    const mhCacheHitRate =
      weightedPrompt > 0
        ? (mhWCacheRead / weightedPrompt) * 100
        : mhPrompt > 0
          ? (mhCacheRead / mhPrompt) * 100
          : 0;
    const hasWeightedDurations = mhWeightedDurations.length > 0;
    const mhToolSuccessRate =
      mhWToolCalls > 0
        ? Math.max(0, ((mhWToolCalls - mhWToolErrors) / mhWToolCalls) * 100)
        : mhTools > 0
          ? Math.max(0, ((mhTools - mhToolErrors) / mhTools) * 100)
          : 100;
    modelHealth = {
      modelName: options.modelFilter,
      sessions: mhSessions,
      turns: mhTurns,
      inputTokens: mhInput,
      outputTokens: mhOutput,
      cacheReadTokens: mhCacheRead,
      cacheWriteTokens: mhCacheWrite,
      totalTokens: mhTotal,
      cacheHitRate: mhCacheHitRate,
      generationMs: mhGenMs,
      avgTurnMs:
        mhWDuration > 0 ? mhWGenMs / mhWDuration : mhDurationSamples > 0 ? mhGenMs / mhDurationSamples : 0,
      medianTurnMs: hasWeightedDurations
        ? weightedPercentile(mhWeightedDurations, 0.5)
        : pickPercentile(mhDurations, 0.5),
      p95TurnMs: hasWeightedDurations
        ? weightedPercentile(mhWeightedDurations, 0.95)
        : pickPercentile(mhDurations, 0.95),
      maxTurnMs: mhDurations.length > 0 ? mhDurations[mhDurations.length - 1] : 0,
      avgTps:
        mhWGenMs > 0 ? mhWTimedOutput / (mhWGenMs / 1000) : mhGenMs > 0 ? mhOutput / (mhGenMs / 1000) : 0,
      toolCallsTotal: mhTools,
      toolErrorsTotal: mhToolErrors,
      toolSuccessRate: mhToolSuccessRate,
      compactions: mhCompactions,
    };
  }

  return {
    scopeLabel,
    year: targetYear,
    availableYears: snapshot.availableYears,
    scanMs: snapshot.scanMs,
    totalFilesScanned: snapshot.totalFilesScanned,
    sessions: scoped.length,
    userMessages,
    assistantTurns,
    compactions,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    totalTokens,
    cacheHitRate,
    generationMs,
    avgTurnMs,
    medianTurnMs,
    p95TurnMs,
    maxTurnMs,
    toolCallsTotal,
    toolErrorsTotal,
    toolSuccessRate,
    topModels,
    topProjects,
    modelHealth,
  };
}

export async function analyzePiSessions(options: AnalyzeOptions = {}): Promise<WrappedStats> {
  const snapshot = await loadSessionDigests(options);
  return aggregateSessionDigests(snapshot, options);
}
