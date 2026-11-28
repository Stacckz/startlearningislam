// Validates questions.json + skills.json + constants.json + goals.json for
// structural and semantic problems. Run in CI on every PR.
//
// Run: npm run questions:validate
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateQuestions } from "../packages/quiz-engine/src/index";

const ROOT = resolve(process.cwd());

function loadJson<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(ROOT, path), "utf8")) as T;
}

interface QuestionsFile {
  version: number;
  start: string;
  nodes: Record<string, unknown>;
}
interface GoalsFile {
  goals: { code: string }[];
}
interface SkillsFile {
  skills: { code: string; prerequisites: string[] }[];
}
interface ConstantsFile {
  formats: string[];
  languages: { code: string }[];
  traditions: string[];
  regions: string[];
  time_buckets: { minutesPerWeek: number }[];
}

const questions = loadJson<QuestionsFile>("config/islam/questions.json");
const goals = loadJson<GoalsFile>("config/islam/goals.json");
const skills = loadJson<SkillsFile>("config/islam/skills.json");
const constants = loadJson<ConstantsFile>("config/islam/constants.json");

const result = validateQuestions({
  questions: questions as never,
  goals: goals.goals.map((g) => g.code),
  skills: skills.skills,
  constants: {
    formats: constants.formats,
    languages: constants.languages.map((l) => l.code),
    traditions: constants.traditions,
    regions: constants.regions,
    timeBuckets: constants.time_buckets,
  },
});

console.log(`Nodes: ${result.report.totalNodes} total, ${result.report.reachableNodes} reachable`);
console.log("Path report (per goal):");
for (const p of result.report.paths) {
  console.log(`  ${p.code}: ${p.pathCount} path(s), depth ${p.minDepth}..${p.maxDepth} (+goal)`);
}

if (result.errors.length > 0) {
  console.error(`\n${result.errors.length} validation problem(s):`);
  for (const e of result.errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}

console.log("\nAll question-graph checks passed.");
