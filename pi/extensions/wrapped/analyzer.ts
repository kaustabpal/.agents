import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, open, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import type {
  CachedPrompt,
  CachedSession,
  ModelUsage,
  ProjectSummary,
  Prompt,
  SessionMetadataSummary,
  TokenUsage,
  WrappedStats,
} from "./types.js";

export const CACHE_VERSION = 1;

const CHUNK_SIZE = 256 * 1024;
const HEADER_PEEK_BYTES = 384;
const TAIL_PEEK_BYTES = 1536;
const MAX_ASSIST_FAST_PARSE_FALLBACK = 4096;

const BUF_ROLE_TOOL = Buffer.from('"role":"toolResult"');
const BUF_ROLE_TOOL_SP = Buffer.from('"role": "toolResult"');
const BUF_ROLE_SYSTEM = Buffer.from('"role":"system"');
const BUF_ROLE_SYSTEM_SP = Buffer.from('"role": "system"');
const BUF_ROLE_USER = Buffer.from('"role":"user"');
const BUF_ROLE_USER_SP = Buffer.from('"role": "user"');
const BUF_ROLE_ASST = Buffer.from('"role":"assistant"');
const BUF_ROLE_ASST_SP = Buffer.from('"role": "assistant"');
const BUF_TYPE_SESSION = Buffer.from('"type":"session"');
const BUF_TYPE_SESSION_SP = Buffer.from('"type": "session"');
const BUF_TYPE_INFO = Buffer.from('"type":"session_info"');
const BUF_TYPE_INFO_SP = Buffer.from('"type": "session_info"');
const BUF_TYPE_COMPACT = Buffer.from('"type":"compaction"');
const BUF_TYPE_COMPACT_SP = Buffer.from('"type": "compaction"');
const BUF_TYPE_CUSTOM = Buffer.from('{"type":"custom"');
const BUF_TYPE_CTX_EDIT = Buffer.from('{"type":"context_edit"');
const BUF_TYPE_MODEL_CHG = Buffer.from('{"type":"model_change"');
const BUF_TYPE_THINK_CHG = Buffer.from('{"type":"thinking_level_change"');
const BUF_TOOL_CALL = Buffer.from('"type":"toolCall"');
const BUF_TOOL_CALL_SP = Buffer.from('"type": "toolCall"');
const BUF_IS_ERROR = Buffer.from('"isError":true');
const BUF_IS_ERROR_SP = Buffer.from('"isError": true');

interface CacheFilePayload {
  version: number;
  sessionsDir: string;
  entries: Record<string, CachedSession>;
}

function localDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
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
    let entries;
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
  out.sort((a, b) => a.filePath.localeCompare(b.filePath));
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

function extractUserText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b: any) => b?.type === "text" && typeof b.text === "string")
    .map((b: any) => b.text)
    .join(" ");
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

export function clean(text: string): string {
  return text.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
}

export function excerpt(raw: string): string {
  // Skip code, pasted logs, template expansions and obvious credentials.
  if (/^\s*(?:<|\x60\x60\x60|\{|\/\w)|\b(?:password|secret|api[_ -]?key|authorization|bearer|access.token|private.key)\b|[\w-]{32,}/i.test(raw)) return "";
  return clean(raw.split(/\x60\x60\x60|\n\s*\n/)[0]
    .replace(/https?:\/\/\S+|\S+@\S+|(?:^|\s)[~/.]*\/\S+|\x60[^\x60]*\x60/g, " … ")).slice(0, 240);
}

function bufHas(haystack: Buffer, a: Buffer, b: Buffer): boolean {
  return haystack.includes(a) || haystack.includes(b);
}

function hasUnescapedIsError(buf: Buffer): boolean {
  for (const needle of [BUF_IS_ERROR, BUF_IS_ERROR_SP]) {
    let idx = 0;
    while ((idx = buf.indexOf(needle, idx)) !== -1) {
      let prev = idx - 1;
      while (prev >= 0 && (buf[prev] === 0x20 || buf[prev] === 0x09)) prev--;
      if (prev >= 0 && (buf[prev] === 0x7b /* { */ || buf[prev] === 0x2c /* , */)) {
        return true;
      }
      idx += needle.length;
    }
  }
  return false;
}

function countToolCallsInBuffer(line: Buffer): number {
  let count = 0;
  for (const needle of [BUF_TOOL_CALL, BUF_TOOL_CALL_SP]) {
    let idx = 0;
    while ((idx = line.indexOf(needle, idx)) !== -1) {
      // Only count unescaped JSON keys (preceded by '{', ',', or whitespace after them),
      // never escaped quotes inside string literals like code snippets.
      let prev = idx - 1;
      while (prev >= 0 && (line[prev] === 0x20 || line[prev] === 0x09)) prev--;
      if (prev >= 0 && (line[prev] === 0x7b /* { */ || line[prev] === 0x2c /* , */)) {
        count++;
      }
      idx += needle.length;
    }
  }
  return count;
}

interface AssistantMeta {
  toolCalls: number;
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
  durationMs: number;
  ts: number | null;
}

function extractJsonObject(str: string, keyPattern: string): any | null {
  const keyIdx = str.lastIndexOf(keyPattern);
  if (keyIdx === -1) return null;
  const start = str.indexOf("{", keyIdx + keyPattern.length - 1);
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === 92) escaped = true;
      else if (ch === 34) inStr = false;
      continue;
    }
    if (ch === 34) { inStr = true; continue; }
    if (ch === 123) depth++;
    else if (ch === 125) {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(str.slice(start, i + 1)); } catch { return null; }
      }
    }
  }
  return null;
}

