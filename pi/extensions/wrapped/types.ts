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

// Structural host interfaces compatible with Pi (@earendil-works / @mariozechner) and Oh My Pi (@oh-my-pi)
export interface HostTheme {
  fg: (token: string, text: string) => string;
  bg?: (token: string, text: string) => string;
  bold?: (text: string) => string;
}

export interface HostModel {
  id: string;
  provider: string;
  name?: string;
  [key: string]: unknown;
}

export interface HostModelResponse {
  stopReason?: string;
  content: Array<{ type: string; text?: string }>;
}

export interface HostModelRegistry {
  hasConfiguredAuth?: (model: HostModel) => boolean;
  getApiKey?: (model: HostModel) => Promise<string | undefined> | string | undefined;
  getApiKeyAndHeaders?: (model: HostModel) => Promise<{ ok?: boolean; apiKey?: string; headers?: Record<string, string> }>;
  complete?: (
    model: HostModel,
    request: { systemPrompt?: string; messages: Array<{ role: string; content: string; timestamp: number }> },
    options?: Record<string, unknown>,
  ) => Promise<HostModelResponse>;
}

export interface HostModelsFacade {
  current?: () => HostModel | undefined;
  complete?: HostModelRegistry["complete"];
}

export interface HostTui {
  requestRender: () => void;
  terminal?: { rows?: number; columns?: number };
}

export interface HostCustomComponent {
  render: (width: number) => string[];
  handleInput?: (key: string) => void;
  handleMouse?: (event: { type: string; button?: string; wheelDelta?: number; x?: number; y?: number }) => { handled?: boolean; render?: boolean } | undefined;
  invalidate?: () => void;
  dispose?: () => void;
}

export interface HostCommandContext {
  hasUI?: boolean;
  model?: HostModel;
  models?: HostModelsFacade;
  modelRegistry?: HostModelRegistry;
  ui: {
    setStatus?: (key: string, text: string | undefined) => void;
    notify: (message: string, level?: string) => void;
    custom: <T>(
      factory: (tui: HostTui, theme: HostTheme, keybindings: unknown, done: (value: T) => void) => HostCustomComponent,
      options?: { overlay?: boolean; overlayOptions?: { width?: number; margin?: number } },
    ) => Promise<T>;
  };
}

export interface HostExtensionAPI {
  registerCommand: (
    name: string,
    def: { description: string; handler: (args: string, ctx: HostCommandContext) => Promise<void> | void },
  ) => void;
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
