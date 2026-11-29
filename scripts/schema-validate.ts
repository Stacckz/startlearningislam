// Validates the library and config JSON against the zod schemas and
// cross-reference rules. Exits non-zero on any error (used in CI + PR checks).
//
// Run: npm run schema:validate
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CardsBacklogSchema,
  CardsConfigSchema,
  ConstantsSchema,
  GoalsConfigSchema,
  LibrarySchema,
  QuestionsConfigSchema,
  SeedQueriesSchema,
  SkillsConfigSchema,
} from "../worker/src/logic/schema";
import { validateLibrary, validateSkillDag } from "../worker/src/logic/config";
import type { Resource, Skill } from "../worker/src/logic/types";

const ROOT = resolve(process.cwd());

function loadJson(path: string): unknown {
  const abs = resolve(ROOT, path);
  return JSON.parse(readFileSync(abs, "utf8"));
}

const checks: Array<[string, string, { safeParse(v: unknown): { success: boolean; error?: { issues: unknown } } }]> = [
  ["library", "library/resources.json", LibrarySchema],
  ["goals", "config/islam/goals.json", GoalsConfigSchema],
  ["skills", "config/islam/skills.json", SkillsConfigSchema],
  ["questions", "config/islam/questions.json", QuestionsConfigSchema],
  ["constants", "config/islam/constants.json", ConstantsSchema],
  ["cards", "config/islam/cards.json", CardsConfigSchema],
  ["cards-backlog", "config/islam/cards.backlog.json", CardsBacklogSchema],
  ["seed-queries", "config/islam/seed-queries.json", SeedQueriesSchema],
];

let failures = 0;

for (const [label, path, schema] of checks) {
  try {
    const data = loadJson(path);
    const result = schema.safeParse(data);
    if (!result.success) {
      failures++;
      console.error(`✗ ${label} (${path}) failed schema validation:`);
      console.error(JSON.stringify((result.error as { issues: unknown }).issues, null, 2));
    } else {
      console.log(`✓ ${label} (${path}) valid`);
    }
  } catch (e) {
    failures++;
    console.error(`✗ ${label} (${path}) could not be read: ${(e as Error).message}`);
  }
}

// Cross-reference: goals/skills references.
try {
  const library = LibrarySchema.parse(loadJson("library/resources.json"));
  const goals = GoalsConfigSchema.parse(loadJson("config/islam/goals.json"));
  const skills = SkillsConfigSchema.parse(loadJson("config/islam/skills.json"));

  const goalCodes = new Set(goals.goals.map((g) => g.code));
  const skillCodes = new Set(skills.skills.map((s) => s.code));

  const goalDups = goals.goals.map((g) => g.code).filter((c, i, a) => a.indexOf(c) !== i);
  const skillDups = skills.skills.map((s) => s.code).filter((c, i, a) => a.indexOf(c) !== i);
  for (const c of [...new Set(goalDups)]) {
    failures++;
    console.error(`✗ duplicate goal code: ${c}`);
  }
  for (const c of [...new Set(skillDups)]) {
    failures++;
    console.error(`✗ duplicate skill code: ${c}`);
  }

  // Skill prerequisites must resolve to known skills.
  for (const s of skills.skills) {
    for (const p of s.prerequisites) {
      if (!skillCodes.has(p)) {
        failures++;
        console.error(`✗ skill ${s.code} has unknown prerequisite "${p}"`);
      }
    }
  }

  // Skill prerequisite DAG must have no cycles.
  const dagErrors = validateSkillDag(skills.skills as Skill[]);
  for (const e of dagErrors) {
    failures++;
    console.error(`✗ ${e}`);
  }

  const refErrors = validateLibrary(library.resources as Resource[], goalCodes, skillCodes);
  for (const e of refErrors) {
    failures++;
    console.error(`✗ ${e}`);
  }

  // Duplicate-URL check.
  const urls = new Map<string, string>();
  for (const r of library.resources as Resource[]) {
    const key = r.url.trim().replace(/\/+$/, "");
    const existing = urls.get(key);
    if (existing) {
      failures++;
      console.error(`✗ duplicate URL: ${key} (${existing} and ${r.id})`);
    } else {
      urls.set(key, r.id);
    }
  }

  // Placeholder-host check (production guard): example.com / example.org.
  const placeholderHosts: string[] = [];
  for (const r of library.resources as Resource[]) {
    let host = "";
    try {
      host = new URL(r.url).host;
    } catch {
      placeholderHosts.push(r.id);
      continue;
    }
    if (host === "example.com" || host === "example.org" || host.endsWith(".example.com") || host.endsWith(".example.org")) {
      placeholderHosts.push(r.id);
    }
  }
  if (placeholderHosts.length > 0) {
    if (process.env.PRODUCTION === "true") {
      for (const id of placeholderHosts) {
        failures++;
        console.error(`✗ production guard: ${id} uses a placeholder host`);
      }
    } else {
      console.log(`⚠ ${placeholderHosts.length} resource(s) use placeholder hosts (not production)`);
    }
  }

  console.log(
    `✓ cross-reference: ${library.resources.length} resources, ${goals.goals.length} goals, ${skills.skills.length} skills`,
  );
} catch (e) {
  failures++;
  console.error(`✗ cross-reference could not run: ${(e as Error).message}`);
}

if (failures > 0) {
  console.error(`\n${failures} validation problem(s).`);
  process.exit(1);
}

console.log("\nAll checks passed.");
