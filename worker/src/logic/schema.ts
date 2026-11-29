// Zod schemas for the library, config, and API inputs. All inputs are untrusted.
import { z } from "zod";

// ---------------------------------------------------------------------------
// Enums shared across the library and config
// ---------------------------------------------------------------------------

export const LEVELS = ["absolute-beginner", "beginner", "intermediate", "advanced"] as const;
export const LevelSchema = z.enum(LEVELS);

/** Placement band derived from the self-assessment scale (never shown as a grade). */
export const LEVEL_BANDS = ["beginner", "early", "developing", "confident"] as const;
export const LevelBandSchema = z.enum(LEVEL_BANDS);

export const FORMATS = ["video", "reading", "course", "app", "live-class", "mentor", "podcast", "local-program", "helpline"] as const;
export const FormatSchema = z.enum(FORMATS);

export const COSTS = ["free", "freemium", "paid"] as const;
export const CostSchema = z.enum(COSTS);

export const TRADITIONS = ["general", "hanafi", "maliki", "shafii", "hanbali", "shia", "unstated"] as const;
export const TraditionSchema = z.enum(TRADITIONS);

export const STATUSES = ["active", "suspect", "hidden", "archived", "candidate"] as const;
export const StatusSchema = z.enum(STATUSES);

export const RESOURCE_TYPES = ["learning", "directory", "live-help", "helpline"] as const;
export const ResourceTypeSchema = z.enum(RESOURCE_TYPES);

export const FRAMINGS = ["education", "outreach", "support", "clinical"] as const;
export const FramingSchema = z.enum(FRAMINGS);

export const CONTACT_TYPES = ["none", "email", "phone", "chat", "whatsapp", "in-person"] as const;
export const ContactTypeSchema = z.enum(CONTACT_TYPES);

export const CONFIDENCE = ["high", "medium", "low"] as const;
export const ConfidenceSchema = z.enum(CONFIDENCE);

/** Lowercase kebab-case slug: letters, digits, dashes. */
const slugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case slug");

const codeSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case code");

const nicheSchema = z
  .string()
  .min(1)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case niche");

/** ISO 8601 date (YYYY-MM-DD). */
const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be an ISO date (YYYY-MM-DD)");

const languageCodeSchema = z
  .string()
  .max(20)
  .regex(/^[a-z]{2}(-[A-Z]{2})?$|^other$/, "ISO 639-1 code or 'other'");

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
    language: languageCodeSchema,
    format: FormatSchema,
    est_hours: z.number().positive().max(10000).nullable(),
    cost: CostSchema,
    registration_required: z.boolean(),
    tradition: TraditionSchema,
    region: z.string().max(100).nullable(),
    reviewer: z.string().max(200),
    added_on: isoDateSchema,
    last_checked: isoDateSchema,
    status: StatusSchema,
    failure_count: z.number().int().min(0).max(1000),
    notes: z.string().max(2000),
    // Optional live/private-help fields.
    anonymous_friendly: z.boolean().optional(),
    contact_type: ContactTypeSchema.optional(),
    hours_or_schedule: z.string().max(500).optional(),
    red_flags: z.array(z.string().min(1).max(200)).max(20).optional(),
    confidence: ConfidenceSchema.optional(),
    how_verified: z.string().max(500).optional(),
    // Part-1 classification fields.
    type: ResourceTypeSchema.optional(),
    framing: FramingSchema.optional(),
    /** Free text shown to people; never sent to Gemini. */
    tradition_stated: z.string().max(500).optional(),
    languages_available: z.array(languageCodeSchema).max(20).optional(),
    lead_source: z.string().max(500).optional(),
    // Helpline-only fields.
    crisis_line: z.boolean().optional(),
    hours_timezone: z.string().max(100).optional(),
    official_url: z.url().max(2048).optional(),
    numbers_verified: z.boolean().optional(),
    verified_on: isoDateSchema.optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.format === "helpline" || r.type === "helpline") {
      if (!r.hours_or_schedule || r.hours_or_schedule.trim().length === 0) {
        ctx.addIssue({ code: "custom", message: `helpline ${r.id}: hours_or_schedule is required` });
      }
      if (!r.contact_type || r.contact_type === "none") {
        ctx.addIssue({ code: "custom", message: `helpline ${r.id}: contact_type is required` });
      }
      if (!r.official_url) {
        ctx.addIssue({ code: "custom", message: `helpline ${r.id}: official_url is required` });
      }
      if (!r.hours_timezone) {
        ctx.addIssue({ code: "custom", message: `helpline ${r.id}: hours_timezone is required` });
      }
      if (r.crisis_line === undefined) {
        ctx.addIssue({ code: "custom", message: `helpline ${r.id}: crisis_line is required` });
      }
      if (r.status === "active" && (r.numbers_verified !== true || r.confidence !== "high")) {
        ctx.addIssue({ code: "custom", message: `helpline ${r.id}: active requires numbers_verified and confidence "high"` });
      }
    }
    if (r.status === "active" && r.reviewer.trim().length === 0) {
      ctx.addIssue({ code: "custom", message: `resource ${r.id}: active requires a reviewer` });
    }
  });

