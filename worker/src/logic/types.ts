// Shared domain types. Pure TypeScript — no Workers/Node-specific globals.

export type Level = "absolute-beginner" | "beginner" | "intermediate" | "advanced";

export type ResourceFormat =
  | "video"
  | "reading"
  | "course"
  | "app"
  | "live-class"
  | "mentor"
  | "podcast"
  | "local-program";

export type Cost = "free" | "freemium" | "paid";

export type Tradition =
  | "general"
  | "hanafi"
  | "maliki"
  | "shafii"
  | "hanbali"
  | "shia"
  | "unstated";

export type ResourceStatus = "active" | "suspect" | "hidden" | "archived";

/** A curated resource in the library. URLs always come from here, never from model text. */
export interface Resource {
  id: string;
  url: string;
  title: string;
  creator: string;
  /** Our own description, max 280 chars. */
  summary: string;
  topics: string[];
  goals: string[];
  level: Level;
  prereq_skills: string[];
  teaches_skills: string[];
  language: string;
  format: ResourceFormat;
  est_hours: number;
  cost: Cost;
  registration_required: boolean;
  tradition: Tradition;
  region: string | null;
  reviewer: string;
  added_on: string;
  last_checked: string;
  status: ResourceStatus;
  failure_count: number;
  notes: string;
}

export interface Goal {
  code: string;
  title: string;
  description: string;
  topics: string[];
}

export interface Skill {
  code: string;
  name: string;
  description: string;
  prerequisites: string[];
}

export interface LibraryIndex {
  niche: string;
  version: string;
  /** All resources keyed by id (already validated). */
  byId: Map<string, Resource>;
  /** Active resources as an array. */
  active: Resource[];
  /** Valid goal codes. */
  goalCodes: Set<string>;
  /** Valid skill codes. */
  skillCodes: Set<string>;
  /** Skills keyed by code. */
  skillsById: Map<string, Skill>;
  /** Goals keyed by code. */
  goalsById: Map<string, Goal>;
}

/** The normalized, privacy-safe profile sent to the API. No free text, no identity labels. */
export interface Profile {
  niche: string;
  goal: string;
  skills: string[];
  language: string;
  minutesPerWeek: number;
  formats: ResourceFormat[];
  tradition?: Tradition;
  level?: Level;
}

export interface PlanStep {
  order: number;
  resourceId: string;
  title: string;
  url: string;
  creator: string;
  summary: string;
  format: ResourceFormat;
  level: Level;
  estHours: number;
  lastChecked: string;
  reason: string;
}

export interface PlanResponse {
  planId: string;
  steps: PlanStep[];
  person: PlanStep | null;
  generatedBy: "ai" | "deterministic";
  libraryVersion: string;
}

/** A ranked candidate passed to the model. IDs are the only thing the model may return. */
export interface ShortlistItem {
  resourceId: string;
  title: string;
  summary: string;
  format: ResourceFormat;
  level: Level;
  estHours: number;
  topics: string[];
  teachesSkills: string[];
}

export interface AiPlanStep {
  resourceId: string;
  reason: string;
}

export interface AiPlanResult {
  steps: AiPlanStep[];
  person?: AiPlanStep | null;
}