function parseAssistantFast(line: Buffer): AssistantMeta | null {
  // For small assistant lines, full JSON.parse is already microseconds and exact.
  if (line.length <= MAX_ASSIST_FAST_PARSE_FALLBACK) {
    let obj: any;
    try { obj = JSON.parse(line.toString("utf8")); } catch { return null; }
    if (obj?.type !== "message" || obj.message?.role !== "assistant") return null;
    const msg = obj.message;
    const usage = msg.usage ?? {};
    const inp = Number(usage.input) || 0;
    const out = Number(usage.output) || 0;
    const cr = Number(usage.cacheRead) || 0;
    const cw = Number(usage.cacheWrite) || 0;
    const total = Number(usage.totalTokens) || (inp + out + cr + cw);
    const toolCalls = Array.isArray(msg.content)
      ? msg.content.filter((b: any) => b?.type === "toolCall").length
      : 0;
    const dur = typeof msg.durationMs === "number" && Number.isFinite(msg.durationMs) && msg.durationMs > 0 && msg.durationMs < 3_600_000
      ? msg.durationMs : 0;
    return {
      toolCalls,
      model: typeof msg.model === "string" && msg.model ? msg.model : "unknown",
      input: inp,
      output: out,
      cacheRead: cr,
      cacheWrite: cw,
      total,
      durationMs: dur,
      ts: parseTimestamp(msg.timestamp) ?? parseTimestamp(obj.timestamp),
    };
  }

  // Large assistant line: extract tail metadata without decoding/parsing megabytes of content.
  const tailStart = Math.max(0, line.length - TAIL_PEEK_BYTES);
  const tail = line.subarray(tailStart).toString("utf8");
  const usageObj = extractJsonObject(tail, '"usage":');
  const modelMatch = tail.match(/"model"\s*:\s*"([^"]+)"/);

  // If the tail doesn't match Pi's standard layout (e.g. non-standard key order), fall back safely.
  if (!usageObj && !modelMatch && !tail.includes('"stopReason"')) {
    let obj: any;
    try { obj = JSON.parse(line.toString("utf8")); } catch { return null; }
    if (obj?.type !== "message" || obj.message?.role !== "assistant") return null;
    const msg = obj.message;
    const usage = msg.usage ?? {};
    const inp = Number(usage.input) || 0;
    const out = Number(usage.output) || 0;
    const cr = Number(usage.cacheRead) || 0;
    const cw = Number(usage.cacheWrite) || 0;
    const total = Number(usage.totalTokens) || (inp + out + cr + cw);
    const toolCalls = Array.isArray(msg.content)
      ? msg.content.filter((b: any) => b?.type === "toolCall").length
      : 0;
    const dur = typeof msg.durationMs === "number" && Number.isFinite(msg.durationMs) && msg.durationMs > 0 && msg.durationMs < 3_600_000
      ? msg.durationMs : 0;
    return {
      toolCalls,
      model: typeof msg.model === "string" && msg.model ? msg.model : "unknown",
      input: inp,
      output: out,
      cacheRead: cr,
      cacheWrite: cw,
      total,
      durationMs: dur,
      ts: parseTimestamp(msg.timestamp) ?? parseTimestamp(obj.timestamp),
    };
  }

  const inp = Number(usageObj?.input) || 0;
  const out = Number(usageObj?.output) || 0;
  const cr = Number(usageObj?.cacheRead) || 0;
  const cw = Number(usageObj?.cacheWrite) || 0;
  const total = Number(usageObj?.totalTokens) || (inp + out + cr + cw);
  const durMatch = tail.match(/"durationMs"\s*:\s*(\d+(?:\.\d+)?)/);
  const rawDur = durMatch ? Number(durMatch[1]) : 0;
  const durationMs = Number.isFinite(rawDur) && rawDur > 0 && rawDur < 3_600_000 ? rawDur : 0;
  const tsMatch = tail.match(/"timestamp"\s*:\s*(\d+|"[^"]+")/);
  let ts: number | null = null;
  if (tsMatch) {
    ts = parseTimestamp(tsMatch[1].startsWith('"') ? tsMatch[1].slice(1, -1) : Number(tsMatch[1]));
  }
  return {
    toolCalls: countToolCallsInBuffer(line),
    model: modelMatch ? modelMatch[1] : "unknown",
    input: inp,
    output: out,
    cacheRead: cr,
    cacheWrite: cw,
    total,
    durationMs,
    ts,
  };
}

