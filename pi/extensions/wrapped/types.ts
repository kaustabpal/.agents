export interface Prompt {
  ts: number;
  date: string;
  session: string;
  project: string;
  title: string;
  text: string;
  words: number;
  calls: number;
  followUp: boolean;
}

export interface TokenUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
}

export interface ModelUsage {
  name: string;
  turns: number;
  tokens: number;
  outputTokens: number;
}

export interface ProjectSummary {
  name: string;
  sessions: number;
  prompts: number;
  toolCalls: number;
  tokens: number;
}

export interface CachedPrompt {
  ts: number;
  text: string;
  words: number;
  calls: number;
  followUp: boolean;
}

export interface CachedSession {
  id: string;
  filePath: string;
  mtimeMs: number;
  size: number;
  project: string;
  title: string;
  firstTs: number;
  lastTs: number;
  years: number[];
  assistantTurns: number;
  toolCalls: number;
  toolErrors: number;
  compactions: number;
  generationMs: number;
  tokens: TokenUsage;
  models: Record<string, { turns: number; tokens: number; outputTokens: number }>;
  prompts: CachedPrompt[];
}

export interface SessionMetadataSummary {
  assistantTurns: number;
  toolCalls: number;
  toolErrors: number;
  toolSuccessRate: number;
  compactions: number;
  generationMs: number;
  tokens: TokenUsage;
  topModels: ModelUsage[];
  topProjects: ProjectSummary[];
  hourHistogram: number[];
  weekdayHistogram: number[];
  longestStreakRange: [string, string] | null;
}

export interface ScanMetrics {
  scanMs: number;
  totalFiles: number;
  filesParsed: number;
  cacheHits: number;
  filesSkippedByScope: number;
  cachePath?: string;
}

export interface WrappedStats {
  scopeLabel: string;
  year: number | null;
  availableYears: number[];
  sessions: number;
  activeDays: number;
  longestStreak: number;
  prompts: Prompt[];
  metadata?: SessionMetadataSummary;
  scan?: ScanMetrics;
}

export interface LlmDigestPrompt {
  date: string;
  hour: number;
  project: string;
  text: string;
  words: number;
  calls: number;
  followUp: boolean;
}

export interface LlmDigest {
  scopeLabel: string;
  year: number | null;
  counts: {
    sessions: number;
    activeDays: number;
    longestStreak: number;
    totalPrompts: number;
    readablePrompts: number;
  };
  metadata: SessionMetadataSummary;
  sampling: {
    included: number;
    totalReadable: number;
    truncated: boolean;
    strategy: "all" | "stratified";
    charCount: number;
  };
  prompts: LlmDigestPrompt[];
}

export interface Finding {
  label: string;
  text: string;
  example?: Prompt;
}

export interface Card {
  eyebrow: string;
  title: string;
  intro: string;
  rows: Finding[];
}

export interface WrappedStory {
  hero?: Hero;
  cards: Card[];
  modelName?: string;
}

export type ArtMotif =
  | "cathedral"
  | "astrolabe"
  | "topography"
  | "lattice"
  | "vortex"
  | "horizon"
  | "circuit"
  | "wavefield"
  | "portal"
  | "constellation"
  | "monolith"
  | "prism";

export type ArtPalette =
  | "cyberpunk"
  | "solar-noir"
  | "jade-circuit"
  | "ultraviolet"
  | "glacial-forge"
  | "crimson-protocol"
  | "acid-matrix"
  | "cobalt-gold"
  | "ember-rose"
  | "monochrome-chrome"
  | "sunset-synth"
  | "bioluminescent";

export interface Hero {
  art: ArtStats;
  motif: ArtMotif;
  palette: ArtPalette;
  name: string;
  medium: string;
  level: number;
  edition: string;
  seed: number;
  tier: string;
  personality: string;
  sample: number;
  tagline: string;
  description: string;
  aiGenerated?: boolean;
  attributes: { name: string; value: number; hits: number; meaning: string }[];
}

export interface ArtStats {
  spread: number;
  alignment: number;
  contrast: number;
  echo: number;
}
