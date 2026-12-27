export interface RankedEntry {
  name: string;
  count: number;
  tokens: number;
  outputTokens: number;
}

export interface ProjectEntry {
  name: string;
  cwd: string;
  sessions: number;
  turns: number;
  tokens: number;
}

export interface ModelSessionDigest {
  turns: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  generationMs: number;
  durationSamples: number;
  turnDurations: number[];
  toolCallsTotal: number;
  toolErrorsTotal: number;
  compactions: number;
  /** Per-turn samples for recency weighting: [ts, durationMs, input, output, cacheRead, cacheWrite, toolCalls]. */
  turnSamples: number[][];
  /** Timestamps of tool errors attributed to this model. */
  toolErrorSamples: number[];
}

export interface SessionDigest {
  id: string;
  filePath: string;
  mtimeMs: number;
  size: number;
  year: number;
  firstTs: number;
  lastTs: number;
  cwd: string;
  project: string;
  userMessages: number;
  assistantTurns: number;
  compactions: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  generationMs: number;
  durationSamples: number;
  toolCallsTotal: number;
  toolErrorsTotal: number;
  models: Record<string, ModelSessionDigest>;
}

export interface ModelHealth {
  modelName: string;
  sessions: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  cacheHitRate: number;
  generationMs: number;
  avgTurnMs: number;
  medianTurnMs: number;
  p95TurnMs: number;
  maxTurnMs: number;
  avgTps: number;
  toolCallsTotal: number;
  toolErrorsTotal: number;
  toolSuccessRate: number;
  compactions: number;
}

export interface WrappedStats {
  scopeLabel: string;
  year: number | null;
  availableYears: number[];
  scanMs: number;
  totalFilesScanned: number;
  sessions: number;
  userMessages: number;
  assistantTurns: number;
  compactions: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  cacheHitRate: number;
  generationMs: number;
  avgTurnMs: number;
  medianTurnMs: number;
  p95TurnMs: number;
  maxTurnMs: number;
  toolCallsTotal: number;
  toolErrorsTotal: number;
  toolSuccessRate: number;
  topModels: RankedEntry[];
  topProjects: ProjectEntry[];
  modelHealth: ModelHealth | null;
}

export interface DigestSnapshot {
  digests: SessionDigest[];
  availableYears: number[];
  totalFilesScanned: number;
  scanMs: number;
  changed: boolean;
}