type LineKind = "skip" | "toolResult" | "user" | "assistant" | "meta";

function classifyLineHead(head: Buffer): LineKind {
  if (head.length === 0) return "skip";
  if (head.includes(BUF_TYPE_CUSTOM) || head.includes(BUF_TYPE_CTX_EDIT) ||
      head.includes(BUF_TYPE_MODEL_CHG) || head.includes(BUF_TYPE_THINK_CHG)) {
    return "skip";
  }
  if (bufHas(head, BUF_ROLE_TOOL, BUF_ROLE_TOOL_SP)) return "toolResult";
  if (bufHas(head, BUF_ROLE_SYSTEM, BUF_ROLE_SYSTEM_SP)) return "skip";
  if (bufHas(head, BUF_ROLE_USER, BUF_ROLE_USER_SP)) return "user";
  if (bufHas(head, BUF_ROLE_ASST, BUF_ROLE_ASST_SP)) return "assistant";
  if (bufHas(head, BUF_TYPE_SESSION, BUF_TYPE_SESSION_SP) ||
      bufHas(head, BUF_TYPE_INFO, BUF_TYPE_INFO_SP) ||
      bufHas(head, BUF_TYPE_COMPACT, BUF_TYPE_COMPACT_SP)) {
    return "meta";
  }
  // Short unknown lines (e.g. unusual field ordering) fall through to meta for safety.
  return head.length < HEADER_PEEK_BYTES ? "meta" : "skip";
}

/**
 * Fast streaming raw-Buffer scanner for a single Pi session JSONL file.
 * Avoids UTF-8 decoding and JSON.parse on toolResult, system, and custom lines
 * while extracting scrubbed user prompts and lightweight session metadata.
 */