export const LibrarySchema = z
  .object({
    niche: z.string().min(1).max(50),
    resources: z.array(ResourceSchema),
  })
  .strict();

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const LanguageEntrySchema = z
  .object({
    code: languageCodeSchema,
    label: z.string().min(1).max(200),
  })
  .strict();

export const TimeBucketSchema = z
  .object({
    code: z.string().min(1).max(80),
    label: z.string().min(1).max(200),
    minutesPerWeek: z.number().int().positive().max(10080),
  })
  .strict();

export const LevelBandEntrySchema = z
  .object({
    code: LevelBandSchema,
    min: z.number().int().min(0).max(16),
    max: z.number().int().min(0).max(16),
  })
  .strict();

export const ConstantsSchema = z
  .object({
    niche: nicheSchema,
    version: z.number().int().positive(),
    languages: z.array(LanguageEntrySchema).min(1),
    formats: z.array(FormatSchema).min(1),
    traditions: z.array(TraditionSchema).min(1),
    regions: z.array(z.string().min(1).max(50)).min(1),
    time_buckets: z.array(TimeBucketSchema).min(1),
    scaleLabels: z.array(z.string().min(1).max(100)).length(5),
    levelBands: z.array(LevelBandEntrySchema).length(4),
    defaults: z
      .object({
        language: languageCodeSchema,
        minutesPerWeek: z.number().int().positive(),
        tradition: TraditionSchema,
        formats: z.array(FormatSchema),
      })
      .strict(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Goals, skills, questions
// ---------------------------------------------------------------------------

export const GoalSchema = z
  .object({
    code: codeSchema,
    label: z.string().min(1).max(200),
    description: z.string().min(1).max(2000),
    icon: z.string().min(1).max(80),
  })
  .strict();

export const GoalsConfigSchema = z
  .object({
    niche: nicheSchema,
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
    niche: nicheSchema,
    note: z.string().max(2000).optional(),
    skills: z.array(SkillSchema).min(1),
  })
  .strict();

export const NextRulesSchema = z
  .object({
    rules: z.array(
      z
        .object({
          when: z
            .object({
              goalIn: z.array(codeSchema).optional(),
              hasSkill: codeSchema.optional(),
              lacksSkill: codeSchema.optional(),
            })
            .strict(),
          to: z.string().min(1).max(80),
        })
        .strict(),
    ),
    default: z.string().min(1).max(80),
  })
  .strict();

const NextSchema = z.union([z.string().min(1).max(80), NextRulesSchema]);

export const QuestionOptionSchema = z
  .object({
    id: z.string().min(1).max(80),
    label: z.string().min(1).max(200),
    sets: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    adds: z.array(codeSchema).max(50).optional(),
    exclusive: z.boolean().optional(),
    next: z.string().min(1).max(80).optional(),
  })
  .strict();

export const ScaleItemSchema = z
  .object({
    id: z.string().min(1).max(80),
    text: z.string().min(1).max(140),
    simplerText: z.string().max(140).optional(),
    skill: codeSchema,
  })
  .strict();

export const ScaleNodeSchema = z
  .object({
    type: z.literal("scale"),
    prompt: z.string().max(500),
    helper: z.string().max(500).optional(),
    maxQuestions: z.number().int().min(1).max(10),
    items: z.array(ScaleItemSchema).min(2).max(12),
    next: NextSchema.optional(),
    review: z.string().max(500).optional(),
  })
  .strict();

export const ChoiceNodeSchema = z
  .object({
    type: z.enum(["single", "multi"]),
    prompt: z.string().max(500),
    helper: z.string().max(500).optional(),
    skippable: z.boolean().optional(),
    options: z.array(QuestionOptionSchema),
    next: NextSchema.optional(),
  })
  .strict();

export const QuestionNodeSchema = z.union([ChoiceNodeSchema, ScaleNodeSchema]);

export const QuestionsConfigSchema = z
  .object({
    version: z.number().int().positive(),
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
// Cards (first screen)
// ---------------------------------------------------------------------------

export const CardSchema = z
  .object({
    id: z.string().min(1).max(80),
    type: z.enum(["goal", "situation"]),
    title: z.string().min(1).max(200),
    description: z.string().min(1).max(2000),
    group: z.string().min(1).max(80),
    goal: codeSchema.optional(),
    startNode: z.string().min(1).max(80).optional(),
    status: z.enum(["live", "coming-soon"]),
    art: z.string().max(300).optional(),
    order: z.number().int().min(0),
    featured: z.boolean().optional(),
  })
  .strict();

export const RouterOptionSchema = z
  .object({
    label: z.string().min(1).max(200),
    goal: codeSchema,
  })
  .strict();

export const RouterSchema = z
  .object({
    prompt: z.string().min(1).max(500),
    helper: z.string().max(500).optional(),
    options: z.array(RouterOptionSchema).min(1).max(20),
  })
  .strict();

export const CardsConfigSchema = z
  .object({
    niche: nicheSchema,
    layout: z.string().min(1).max(50).optional(),
    topLabel: z.string().max(200).optional(),
    groups: z.record(z.string(), z.string().min(1).max(200)).optional(),
    router: RouterSchema.optional(),
    cards: z.array(CardSchema).min(1),
  })
  .strict();

/** Backlog cards are never rendered; `goal` codes may not exist in goals.json yet. */
export const BacklogCardSchema = z
  .object({
    id: z.string().min(1).max(80),
    type: z.enum(["goal", "situation"]).optional(),
    title: z.string().min(1).max(200),
    description: z.string().min(1).max(2000),
    group: z.string().min(1).max(80),
    goal: codeSchema.optional(),
    startNode: z.string().min(1).max(80).optional(),
    status: z.enum(["live", "coming-soon"]).optional(),
    art: z.string().max(300).optional(),
    order: z.number().int().min(0),
    sensitive: z.boolean().optional(),
    artSubject: z.string().max(500).optional(),
    reviewed_by: z.string().max(200).optional(),
  })
  .strict();

export const CardsBacklogSchema = z
  .object({
    niche: nicheSchema,
    cards: z.array(BacklogCardSchema),
  })
  .strict();

// ---------------------------------------------------------------------------
// API request schemas (static parts; enum-validated against config at runtime)
// ---------------------------------------------------------------------------

/** /api/plan request body. No free text, no identity labels. */
export const PlanRequestSchema = z
  .object({
    niche: nicheSchema.default("islam"),
    goal: codeSchema,
    skills: z.array(codeSchema).max(50).default([]),
    language: languageCodeSchema,
    minutesPerWeek: z.number().int().min(5).max(10080),
    formats: z.array(FormatSchema).min(1).max(FORMATS.length),
    tradition: TraditionSchema.optional(),
    supportFirst: z.boolean().optional(),
    region: z.string().min(1).max(50).optional(),
    level: LevelBandSchema.optional(),
    needsOverview: z.boolean().optional(),
  })
  .strict();

/** /api/email request body. */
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
