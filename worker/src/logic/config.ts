// Loads and validates the niche config + library, and builds the LibraryIndex.
import type { z } from "zod";
import { z as zz } from "zod";
import goalsJson from "../../../config/islam/goals.json";
import skillsJson from "../../../config/islam/skills.json";
import questionsJson from "../../../config/islam/questions.json";
import constantsJson from "../../../config/islam/constants.json";
import cardsJson from "../../../config/islam/cards.json";
import libraryJson from "../../../library/resources.json";
import candidatesJson from "../../../library/candidates/index.json";
import {
  CardsConfigSchema,
  ConstantsSchema,
  GoalsConfigSchema,
  LibrarySchema,
  QuestionsConfigSchema,
  SkillsConfigSchema,
} from "./schema";
import { libraryVersion } from "./hash";
import type {
  Card,
  Constants,
  Goal,
  LibraryIndex,
  Profile,
  Resource,
  Skill,
} from "./types";

function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown, label: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`${label} failed validation:\n${JSON.stringify(result.error.issues, null, 2)}`);
  }
  return result.data;
}

/**
 * Cross-reference validation: every resource references only known goal and
 * skill codes, ids are unique, and skill prerequisites resolve. Returns a list
 * of human-readable problems (empty = valid).
 */
export function validateLibrary(
  resources: Resource[],
  goalCodes: Set<string>,
  skillCodes: Set<string>,
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const r of resources) {
    if (seen.has(r.id)) errors.push(`duplicate resource id: ${r.id}`);
    seen.add(r.id);
    for (const g of r.goals) {
      if (!goalCodes.has(g)) errors.push(`resource ${r.id}: unknown goal code "${g}"`);
    }
    for (const s of r.prereq_skills) {
      if (!skillCodes.has(s)) errors.push(`resource ${r.id}: unknown prereq_skill "${s}"`);
    }
    for (const s of r.teaches_skills) {
      if (!skillCodes.has(s)) errors.push(`resource ${r.id}: unknown teaches_skill "${s}"`);
    }
  }
  return errors;
}

/**
 * Detect cycles in the skill prerequisite DAG. Returns a list of problem
 * descriptions (empty = acyclic).
 */
export function validateSkillDag(skills: Skill[]): string[] {
  const errors: string[] = [];
  const byCode = new Map(skills.map((s) => [s.code, s]));
  const codes = new Set(byCode.keys());

  for (const s of skills) {
    for (const p of s.prerequisites) {
      if (!codes.has(p)) {
        errors.push(`skill ${s.code}: unknown prerequisite "${p}"`);
      }
    }
  }

  // Cycle detection via DFS (three-color).
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();

  function visit(code: string, stack: string[]): void {
    color.set(code, GRAY);
    stack.push(code);
    const skill = byCode.get(code);
    if (skill) {
      for (const p of skill.prerequisites) {
        const c = color.get(p) ?? WHITE;
        if (c === GRAY) {
          const cycle = [...stack.slice(stack.indexOf(p)), p].join(" -> ");
          errors.push(`skill prerequisite cycle: ${cycle}`);
        } else if (c === WHITE && codes.has(p)) {
          visit(p, stack);
        }
      }
    }
    stack.pop();
    color.set(code, BLACK);
  }

  for (const code of codes) {
    if ((color.get(code) ?? WHITE) === WHITE) visit(code, []);
  }

  return [...new Set(errors)];
}

function buildProfileSchema(
  constants: Constants,
  goalCodes: Set<string>,
  skillCodes: Set<string>,
): z.ZodType<Profile> {
  const languageCodes = constants.languages.map((l) => l.code);
  const formatCodes = constants.formats;
  const traditionCodes = constants.traditions;
  const regionCodes = constants.regions;
  const bandCodes = constants.levelBands.map((b) => b.code);

  const enumOf = <T extends readonly string[]>(values: T) =>
    zz.enum(values as unknown as [string, ...string[]]);

  return zz
    .object({
      niche: zz.literal(constants.niche),
      goal: enumOf([...goalCodes] as string[]),
      skills: zz.array(enumOf([...skillCodes] as string[])).max(50).default([]),
      language: enumOf(languageCodes),
      minutesPerWeek: zz.number().int().min(5).max(10080),
      formats: zz.array(enumOf(formatCodes)).min(1).max(formatCodes.length),
      tradition: enumOf(traditionCodes).optional(),
      supportFirst: zz.boolean().optional(),
      region: enumOf(regionCodes).optional(),
      level: enumOf(bandCodes).optional(),
      needsOverview: zz.boolean().optional(),
    })
    .strict() as unknown as z.ZodType<Profile>;
}