export async function parseSessionFile(filePath: string, mtimeMs: number, size: number): Promise<CachedSession | null> {
  const prompts: CachedPrompt[] = [];
  let cwd = "";
  let title = "";
  let id = filePath;
  let firstTs = Number.POSITIVE_INFINITY;
  let lastTs = 0;
  let assistantTurns = 0;
  let toolCalls = 0;
  let toolErrors = 0;
  let compactions = 0;
  let generationMs = 0;
  const tokens: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  const models: Record<string, { turns: number; tokens: number; outputTokens: number }> = {};

  const recordTs = (ts: number | null) => {
    if (!ts || !Number.isFinite(new Date(ts).getTime())) return;
    if (ts < firstTs) firstTs = ts;
    if (ts > lastTs) lastTs = ts;
  };

  const handleAssistantLine = (line: Buffer) => {
    const meta = parseAssistantFast(line);
    if (!meta) return;
    assistantTurns++;
    toolCalls += meta.toolCalls;
    generationMs += meta.durationMs;
    tokens.input += meta.input;
    tokens.output += meta.output;
    tokens.cacheRead += meta.cacheRead;
    tokens.cacheWrite += meta.cacheWrite;
    tokens.total += meta.total;
    recordTs(meta.ts);

    const previous = prompts.at(-1);
    if (previous && meta.toolCalls > 0) previous.calls += meta.toolCalls;

    let m = models[meta.model];
    if (!m) {
      m = { turns: 0, tokens: 0, outputTokens: 0 };
      models[meta.model] = m;
    }
    m.turns++;
    m.tokens += meta.total;
    m.outputTokens += meta.output;
  };

  const handleParsedEntry = (entry: any) => {
    const type = entry?.type;
    if (type === "session") {
      if (typeof entry.cwd === "string") cwd = entry.cwd;
      if (typeof entry.id === "string" && entry.id) id = entry.id;
      recordTs(parseTimestamp(entry.timestamp));
      return;
    }
    if (type === "session_info") {
      if (typeof entry.name === "string") title = excerpt(entry.name).slice(0, 80);
      return;
    }
    if (type === "compaction") {
      compactions++;
      recordTs(parseTimestamp(entry.timestamp));
      return;
    }
    if (type !== "message" || !entry.message) return;
    const msg = entry.message;
    if (msg.role === "user") {
      const ts = parseTimestamp(msg.timestamp) ?? parseTimestamp(entry.timestamp);
      if (!ts || !Number.isFinite(new Date(ts).getTime())) return;
      recordTs(ts);
      const raw = extractUserText(msg.content).trim();
      prompts.push({
        ts,
        text: excerpt(raw),
        words: raw ? raw.split(/\s+/).length : 0,
        calls: 0,
        followUp: prompts.length > 0,
      });
    } else if (msg.role === "assistant") {
      const usage = msg.usage ?? {};
      const inp = Number(usage.input) || 0;
      const out = Number(usage.output) || 0;
      const cr = Number(usage.cacheRead) || 0;
      const cw = Number(usage.cacheWrite) || 0;
      const tot = Number(usage.totalTokens) || (inp + out + cr + cw);
      const calls = Array.isArray(msg.content) ? msg.content.filter((b: any) => b?.type === "toolCall").length : 0;
      const dur = typeof msg.durationMs === "number" && Number.isFinite(msg.durationMs) && msg.durationMs > 0 && msg.durationMs < 3_600_000
        ? msg.durationMs : 0;
      const model = typeof msg.model === "string" && msg.model ? msg.model : "unknown";
      assistantTurns++;
      toolCalls += calls;
      generationMs += dur;
      tokens.input += inp;
      tokens.output += out;
      tokens.cacheRead += cr;
      tokens.cacheWrite += cw;
      tokens.total += tot;
      recordTs(parseTimestamp(msg.timestamp) ?? parseTimestamp(entry.timestamp));
      const previous = prompts.at(-1);
      if (previous && calls > 0) previous.calls += calls;
      let m = models[model];
      if (!m) {
        m = { turns: 0, tokens: 0, outputTokens: 0 };
        models[model] = m;
      }
      m.turns++;
      m.tokens += tot;
      m.outputTokens += out;
    } else if (msg.role === "toolResult" && msg.isError === true) {
      toolErrors++;
    }
  };

  const processLine = (line: Buffer) => {
    if (line.length === 0) return;
    // Strip trailing \r if CRLF
    const end = line[line.length - 1] === 0x0d ? line.length - 1 : line.length;
    if (end === 0) return;
    const trimmed = end === line.length ? line : line.subarray(0, end);
    const head = trimmed.subarray(0, Math.min(trimmed.length, HEADER_PEEK_BYTES));
    const kind = classifyLineHead(head);
    if (kind === "skip") return;
    if (kind === "toolResult") {
      if (hasUnescapedIsError(trimmed)) toolErrors++;
      return;
    }
    if (kind === "assistant") {
      handleAssistantLine(trimmed);
      return;
    }
    let entry: any;
    try { entry = JSON.parse(trimmed.toString("utf8")); } catch { return; }
    handleParsedEntry(entry);
  };

  let fh;
  try {
    fh = await open(filePath, "r");
  } catch {
    return null;
  }

  try {
    const readSize = Math.min(CHUNK_SIZE, Math.max(4096, size));
    const buf = Buffer.allocUnsafe(readSize);
    let carry = Buffer.alloc(0);
    let discardMode: "none" | "skip" | "toolResult" = "none";
    let discardTail = Buffer.alloc(0);
    let discardToolError = false;
    let pos = 0;

    while (true) {
      const { bytesRead } = await fh.read(buf, 0, readSize, pos);
      if (bytesRead === 0) break;
      pos += bytesRead;
      const chunk = buf.subarray(0, bytesRead);
      let start = 0;

      if (discardMode !== "none") {
        const nl = chunk.indexOf(0x0a);
        if (nl === -1) {
          if (discardMode === "toolResult" && !discardToolError) {
            const combined = discardTail.length ? Buffer.concat([discardTail, chunk]) : chunk;
            if (hasUnescapedIsError(combined)) discardToolError = true;
            else discardTail = Buffer.from(combined.subarray(Math.max(0, combined.length - 32)));
          }
          continue;
        }
        if (discardMode === "toolResult") {
          if (!discardToolError) {
            const tailSlice = chunk.subarray(0, nl);
            const combined = discardTail.length ? Buffer.concat([discardTail, tailSlice]) : tailSlice;
            if (hasUnescapedIsError(combined)) discardToolError = true;
          }
          if (discardToolError) toolErrors++;
          discardTail = Buffer.alloc(0);
          discardToolError = false;
        }
        discardMode = "none";
        start = nl + 1;
      }

      const view = carry.length > 0 ? Buffer.concat([carry, chunk.subarray(start)]) : chunk.subarray(start);
      carry = Buffer.alloc(0);
      let lineStart = 0;

      while (lineStart < view.length) {
        const nl = view.indexOf(0x0a, lineStart);
        if (nl === -1) {
          const rem = view.subarray(lineStart);
          if (rem.length >= HEADER_PEEK_BYTES) {
            const kind = classifyLineHead(rem.subarray(0, HEADER_PEEK_BYTES));
            if (kind === "skip") {
              discardMode = "skip";
              break;
            }
            if (kind === "toolResult") {
              discardMode = "toolResult";
              discardToolError = hasUnescapedIsError(rem);
              discardTail = discardToolError ? Buffer.alloc(0) : Buffer.from(rem.subarray(Math.max(0, rem.length - 32)));
              break;
            }
          }
          carry = Buffer.from(rem);
          break;
        }
        processLine(view.subarray(lineStart, nl));
        lineStart = nl + 1;
      }
    }

    if (discardMode === "toolResult") {
      if (discardToolError || (discardTail.length > 0 && hasUnescapedIsError(discardTail))) toolErrors++;
    } else if (carry.length > 0) {
      processLine(carry);
    }
  } catch {
    return null;
  } finally {
    await fh.close().catch(() => {});
  }

  if (prompts.length === 0) return null;

  if (!Number.isFinite(firstTs)) firstTs = prompts[0].ts;
  if (lastTs === 0) lastTs = prompts.at(-1)!.ts;

  const yearSet = new Set<number>();
  for (const p of prompts) yearSet.add(new Date(p.ts).getFullYear());

  return {
    id,
    filePath,
    mtimeMs,
    size,
    project: clean(deriveProjectName(cwd, filePath)),
    title,
    firstTs,
    lastTs,
    years: [...yearSet].sort((a, b) => a - b),
    assistantTurns,
    toolCalls,
    toolErrors,
    compactions,
    generationMs,
    tokens,
    models,
    prompts,
  };
}

