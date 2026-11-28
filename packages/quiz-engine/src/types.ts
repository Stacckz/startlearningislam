// Shared types for the quiz engine. No Node-only APIs; works in browsers and
// Cloudflare Workers.

export type ScalarValue = string | number | boolean;

export interface QuizOption {
  id: string;
  label: string;
  sets?: Record<string, ScalarValue>;
  adds?: string[];
  exclusive?: boolean;
  next?: string;
}

export interface NextRule {
  when: {
    goalIn?: string[];
    hasSkill?: string;
    lacksSkill?: string;
  };
  to: string;
}

export interface NextRules {
  rules: NextRule[];
  default: string;
}

export type Next = string | NextRules;

export interface ChoiceNode {
  type: "single" | "multi";
  prompt: string;
  helper?: string;
  skippable?: boolean;
  options: QuizOption[];
  next?: Next;
}

export interface ScaleItem {
  id: string;
  text: string;
  simplerText?: string;
  skill: string;
}

export interface ScaleNode {
  type: "scale";
  prompt: string;
  helper?: string;
  maxQuestions: number;
  items: ScaleItem[];
  next?: Next;
  review?: string;
}

export type QuizNode = ChoiceNode | ScaleNode;

export interface LevelBand {
  code: string;
  min: number;
  max: number;
}

export interface QuizConfig {
  version: number;
  start: string;
  nodes: Record<string, QuizNode>;
  validation?: {
    goals: string[];
    skills: string[];
    formats: string[];
    languages: string[];
    traditions: string[];
    regions: string[];
    scaleLabels?: string[];
    levelBands?: LevelBand[];
    defaults: {
      language: string;
      minutesPerWeek: number;
      tradition: string;
      formats: string[];
    };
  };
}

export interface ProbeHistoryItem {
  index: number;
  score: number | null;
  unsure: boolean;
}

export type TrailEntry =
  | { nodeId: string; optionIds: string[] }
  | { nodeId: string; probe: ProbeHistoryItem[] };

export interface QuizState {
  version: number;
  trail: TrailEntry[];
  current: string;
  /** Previous selection restored by `back` (choice nodes). */
  pending: string[] | null;
  /** In-progress scale probe (when current is a scale node). */
  scale: { history: ProbeHistoryItem[] } | null;
}

export interface Profile {
  goal: string;
  skills: string[];
  language: string;
  minutesPerWeek: number;
  formats: string[];
  tradition?: string;
  supportFirst?: boolean;
  region?: string;
  level?: string;
  needsOverview?: boolean;
}

export interface ChoiceView {
  kind: "choice";
  nodeId: string;
  node: ChoiceNode;
  selectedIds: string[];
  canSkip: boolean;
  canBack: boolean;
}

export interface ScaleView {
  kind: "scale";
  nodeId: string;
  itemId: string;
  text: string;
  helper?: string;
  labels: string[];
  estimate: number;
}

export type CurrentResult = ChoiceView | ScaleView | { done: true };

export interface ProgressView {
  step: number;
  aboutTotal: number;
  minTotal: number;
  maxTotal: number;
}
