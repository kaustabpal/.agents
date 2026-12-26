import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type { Prompt, WrappedStats } from "./types.js";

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

// Keep excerpts in this Pi process only. Never write a second history file.
const cache = new Map<string, { mtimeMs: number; size: number; prompts: Prompt[] }>();

export function clean(text: string): string {
  return text.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
}

function excerpt(raw: string): string {
  // Skip code, pasted logs, template expansions and obvious credentials.
  if (/^\s*(?:<|\x60\x60\x60|\{|\/\w)|\b(?:password|secret|api[_ -]?key|authorization|bearer|access.token|private.key)\b|[\w-]{32,}/i.test(raw)) return "";
  return clean(raw.split(/\x60\x60\x60|\n\s*\n/)[0]
    .replace(/https?:\/\/\S+|\S+@\S+|(?:^|\s)[~/.]*\/\S+|\x60[^\x60]*\x60/g, " … ")).slice(0, 240);
}

async function readSession(file: string): Promise<Prompt[]> {
  const prompts: Prompt[] = [];
  let cwd = "", title = "", session = file;
  const stream = createReadStream(file, { encoding: "utf8" });
  try {
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      if (!line || line.includes('"role":"toolResult"') || line.startsWith('{"type":"custom"')) continue;
      let entry;
      try { entry = JSON.parse(line); } catch { continue; }
      if (entry?.type === "session") {
        if (typeof entry.cwd === "string") cwd = entry.cwd;
        if (typeof entry.id === "string" && entry.id) session = entry.id;
      }
      if (entry?.type === "session_info" && typeof entry.name === "string") title = excerpt(entry.name).slice(0, 80);
      if (entry?.type !== "message") continue;
      const msg = entry.message;
      const previous = prompts.at(-1);
      if (msg?.role === "assistant" && previous && Array.isArray(msg.content)) {
        previous.calls += msg.content.filter((b: any) => b?.type === "toolCall").length;
      }
      if (msg?.role !== "user") continue;
      const ts = parseTimestamp(msg.timestamp) ?? parseTimestamp(entry.timestamp);
      if (!ts || !Number.isFinite(new Date(ts).getTime())) continue;
      const raw = extractUserText(msg.content).trim();
      prompts.push({
        ts, session, project: clean(deriveProjectName(cwd, file)), title: "",
        date: localDateKey(ts), text: excerpt(raw), words: raw ? raw.split(/\s+/).length : 0,
        calls: 0, followUp: !!previous,
      });
    }
  } catch { return []; }
  for (const prompt of prompts) prompt.title = title;
  return prompts;
}

interface AnalyzeOptions {
  sessionsDir?: string;
  year?: number | null;
  windowDays?: number;
  fresh?: boolean;
}

export async function analyzePiSessions(options: AnalyzeOptions = {}): Promise<WrappedStats> {
  const root = options.sessionsDir ?? process.env.PI_CODING_AGENT_SESSION_DIR ??
    join(process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"), "sessions");
  const files = collectJsonlFiles(root.replace(/^~(?=\/|$)/, homedir()));
  const paths = new Set(files.map(f => f.filePath));
  for (const path of cache.keys()) if (!paths.has(path)) cache.delete(path);
  const year = options.windowDays ? null : options.year === undefined ? new Date().getFullYear() : options.year;
  const since = options.windowDays ? Date.now() - options.windowDays * 86400000 : 0;
  const years = new Set<number>();
  const prompts: Prompt[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < files.length; i += 10) {
    const batch = await Promise.all(files.slice(i, i + 10).map(async ({ filePath, mtimeMs, size }) => {
      const hit = cache.get(filePath);
      if (!options.fresh && hit?.mtimeMs === mtimeMs && hit.size === size) return hit.prompts;
      const items = await readSession(filePath);
      cache.set(filePath, { mtimeMs, size, prompts: items });
      return items;
    }));
    for (const items of batch) {
      if (!items.length || seen.has(items[0].session)) continue;
      seen.add(items[0].session);
      for (const p of items) {
        const y = new Date(p.ts).getFullYear();
        years.add(y);
        if (p.ts >= since && (year === null || year === y)) prompts.push(p);
      }
    }
  }
  prompts.sort((a, b) => a.ts - b.ts);
  const dates = [...new Set(prompts.map(p => p.date))];
  return {
    year, prompts,
    scopeLabel: options.windowDays ? `Last ${options.windowDays} Days` : year === null ? "All Time" : String(year),
    availableYears: [...years].sort((a, b) => b - a),
    activeDays: dates.length, longestStreak: computeLongestStreak(dates).length,
    sessions: new Set(prompts.map(p => p.session)).size,
  };
}