// In-process cache keyed by resolved sessionsDir so repeated /wrapped calls don't re-read disk cache.
const memoryCaches = new Map<string, Record<string, CachedSession>>();

export interface AgentDirOptions {
  home?: string;
  env?: NodeJS.ProcessEnv;
  argv?: string[];
  execPath?: string;
  moduleUrl?: string;
}

/**
 * Resolves the active agent state directory for both Pi (~/.pi/agent)
 * and Oh My Pi (~/.omp/agent), respecting PI_CODING_AGENT_DIR, OMP_CONFIG_DIR,
 * and PI_CONFIG_DIR overrides.
 */
export function resolveAgentDir(opts: AgentDirOptions = {}): string {
  const home = opts.home ?? homedir();
  const env = opts.env ?? process.env;
  const argv = opts.argv ?? process.argv;
  const execPath = opts.execPath ?? process.execPath;
  const moduleUrl = opts.moduleUrl ?? import.meta.url;

  const expand = (p: string) => p.replace(/^~(?=\/|$)/, home);

  if (env.PI_CODING_AGENT_DIR?.trim()) {
    return expand(env.PI_CODING_AGENT_DIR.trim());
  }
  if (env.OMP_CONFIG_DIR?.trim()) {
    const base = expand(env.OMP_CONFIG_DIR.trim());
    const nested = join(base, "agent");
    return existsSync(nested) ? nested : base;
  }
  if (env.PI_CONFIG_DIR?.trim()) {
    const raw = expand(env.PI_CONFIG_DIR.trim());
    const base = raw.startsWith("/") || /^[A-Za-z]:[\\/]/.test(raw) ? raw : join(home, raw);
    const nested = join(base, "agent");
    return existsSync(nested) ? nested : base;
  }

  const piAgent = join(home, ".pi", "agent");
  const ompAgent = join(home, ".omp", "agent");
  const ompBinRe = /(?:^|[\\/])omp(?:[-.]|$)|oh-my-pi/i;
  const runningInOmp =
    Boolean(env.OMP_SESSION_ID) ||
    moduleUrl.includes("/.omp/") ||
    moduleUrl.includes("\\.omp\\") ||
    ompBinRe.test(execPath) ||
    argv.some(a => ompBinRe.test(a));

  if (runningInOmp) {
    if (existsSync(join(ompAgent, "sessions")) || existsSync(ompAgent) || !existsSync(join(piAgent, "sessions"))) {
      return ompAgent;
    }
    return piAgent;
  }

  if (existsSync(join(piAgent, "sessions"))) return piAgent;
  if (existsSync(join(ompAgent, "sessions"))) return ompAgent;
  return piAgent;
}