export function buildIndex(libraryOverride?: unknown): LibraryIndex {
  const goalsConfig = parseOrThrow(GoalsConfigSchema, goalsJson, "config/islam/goals.json");
  const skillsConfig = parseOrThrow(SkillsConfigSchema, skillsJson, "config/islam/skills.json");
  const questionsConfig = parseOrThrow(QuestionsConfigSchema, questionsJson, "config/islam/questions.json");
  const constantsRaw = parseOrThrow(ConstantsSchema, constantsJson, "config/islam/constants.json");
  const cardsConfig = parseOrThrow(CardsConfigSchema, cardsJson, "config/islam/cards.json");
  const library = parseOrThrow(LibrarySchema, libraryOverride ?? libraryJson, "library/resources.json");

  const constants: Constants = {
    niche: constantsRaw.niche,
    version: constantsRaw.version,
    languages: constantsRaw.languages,
    formats: constantsRaw.formats,
    traditions: constantsRaw.traditions,
    regions: constantsRaw.regions,
    timeBuckets: constantsRaw.time_buckets,
    scaleLabels: constantsRaw.scaleLabels,
    levelBands: constantsRaw.levelBands,
    defaults: constantsRaw.defaults,
  };

  const goalCodes = new Set(goalsConfig.goals.map((g) => g.code));
  const skillCodes = new Set(skillsConfig.skills.map((s) => s.code));

  const errors = [
    ...validateLibrary(library.resources as Resource[], goalCodes, skillCodes),
    ...validateSkillDag(skillsConfig.skills as Skill[]),
  ];

  // Cards cross-reference: live goal cards must reference a known goal code.
  for (const card of cardsConfig.cards as Card[]) {
    if (card.type === "goal" && card.status === "live" && card.goal && !goalCodes.has(card.goal)) {
      errors.push(`card ${card.id}: live goal "${card.goal}" not in goals.json`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`config cross-reference errors:\n${errors.join("\n")}`);
  }

  const byId = new Map<string, Resource>();
  for (const r of library.resources) byId.set(r.id, r as Resource);

  // Candidates (unreviewed) — never "active"; served only with INCLUDE_CANDIDATES.
  const candidates: Resource[] = [];
  const candidatesRaw = Array.isArray(candidatesJson) ? (candidatesJson as unknown[]) : [];
  for (const c of candidatesRaw) {
    const parsed = LibrarySchema.shape.resources.element.safeParse(c);
    if (parsed.success) {
      const r = parsed.data as Resource;
      if (r.status === "candidate" && !byId.has(r.id)) {
        candidates.push(r);
        byId.set(r.id, r);
      }
    }
  }

  const skillsById = new Map<string, Skill>(skillsConfig.skills.map((s) => [s.code, s as Skill]));
  const goalsById = new Map<string, Goal>(goalsConfig.goals.map((g) => [g.code, g as Goal]));

  const active = (library.resources as Resource[]).filter((r) => r.status === "active");

  return {
    niche: library.niche,
    version: libraryVersion(JSON.stringify(library.resources)),
    byId,
    active,
    candidates,
    goalCodes,
    skillCodes,
    skillsById,
    goalsById,
    constants,
    profileSchema: buildProfileSchema(constants, goalCodes, skillCodes),
    questions: questionsConfig,
    cards: cardsConfig,
  };
}

/**
 * Return ids of resources whose URL host is a placeholder (example.com/org).
 * In production these must not be served.
 */
export function placeholderHostIds(index: LibraryIndex): string[] {
  const bad: string[] = [];
  for (const r of index.byId.values()) {
    let host = "";
    try {
      host = new URL(r.url).host;
    } catch {
      bad.push(r.id);
      continue;
    }
    if (host === "example.com" || host === "example.org" || host.endsWith(".example.com") || host.endsWith(".example.org")) {
      bad.push(r.id);
    }
  }
  return bad;
}
