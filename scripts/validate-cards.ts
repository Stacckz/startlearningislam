// Validates the rendered cards (cards.json) against goals, questions, skills
// and the library. Backlog (cards.backlog.json) is not constrained.
//
//   npm run cards:validate
//   PRODUCTION=true npm run cards:validate   (fail on live-card gaps)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateCards } from "../worker/src/logic/cards";
import type { Card, CardRouter } from "../worker/src/logic/types";

const ROOT = resolve(process.cwd());
const load = <T>(p: string): T => JSON.parse(readFileSync(resolve(ROOT, p), "utf8")) as T;

const cardsFile = load<{ cards: Card[]; router?: CardRouter }>("config/islam/cards.json");
const backlogFile = load<{ cards: unknown[] }>("config/islam/cards.backlog.json");
const goals = load<{ goals: { code: string }[] }>("config/islam/goals.json");
const skills = load<{ note?: string }>("config/islam/skills.json");
const questions = load<{ start: string; nodes: Record<string, unknown> }>("config/islam/questions.json");
const library = load<{ resources: { goals: string[]; status: string }[] }>("library/resources.json");

const activeCounts = new Map<string, number>();
for (const r of library.resources) {
  if (r.status !== "active") continue;
  for (const g of r.goals) activeCounts.set(g, (activeCounts.get(g) ?? 0) + 1);
}

const result = validateCards({
  cards: cardsFile.cards,
  backlog: backlogFile.cards as never,
  goals: goals.goals,
  skillsNote: skills.note ?? "",
  questions,
  activeCounts,
  production: process.env.PRODUCTION === "true",
  router: cardsFile.router,
});

console.log(`Cards: ${cardsFile.cards.length} rendered, ${backlogFile.cards.length} backlog.`);
for (const w of result.warnings) console.log(`  ⚠ ${w}`);
for (const e of result.errors) console.error(`  ✗ ${e}`);

if (result.errors.length > 0) {
  console.error(`\n${result.errors.length} card validation problem(s).`);
  process.exit(1);
}
console.log("\nCard checks passed.");