function defaultAgentDir(): string {
  return resolveAgentDir();
}

function defaultSessionsDir(): string {
  const raw = process.env.PI_CODING_AGENT_SESSION_DIR ?? join(defaultAgentDir(), "sessions");
  return raw.replace(/^~(?=\/|$)/, homedir());
}

export function resolveCachePath(options: Pick<AnalyzeOptions, "sessionsDir" | "cachePath"> = {}): string | null {
  if (options.cachePath === false) return null;
  if (typeof options.cachePath === "string") return options.cachePath.replace(/^~(?=\/|$)/, homedir());
  // Keep explicit custom sessionsDir (e.g. unit test temp dirs) in-memory unless cachePath is given.
  const defSessions = defaultSessionsDir();
  if (options.sessionsDir) {
    const resolved = options.sessionsDir.replace(/^~(?=\/|$)/, homedir());
    if (resolved !== defSessions) return null;
  }
  const agent = defaultAgentDir().replace(/^~(?=\/|$)/, homedir());
  const defaultStandard = join(agent, "sessions");
  if (defSessions === defaultStandard) {
    return join(agent, "tmp", "foil-cache.json");
  }
  const suffix = createHash("sha256").update(defSessions).digest("hex").slice(0, 8);
  return join(agent, "tmp", `foil-cache-${suffix}.json`);
}

function loadDiskCache(cachePath: string, sessionsDir: string): Record<string, CachedSession> {
  try {
    if (!existsSync(cachePath)) return {};
    const parsed = JSON.parse(readFileSync(cachePath, "utf8")) as CacheFilePayload;
    if (
      parsed?.version !== CACHE_VERSION ||
      parsed.sessionsDir !== sessionsDir ||
      typeof parsed.entries !== "object" ||
      parsed.entries === null
    ) {
      return {};
    }
    return parsed.entries;
  } catch {
    return {};
  }
}

async function saveDiskCache(cachePath: string, sessionsDir: string, entries: Record<string, CachedSession>): Promise<void> {
  const tmpPath = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
  const payload: CacheFilePayload = { version: CACHE_VERSION, sessionsDir, entries };
  try {
    await mkdir(dirname(cachePath), { recursive: true });
    await writeFile(tmpPath, JSON.stringify(payload), { encoding: "utf8", mode: 0o600 });
    await rename(tmpPath, cachePath);
  } catch {
    await rm(tmpPath, { force: true }).catch(() => {});
  }
}

export interface AnalyzeOptions {
  sessionsDir?: string;
  /** Override disk cache path, or pass `false` to disable disk caching. */
  cachePath?: string | false;
  year?: number | null;
  windowDays?: number;
  fresh?: boolean;
}

export interface CachedSnapshot {
  sessions: CachedSession[];
  availableYears: number[];
  scanMs: number;
  totalFiles: number;
  filesParsed: number;
  cacheHits: number;
  filesSkippedByScope: number;
  cachePath?: string;
}

