// Zod schemas for the library, config, and API inputs. All inputs are treated as untrusted.
import { z } from "zod";

// ---------------------------------------------------------------------------
// Enums shared across the library and the API
// ---------------------------------------------------------------------------

export const LEVELS = [
  "absolute-beginner",
  "beginner",
  "intermediate",
  "advanced",
] as const;
export const LevelSchema = z.enum(LEVELS);

export const FORMATS = [
  "video",
  "reading",
  "course",
  "app",
  "live-class",
  "mentor",
  "podcast",
  "local-program",
] as const;
export const FormatSchema = z.enum(FORMATS);

export const COSTS = ["free", "freemium", "paid"] as const;
export const CostSchema = z.enum(COSTS);

export const TRADITIONS = [
  "general",
  "hanafi",
  "maliki",
  "shafii",
  "hanbali",
  "shia",
  "unstated",
] as const;
export const TraditionSchema = z.enum(TRADITIONS);

export const STATUSES = ["active", "suspect", "hidden", "archived"] as const;
export const StatusSchema = z.enum(STATUSES);

/** Lowercase kebab-case slug: letters, digits, dashes. */
const slugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case slug");

/** Niche identifiers follow the same slug rule (rejects free text). */
const nicheSchema = z
  .string()
  .min(1)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case niche");

const codeSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case code");

/** ISO 8601 date (YYYY-MM-DD). */
const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be an ISO date (YYYY-MM-DD)");

// ---------------------------------------------------------------------------
// Library resource
// ---------------------------------------------------------------------------

export const ResourceSchema = z
  .object({
    id: slugSchema,
    url: z.url().max(2048),
    title: z.string().min(1).max(200),
    creator: z.string().min(1).max(200),
    summary: z.string().min(1).max(280),
    topics: z.array(z.string().min(1).max(80)).max(20),
    goals: z.array(codeSchema).min(1).max(10),
    level: LevelSchema,
    prereq_skills: z.array(codeSchema).max(20),
    teaches_skills: z.array(codeSchema).max(20),
    language: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, "ISO 639-1 or BCP-47 code"),
    format: FormatSchema,
    est_hours: z.number().positive().max(10000),
    cost: CostSchema,
    registration_required: z.boolean(),
    tradition: TraditionSchema,
    region: z.string().max(100).nullable(),
    reviewer: z.string().min(1).max(200),
    added_on: isoDateSchema,
    last_checked: isoDateSchema,
    status: StatusSchema,
    failure_count: z.number().int().min(0).max(1000),
    notes: z.string().max(2000),
  })
  .strict();

export const LibrarySchema = z
  .object({
    niche: z.string().min(1).max(50),
    resources: z.array(ResourceSchema),
  })
  .strict();

// ---------------------------------------------------------------------------
// Config schemas
// ---------------------------------------------------------------------------

export const GoalSchema = z
  .object({
    code: codeSchema,
    title: z.string().min(1).max(200),
    description: z.string().min(1).max(2000),
    topics: z.array(z.string().min(1).max(80)).max(20),
  })
  .strict();

export const GoalsConfigSchema = z
  .object({
    niche: z.string().min(1).max(50),
    goals: z.array(GoalSchema).min(1),
  })
  .strict();

export const SkillSchema = z
  .object({
    code: codeSchema,
    name: z.string().min(1).max(200),
    description: z.string().min(1).max(2000),
    prerequisites: z.array(codeSchema).max(20),
  })
  .strict();

export const SkillsConfigSchema = z
  .object({
    niche: z.string().min(1).max(50),
    skills: z.array(SkillSchema).min(1),
  })
  .strict();

// The branching question graph (consumed primarily by the front end).
const QuestionOptionSchema = z
  .object({
    label: z.string().min(1).max(200),
    // Scalar profile fields to set on this answer.
    set: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    // Formats to append to the profile's format list.
    add: z.object({ formats: z.array(FormatSchema) }).optional(),
    // Skills to append to the profile's skill list.
    addSkills: z.array(codeSchema).optional(),
    next: z.string().min(1).max(80),
  })
  .strict();

export const QuestionNodeSchema = z
  .object({
    id: z.string().min(1).max(80),
    question: z.string().min(1).max(500).nullable(),
    type: z.enum(["single", "multi", "terminal"]),
    options: z.array(QuestionOptionSchema),
  })
  .strict();

export const QuestionsConfigSchema = z
  .object({
    niche: z.string().min(1).max(50),
    start: z.string().min(1).max(80),
    nodes: z.record(z.string(), QuestionNodeSchema),
  })
  .strict();

export const SeedQueriesSchema = z
  .object({
    niche: z.string().min(1).max(50),
    search_queries: z.array(z.string().min(1).max(300)).max(100),
    youtube_channels: z.array(z.url()).max(100),
    feeds: z.array(z.url()).max(100),
    awesome_lists: z.array(z.string().min(1).max(300)).max(100),
    blacklist_domains: z.array(z.string().min(1).max(300)).max(200),
  })
  .strict();

// ---------------------------------------------------------------------------
// API request schemas
// ---------------------------------------------------------------------------

const MAX_SKILLS = 20;

/** /api/plan request body. No free text, no identity labels. */
export const PlanRequestSchema = z
  .object({
    niche: nicheSchema.default("islam"),
    goal: codeSchema,
    skills: z.array(codeSchema).max(MAX_SKILLS).default([]),
    language: z
      .string()
      .regex(/^[a-z]{2}(-[A-Z]{2})?$/, "ISO 639-1 or BCP-47 code")
      .max(20),
    minutesPerWeek: z.number().int().min(5).max(10080),
    formats: z.array(FormatSchema).min(1).max(FORMATS.length),
    tradition: TraditionSchema.optional(),
    level: LevelSchema.optional(),
  })
  .strict();

/** /api/email request body. `profile` is preferred; `planId` is the cache fallback. */
export const EmailRequestSchema = z
  .object({
    email: z.email().max(320),
    profile: PlanRequestSchema.optional(),
    planId: z.string().min(1).max(128).optional(),
    turnstileToken: z.string().min(1).max(4096),
  })
  .strict()
  .refine((v) => v.profile !== undefined || v.planId !== undefined, {
    message: "either `profile` or `planId` is required",
  });

/** /api/report request body. */
export const ReportRequestSchema = z
  .object({
    resourceId: slugSchema,
    reason: z.enum(["broken-link", "correction"]),
    note: z.string().max(1000).optional(),
    turnstileToken: z.string().min(1).max(4096),
  })
  .strict();

export type PlanRequest = z.infer<typeof PlanRequestSchema>;
export type EmailRequest = z.infer<typeof EmailRequestSchema>;
export type ReportRequest = z.infer<typeof ReportRequestSchema>;
