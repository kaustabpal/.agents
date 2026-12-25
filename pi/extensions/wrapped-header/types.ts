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
  projects: string[];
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

export interface HabitSignals {
  avgPromptWords: number;
  longestPromptWords: number;
  questionRatio: number; // 0..100
  politenessCount: number;
  fixMentions: number;
  revertMentions: number;
  refactorMentions: number;
  weekendRatio: number; // 0..100
  lateNightRatio: number; // 0..100 (22:00..03:59)
  multiProjectDays: number;
  latestNightTime: string | null; // e.g. "2:47 AM"
  earliestMorningTime: string | null;
}

export interface SessionDigest {
  id: string;
  filePath: string;
  mtimeMs: number;
  size: number;
  year: number;
  date: string;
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
  turnDurations: number[];
  thinkingBlocks: number;
  toolCallsTotal: number;
  toolErrorsTotal: number;
  promptWordsTotal: number;
  longestPromptWords: number;
  questionPrompts: number;
  politenessCount: number;
  fixMentions: number;
  revertMentions: number;
  refactorMentions: number;
  lateNightMinute: number | null; // minutes past midnight (0..239 for 00:00..03:59, or 1320..1439 for 22:00..23:59)
  earlyMorningMinute: number | null; // 240..599 (04:00..09:59)
  models: Record<string, {
    turns: number;
    tokens: number;
    outputTokens: number;
    cost: number;
    inputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
    generationMs: number;
    durationSamples: number;
    thinkingBlocks: number;
    toolCallsTotal: number;
    turnDurations: number[];
  }>;
  thinkingLevels: Record<string, number>;
  tools: Record<string, number>;
  toolErrorsByName: Record<string, number>;
  hours: number[];
  weekdays: number[];
  months: number[];
  monthSessions: number[];
}

export interface ModelHealth {
  modelName: string;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cacheHitRate: number;
  generationMs: number;
  avgTurnMs: number;
  medianTurnMs: number;
  p95TurnMs: number;
  maxTurnMs: number;
  avgTps: number;
  thinkingBlocks: number;
  toolCallsTotal: number;
}

export interface WrappedStats {
  scopeLabel: string;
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
  cacheHitRate: number;
  totalCost: number;
  activeMs: number;
  generationMs: number;
  avgTurnMs: number;
  medianTurnMs: number;
  p95TurnMs: number;
  maxTurnMs: number;
  thinkingBlocks: number;
  toolCallsTotal: number;
  toolErrorsTotal: number;
  toolSuccessRate: number;
  topModels: RankedEntry[];
  topProjects: ProjectEntry[];
  topTools: ToolEntry[];
  thinkingLevels: Array<{ level: string; count: number }>;
  hourlyActivity: number[];
  weekdayActivity: number[];
  monthlyTokens: number[];
  monthlySessions: number[];
  dailyActivity: Record<string, DayActivity>;
  peakHour: number;
  peakDay: DayActivity | null;
  longestStreak: number;
  longestStreakRange: [string, string] | null;
  marathonSession: MarathonSession | null;
  recentTitles: string[];
  habits: HabitSignals;
  modelHealth: ModelHealth | null;
  archetype: Archetype;
}