function shouldSkipFileForScope(
  file: { filePath: string; mtimeMs: number },
  year: number | null,
  since: number,
): boolean {
  if (since > 0) {
    return file.mtimeMs < since;
  }
  if (year !== null) {
    // 1-day timezone buffer before Jan 1 of target year.
    const yearStartMs = new Date(year, 0, 1).getTime() - 86_400_000;
    if (file.mtimeMs < yearStartMs) return true;
    const match = basename(file.filePath).match(/^(20\d{2})-/);
    if (match && Number(match[1]) > year) return true;
  }
  return false;
}

/**
 * Incrementally scan Pi session JSONL files using the persistent local cache.
 * Stores only scrubbed user prompt excerpts and lightweight session metadata.
 */
export async function loadWrappedSnapshot(options: AnalyzeOptions = {}): Promise<CachedSnapshot> {
  const startMs = performance.now();
  const root = (options.sessionsDir ?? defaultSessionsDir()).replace(/^~(?=\/|$)/, homedir());
  const cachePath = resolveCachePath(options);
  const memKey = `${root}::${cachePath ?? "mem"}`;

  const year = options.windowDays ? null : options.year === undefined ? new Date().getFullYear() : options.year;
  const since = options.windowDays ? Date.now() - options.windowDays * 86_400_000 : 0;

  let existingCache: Record<string, CachedSession>;
  if (options.fresh) {
    existingCache = {};
  } else if (memoryCaches.has(memKey)) {
    existingCache = memoryCaches.get(memKey)!;
  } else if (cachePath) {
    existingCache = loadDiskCache(cachePath, root);
  } else {
    existingCache = {};
  }

  const files = collectJsonlFiles(root);
  const currentPaths = new Set(files.map(f => f.filePath));
  const nextCache: Record<string, CachedSession> = {};
  const years = new Set<number>();

  let dirty = Boolean(options.fresh);
  let cacheHits = 0;
  let filesParsed = 0;
  let filesSkippedByScope = 0;

  const toParse: Array<{ filePath: string; mtimeMs: number; size: number }> = [];

  for (const file of files) {
    const cached = existingCache[file.filePath];
    if (cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size) {
      nextCache[file.filePath] = cached;
      cacheHits++;
      for (const y of cached.years) years.add(y);
      continue;
    }

    if (shouldSkipFileForScope(file, year, since)) {
      filesSkippedByScope++;
      years.add(inferYearFromFile(file.filePath, file.mtimeMs));
      if (cached) {
        nextCache[file.filePath] = cached;
        for (const y of cached.years) years.add(y);
      }
      continue;
    }

    toParse.push(file);
  }

  const BATCH = 16;
  for (let i = 0; i < toParse.length; i += BATCH) {
    const slice = toParse.slice(i, i + BATCH);
    const parsed = await Promise.all(
      slice.map(async ({ filePath, mtimeMs, size }) => {
        filesParsed++;
        dirty = true;
        return parseSessionFile(filePath, mtimeMs, size);
      }),
    );
    for (const session of parsed) {
      if (session) {
        nextCache[session.filePath] = session;
        for (const y of session.years) years.add(y);
      }
    }
  }

  // Detect deleted files that need pruning from the cache.
  if (!dirty) {
    for (const key of Object.keys(existingCache)) {
      if (!currentPaths.has(key)) {
        dirty = true;
        break;
      }
    }
  }

  memoryCaches.set(memKey, nextCache);
  if (dirty && cachePath) {
    await saveDiskCache(cachePath, root, nextCache);
  }

  const sessions = Object.values(nextCache).sort((a, b) => a.filePath.localeCompare(b.filePath));
  return {
    sessions,
    availableYears: [...years].sort((a, b) => b - a),
    scanMs: Math.round(performance.now() - startMs),
    totalFiles: files.length,
    filesParsed,
    cacheHits,
    filesSkippedByScope,
    cachePath: cachePath ?? undefined,
  };
}

/**
 * Pure, in-memory aggregation from a loaded CachedSnapshot into WrappedStats.
 */
