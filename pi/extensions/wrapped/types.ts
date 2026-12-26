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

export interface WrappedStats {
  scopeLabel: string;
  year: number | null;
  availableYears: number[];
  sessions: number;
  activeDays: number;
  longestStreak: number;
  prompts: Prompt[];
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

export interface Hero {
  art: ArtStats;
  name: string;
  medium: string;
  level: number;
  edition: string;
  seed: number;
  tier: string;
  personality: string;
  sample: number;
  tagline: string;
  attributes: { name: string; value: number; hits: number; meaning: string }[];
}

export interface ArtStats {
  spread: number;
  alignment: number;
  contrast: number;
  echo: number;
}
