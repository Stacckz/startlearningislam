// Promote a backlog card into cards.json as "live". Runs the same checks as
// cards:validate and refuses if they fail. Sensitive cards need --reviewer.
//
//   npm run cards:promote -- <id> --reviewer "Name"
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateCards } from "../worker/src/logic/cards";
import type { Card } from "../worker/src/logic/types";

const ROOT = resolve(process.cwd());
const load = <T>(p: string): T => JSON.parse(readFileSync(resolve(ROOT, p), "utf8")) as T;

const args = process.argv.slice(2);
const idArg = args.find((a) => !a.startsWith("--"));
const reviewerArg = args.includes("--reviewer") ? args[args.indexOf("--reviewer") + 1] : undefined;

if (!idArg) {
  console.error("Usage: npm run cards:promote -- <id> [--reviewer \"Name\"]");
  process.exit(2);
}

const backlogFile = load<{ niche: string; cards: (Record<string, unknown> & { id: string })[] }>("config/islam/cards.backlog.json");
const cardsFile = load<{ niche: string; cards: Card[] }>("config/islam/cards.json");
const goals = load<{ goals: { code: string }[] }>("config/islam/goals.json");
const skills = load<{ note?: string }>("config/islam/skills.json");
const questions = load<{ start: string; nodes: Record<string, unknown> }>("config/islam/questions.json");
const library = load<{ resources: { goals: string[]; status: string }[] }>("library/resources.json");

const idx = backlogFile.cards.findIndex((c) => c.id === idArg);
if (idx === -1) {
  console.error(`Backlog card "${idArg}" not found.`);
  process.exit(1);
}
const source = backlogFile.cards[idx]!;

if (source.sensitive === true && !reviewerArg) {
  console.error(`Card "${idArg}" is sensitive and requires a --reviewer.`);
  process.exit(1);
}

const card: Card = {
  id: source.id,
  type: (source.type as Card["type"]) ?? "goal",
  title: source.title as string,
  description: source.description as string,
  group: source.group as string,
  goal: source.goal as string | undefined,
  startNode: source.startNode as string | undefined,
  status: "live",
  art: source.art as string | undefined,
  order: source.order as number,
  ...(source.sensitive === true ? { reviewed_by: reviewerArg } : {}),
};

const activeCounts = new Map<string, number>();
for (const r of library.resources) {
  if (r.status !== "active") continue;
  for (const g of r.goals) activeCounts.set(g, (activeCounts.get(g) ?? 0) + 1);
}

const nextCards = [...cardsFile.cards.filter((c) => c.id !== idArg), card];
const result = validateCards({
  cards: nextCards,
  backlog: backlogFile.cards as never,
  goals: goals.goals,
  skillsNote: skills.note ?? "",
  questions,
  activeCounts,
  production: process.env.PRODUCTION === "true",
});

if (result.errors.length > 0) {
  console.error("Promotion refused — validation failed:");
  for (const e of result.errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}

writeFileSync(
  resolve(ROOT, "config/islam/cards.json"),
  JSON.stringify({ niche: cardsFile.niche, ...(cardsFile as unknown as Record<string, unknown>), cards: nextCards }, null, 2) + "\n",
);
backlogFile.cards.splice(idx, 1);
writeFileSync(resolve(ROOT, "config/islam/cards.backlog.json"), JSON.stringify(backlogFile, null, 2) + "\n");

console.log(`Promoted "${idArg}" to cards.json (status live).`);
for (const w of result.warnings) console.log(`  ⚠ ${w}`);
