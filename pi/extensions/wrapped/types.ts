export interface RankedEntry {
  name: string;
  count: number;
  tokens: number;
  outputTokens: number;
  cost: number;
}

export interface ProjectEntry {
  name: string;
  cwd: string;
  sessions: number;
  turns: number;
  tokens: number;
  activeMs: number;
}

export interface ToolEntry {
  name: string;
  calls: number;
  errors: number;
}

export interface DayActivity {
  date: string; // YYYY-MM-DD (local time)
  sessions: number;
  turns: number;
  tokens: number;
}

export interface MarathonSession {
  id: string;
  title: string;
  project: string;
  date: string;
  turns: number;
  tokens: number;
  activeMs: number;
  compactions: number;
}

export interface Archetype {
  title: string;
  tagline: string;
  reasons: string[];
}

export interface SessionDigest {
  id: string;
  filePath: string;
  mtimeMs: number;
  size: number;
  year: number;
  date: string; // local YYYY-MM-DD
  firstTs: number;
  lastTs: number;
  activeMs: number;
  cwd: string;
  project: string;
  title: string;
  userMessages: number;
  assistantTurns: number;
  compactions: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cost: number;
  generationMs: number;
  durationSamples: number;
  thinkingBlocks: number;
  toolCallsTotal: number;
  toolErrorsTotal: number;
  models: Record<string, { turns: number; tokens: number; outputTokens: number; cost: number }>;
  thinkingLevels: Record<string, number>;
  tools: Record<string, number>;
  toolErrorsByName: Record<string, number>;
  hours: number[]; // length 24, assistant turns per local hour
  weekdays: number[]; // length 7 (0=Sun..6=Sat), assistant turns
  months: number[]; // length 12 (0=Jan..11=Dec), tokens
  monthSessions: number[]; // length 12
}

export interface WrappedStats {
  scopeLabel: string; // e.g. "2026" or "All Time"
  year: number | null;
  availableYears: number[];
  firstDate: string | null;
  lastDate: string | null;
  scanMs: number;
  totalFilesScanned: number;
  sessions: number;
  activeDays: number;
  userMessages: number;
  assistantTurns: number;
  compactions: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cacheHitRate: number; // 0..100
  totalCost: number;
  activeMs: number;
  generationMs: number;
  avgTurnMs: number;
  thinkingBlocks: number;
  toolCallsTotal: number;
  toolErrorsTotal: number;
  toolSuccessRate: number; // 0..100
  topModels: RankedEntry[];
  topProjects: ProjectEntry[];
  topTools: ToolEntry[];
  thinkingLevels: Array<{ level: string; count: number }>;
  hourlyActivity: number[]; // 24 local hours
  weekdayActivity: number[]; // 7 days (0=Sun..6=Sat)
  monthlyTokens: number[]; // 12 months
  monthlySessions: number[]; // 12 months
  dailyActivity: Record<string, DayActivity>;
  peakHour: number;
  peakDay: DayActivity | null;
  longestStreak: number;
  longestStreakRange: [string, string] | null;
  marathonSession: MarathonSession | null;
  recentTitles: string[];
  archetype: Archetype;
}
