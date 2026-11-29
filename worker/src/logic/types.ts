// Shared domain types. Pure TypeScript — no Workers/Node-specific globals.
import type { z } from "zod";

export type Level = "absolute-beginner" | "beginner" | "intermediate" | "advanced";

/** Placement band from the self-assessment scale (never shown as a grade). */
export type LevelBand = "beginner" | "early" | "developing" | "confident";

export type ResourceFormat =
  | "video"
  | "reading"
  | "course"
  | "app"
  | "live-class"
  | "mentor"
  | "podcast"
  | "local-program"
  | "helpline";

export type ContactType = "none" | "email" | "phone" | "chat" | "whatsapp" | "in-person";
export type Confidence = "high" | "medium" | "low";

export type Cost = "free" | "freemium" | "paid";

export type Tradition =
  | "general"
  | "hanafi"
  | "maliki"
  | "shafii"
  | "hanbali"
  | "shia"
  | "unstated";

export type ResourceStatus = "active" | "suspect" | "hidden" | "archived" | "candidate";

export type ResourceType = "learning" | "directory" | "live-help" | "helpline";
export type Framing = "education" | "outreach" | "support" | "clinical";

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
  est_hours: number | null;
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
  // Optional live/private-help fields.
  anonymous_friendly?: boolean;
  contact_type?: ContactType;
  hours_or_schedule?: string;
  red_flags?: string[];
  confidence?: Confidence;
  how_verified?: string;
  // Part-1 classification fields.
  type?: ResourceType;
  framing?: Framing;
  /** Free text shown to people; never sent to Gemini. */
  tradition_stated?: string;
  languages_available?: string[];
  lead_source?: string;
  // Helpline-only fields.
  crisis_line?: boolean;
  hours_timezone?: string;
  official_url?: string;
  numbers_verified?: boolean;
  verified_on?: string;
}

export interface Goal {
  code: string;
  label: string;
  description: string;
  icon: string;
  topics?: string[];
}

export interface Card {
  id: string;
  type: "goal" | "situation";
  title: string;
  description: string;
  group: string;
  goal?: string;
  startNode?: string;
  status: "live" | "coming-soon";
  art?: string;
  order: number;
  featured?: boolean;
}

export interface RouterOption {
  label: string;
  goal: string;
}

export interface CardRouter {
  prompt: string;
  helper?: string;
  options: RouterOption[];
}

export interface Skill {
  code: string;
  name: string;
  description: string;
  prerequisites: string[];
}

export interface LanguageEntry {
  code: string;
  label: string;
}

export interface TimeBucket {
  code: string;
  label: string;
  minutesPerWeek: number;
}

export interface LevelBandEntry {
  code: LevelBand;
  min: number;
  max: number;
}

export interface Constants {
  niche: string;
  version: number;
  languages: LanguageEntry[];
  formats: ResourceFormat[];
  traditions: Tradition[];
  regions: string[];
  timeBuckets: TimeBucket[];
  scaleLabels: string[];
  levelBands: LevelBandEntry[];
  defaults: {
    language: string;
    minutesPerWeek: number;
    tradition: Tradition;
    formats: ResourceFormat[];
  };
}

export interface LibraryIndex {
  niche: string;
  version: string;
  /** All resources keyed by id (already validated). */
  byId: Map<string, Resource>;
  /** Active resources as an array. */
  active: Resource[];
  /** Candidate (unreviewed) resources — never served unless INCLUDE_CANDIDATES. */
  candidates: Resource[];
  /** Valid goal codes. */
  goalCodes: Set<string>;
  /** Valid skill codes. */
  skillCodes: Set<string>;
  /** Skills keyed by code. */
  skillsById: Map<string, Skill>;
  /** Goals keyed by code. */
  goalsById: Map<string, Goal>;
  /** Constants (languages, formats, traditions, regions, time buckets, defaults). */
  constants: Constants;
  /** Runtime schema for the incoming profile (enums built from config). */
  profileSchema: z.ZodType<Profile>;
  /** The validated questions config (version/start/nodes). */
  questions: { version: number; start: string; nodes: Record<string, unknown> };
  /** The validated cards config (first screen). */
  cards: { niche: string; cards: Card[]; router?: CardRouter; layout?: string; topLabel?: string; groups?: Record<string, string> };
}

/** The normalized, privacy-safe profile. No free text, no identity labels. */
export interface Profile {
  niche: string;
  goal: string;
  skills: string[];
  language: string;
  minutesPerWeek: number;
  formats: ResourceFormat[];
  tradition?: Tradition;
  supportFirst?: boolean;
  region?: string;
  /** Placement band from the self-assessment (never shown as a grade). */
  level?: LevelBand;
  /** True when the learner was unsure of 2+ scale statements (needs an overview). */
  needsOverview?: boolean;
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
  estHours: number | null;
  lastChecked: string;
  reason: string;
  /** Hours/schedule, shown for helplines. */
  hours?: string;
  /** Short neutral note (e.g. "Hours can change. Check the official page."). */
  note?: string;
  /** Short neutral labels for red flags (e.g. "Asks for donations"). */
  redFlags?: string[];
  /** Framing label (e.g. "Run by an outreach group"). */
  framingLabel?: string;
  /** True when this is a candidate (unreviewed) resource. */
  unreviewed?: boolean;
}

export interface PlanResponse {
  planId: string;
  steps: PlanStep[];
  person: PlanStep | null;
  generatedBy: "ai" | "deterministic";
  libraryVersion: string;
  /** Directory resources (not learning steps) — "More places to look". */
  morePlaces?: PlanStep[];
  /** Honest message when a goal has no verified resources. */
  fallbackMessage?: string;
}

/** A ranked candidate passed to the model. IDs are the only thing the model may return. */
export interface ShortlistItem {
  resourceId: string;
  title: string;
  summary: string;
  format: ResourceFormat;
  level: Level;
  estHours: number | null;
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
