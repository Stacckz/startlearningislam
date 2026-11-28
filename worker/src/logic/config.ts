// Loads and validates the niche config + library, and builds the LibraryIndex
// used by the ranking and plan logic. The JSON is bundled in at build time
// (source of truth lives in the repo, not at runtime).
import goalsJson from "../../../config/islam/goals.json";
import skillsJson from "../../../config/islam/skills.json";
import questionsJson from "../../../config/islam/questions.json";
import libraryJson from "../../../library/resources.json";
import type { z } from "zod";
import {
  GoalsConfigSchema,
  LibrarySchema,
  QuestionsConfigSchema,
  SkillsConfigSchema,
} from "./schema";
import { libraryVersion } from "./hash";
import type { Goal, LibraryIndex, Resource } from "./types";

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
    if (seen.has(r.id)) {
      errors.push(`duplicate resource id: ${r.id}`);
    }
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

export function buildIndex(): LibraryIndex {
  const goalsConfig = parseOrThrow(GoalsConfigSchema, goalsJson, "config/islam/goals.json");
  const skillsConfig = parseOrThrow(SkillsConfigSchema, skillsJson, "config/islam/skills.json");
  // questions.json is validated on load but not used by the backend plan path.
  parseOrThrow(QuestionsConfigSchema, questionsJson, "config/islam/questions.json");

  const library = parseOrThrow(LibrarySchema, libraryJson, "library/resources.json");

  const goalCodes = new Set(goalsConfig.goals.map((g) => g.code));
  const skillCodes = new Set(skillsConfig.skills.map((s) => s.code));

  const errors = validateLibrary(library.resources, goalCodes, skillCodes);
  if (errors.length > 0) {
    throw new Error(`library cross-reference errors:\n${errors.join("\n")}`);
  }

  const byId = new Map<string, Resource>();
  for (const r of library.resources) byId.set(r.id, r);

  const skillsById = new Map(skillsConfig.skills.map((s) => [s.code, s]));
  const goalsById = new Map<string, Goal>(goalsConfig.goals.map((g) => [g.code, g]));

  const active = library.resources.filter((r) => r.status === "active");

  return {
    niche: library.niche,
    version: libraryVersion(JSON.stringify(library.resources)),
    byId,
    active,
    goalCodes,
    skillCodes,
    skillsById,
    goalsById,
  };
}