export function aggregateWrappedSnapshot(
  snapshot: CachedSnapshot,
  options: Pick<AnalyzeOptions, "year" | "windowDays"> = {},
): WrappedStats {
  const year = options.windowDays ? null : options.year === undefined ? new Date().getFullYear() : options.year;
  const since = options.windowDays ? Date.now() - options.windowDays * 86_400_000 : 0;

  const prompts: Prompt[] = [];
  const seenIds = new Set<string>();
  const hourHistogram = new Array<number>(24).fill(0);
  const weekdayHistogram = new Array<number>(7).fill(0);
  const modelMap = new Map<string, ModelUsage>();
  const projectMap = new Map<string, ProjectSummary>();

  let assistantTurns = 0;
  let toolCalls = 0;
  let toolErrors = 0;
  let compactions = 0;
  let generationMs = 0;
  const tokens: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };

  for (const s of snapshot.sessions) {
    if (!s.prompts.length || seenIds.has(s.id)) continue;
    seenIds.add(s.id);

    let matchedInSession = 0;
    let sessionCallsInScope = 0;
    for (const p of s.prompts) {
      const d = new Date(p.ts);
      const y = d.getFullYear();
      if (p.ts >= since && (year === null || year === y)) {
        matchedInSession++;
        sessionCallsInScope += p.calls;
        hourHistogram[d.getHours()]++;
        weekdayHistogram[d.getDay()]++;
        prompts.push({
          ts: p.ts,
          date: localDateKey(p.ts),
          session: s.id,
          project: s.project,
          title: s.title,
          text: p.text,
          words: p.words,
          calls: p.calls,
          followUp: p.followUp,
        });
      }
    }

    if (matchedInSession === 0) continue;

    assistantTurns += s.assistantTurns;
    toolCalls += s.toolCalls;
    toolErrors += s.toolErrors;
    compactions += s.compactions;
    generationMs += s.generationMs;
    tokens.input += s.tokens.input;
    tokens.output += s.tokens.output;
    tokens.cacheRead += s.tokens.cacheRead;
    tokens.cacheWrite += s.tokens.cacheWrite;
    tokens.total += s.tokens.total;

    for (const [name, m] of Object.entries(s.models)) {
      const cur = modelMap.get(name) ?? { name, turns: 0, tokens: 0, outputTokens: 0 };
      cur.turns += m.turns;
      cur.tokens += m.tokens;
      cur.outputTokens += m.outputTokens;
      modelMap.set(name, cur);
    }

    const proj = projectMap.get(s.project) ?? {
      name: s.project,
      sessions: 0,
      prompts: 0,
      toolCalls: 0,
      tokens: 0,
    };
    proj.sessions++;
    proj.prompts += matchedInSession;
    proj.toolCalls += Math.max(sessionCallsInScope, s.toolCalls);
    proj.tokens += s.tokens.total;
    projectMap.set(s.project, proj);
  }

  prompts.sort((a, b) => a.ts - b.ts);
  const dates = [...new Set(prompts.map(p => p.date))];
  const streak = computeLongestStreak(dates);
  const topModels = [...modelMap.values()].sort((a, b) => b.tokens - a.tokens || b.turns - a.turns);
  const topProjects = [...projectMap.values()].sort((a, b) => b.prompts - a.prompts || b.sessions - a.sessions);
  const toolSuccessRate = toolCalls > 0
    ? Math.max(0, Math.round(((toolCalls - toolErrors) / toolCalls) * 1000) / 10)
    : 100;

  const metadata: SessionMetadataSummary = {
    assistantTurns,
    toolCalls,
    toolErrors,
    toolSuccessRate,
    compactions,
    generationMs,
    tokens,
    topModels,
    topProjects,
    hourHistogram,
    weekdayHistogram,
    longestStreakRange: streak.range,
  };

  return {
    year,
    prompts,
    scopeLabel: options.windowDays ? `Last ${options.windowDays} Days` : year === null ? "All Time" : String(year),
    availableYears: snapshot.availableYears,
    activeDays: dates.length,
    longestStreak: streak.length,
    sessions: new Set(prompts.map(p => p.session)).size,
    metadata,
    scan: {
      scanMs: snapshot.scanMs,
      totalFiles: snapshot.totalFiles,
      filesParsed: snapshot.filesParsed,
      cacheHits: snapshot.cacheHits,
      filesSkippedByScope: snapshot.filesSkippedByScope,
      cachePath: snapshot.cachePath,
    },
  };
}

export async function analyzePiSessions(options: AnalyzeOptions = {}): Promise<WrappedStats> {
  const snapshot = await loadWrappedSnapshot(options);
  return aggregateWrappedSnapshot(snapshot, options);
}
