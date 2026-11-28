// Shared types for the quiz engine. No Node-only APIs; works in browsers and
// Cloudflare Workers.

export type ScalarValue = string | number | boolean;

export interface QuizOption {
  id: string;
  label: string;
  /** Scalar profile fields to write on this answer (goal, language, minutesPerWeek, tradition, supportFirst, region). */
  sets?: Record<string, ScalarValue>;
  /** Codes to append to a list (skills or formats). */
  adds?: string[];
  /** Multi-select only: clears the other selections (e.g. "None of these yet"). */
  exclusive?: boolean;
  /** Overrides the node-level `next`. */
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

export interface QuizNode {
  type: "single" | "multi";
  prompt: string;
  helper?: string;
  skippable?: boolean;
  options: QuizOption[];
  next?: Next;
}

export interface QuizConfig {
  version: number;
  start: string;
  nodes: Record<string, QuizNode>;
  /** Optional lists used to validate the final profile. */
  validation?: {
    goals: string[];
    skills: string[];
    formats: string[];
    languages: string[];
    traditions: string[];
    regions: string[];
    defaults: {
      language: string;
      minutesPerWeek: number;
      tradition: string;
      formats: string[];
    };
  };
}

export interface TrailEntry {
  nodeId: string;
  optionIds: string[];
}

export interface QuizState {
  version: number;
  /** Committed answers, in order. */
  trail: TrailEntry[];
  /** The node currently being answered, or "END". */
  current: string;
  /** Previous selection restored by `back`, if any. Not committed. */
  pending: string[] | null;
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
}

export interface CurrentView {
  nodeId: string;
  node: QuizNode;
  selectedIds: string[];
  canSkip: boolean;
  canBack: boolean;
}

export type CurrentResult = CurrentView | { done: true };

export interface ProgressView {
  step: number;
  aboutTotal: number;
  minTotal: number;
  maxTotal: number;
}
