// Cards validator: rendered cards must reference real goals with a question
// path; production additionally requires enough active records and reviewed
// paths/skills. Pure function, no I/O.
import type { Card, CardRouter } from "./types";

export interface BacklogCardInput {
  id: string;
  type?: "goal" | "situation";
  title: string;
  description: string;
  group: string;
  goal?: string;
  startNode?: string;
  status?: "live" | "coming-soon";
  art?: string;
  order: number;
  sensitive?: boolean;
  artSubject?: string;
  reviewed_by?: string;
}

export interface CardsValidateContext {
  cards: Card[];
  backlog: BacklogCardInput[];
  goals: { code: string }[];
  skillsNote: string;
  questions: { start: string; nodes: Record<string, unknown> };
  /** goal code -> number of active library records. */
  activeCounts: Map<string, number>;
  production: boolean;
  router?: CardRouter;
}

export interface CardsValidationResult {
  errors: string[];
  warnings: string[];
}

function nodeHasReview(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const n = node as { review?: unknown };
  return typeof n.review === "string" && n.review.trim().length > 0;
}

function reachablePathHasReview(questions: CardsValidateContext["questions"], startId: string): boolean {
  const seen = new Set<string>();
  const stack = [startId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === "END" || seen.has(id)) continue;
    seen.add(id);
    const node = questions.nodes[id];
    if (!node) continue;
    if (nodeHasReview(node)) return true;
    const n = node as { options?: { next?: string }[]; next?: unknown };
    for (const o of n.options ?? []) if (o.next) stack.push(o.next);
    if (typeof n.next === "string") stack.push(n.next);
    else if (n.next && typeof n.next === "object") {
      const rules = n.next as { rules?: { to?: string }[]; default?: string };
      for (const r of rules.rules ?? []) if (r.to) stack.push(r.to);
      if (rules.default) stack.push(rules.default);
    }
  }
  return false;
}

export function validateCards(ctx: CardsValidateContext): CardsValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const goalCodes = new Set(ctx.goals.map((g) => g.code));
  const skillsReviewed = !/draft|review/i.test(ctx.skillsNote);

  // Goals that have a question path (appear as a goal option).
  const questionPathGoals = new Set<string>();
  const goalNode = ctx.questions.nodes[ctx.questions.start] as { options?: { sets?: Record<string, unknown>; next?: string }[] };
  for (const o of goalNode?.options ?? []) {
    if (o.sets && typeof o.sets.goal === "string") questionPathGoals.add(o.sets.goal);
  }

  const MIN_ACTIVE = 5;

  for (const card of ctx.cards) {
    if (card.type === "situation") continue; // situation cards use startNode, not goal
    const goal = card.goal;
    if (!goal) {
      errors.push(`card ${card.id}: missing goal`);
      continue;
    }
    if (card.status !== "live") continue; // only live cards need full validation
    if (!goalCodes.has(goal)) {
      errors.push(`card ${card.id}: goal "${goal}" not in goals.json`);
      continue;
    }
    if (!questionPathGoals.has(goal)) {
      errors.push(`card ${card.id}: goal "${goal}" has no question path`);
      continue;
    }

    const pathReviewed = !reachablePathHasReview(ctx.questions, nextAfterGoal(ctx, goal));
    const activeCount = ctx.activeCounts.get(goal) ?? 0;

    const problems: string[] = [];
    if (activeCount < MIN_ACTIVE) problems.push(`fewer than ${MIN_ACTIVE} active library records (${activeCount})`);
    if (!skillsReviewed) problems.push("skills are not marked reviewed");
    if (!pathReviewed) problems.push("question path is not marked reviewed");

    for (const p of problems) {
      if (ctx.production) errors.push(`card ${card.id}: ${p}`);
      else warnings.push(`card ${card.id}: ${p}`);
    }
  }

  // Duplicate ids within cards.json.
  const seen = new Set<string>();
  for (const card of ctx.cards) {
    if (seen.has(card.id)) errors.push(`card ${card.id}: duplicate id`);
    seen.add(card.id);
  }

  // Router options must point to a live card.
  if (ctx.router) {
    const liveGoals = new Set(ctx.cards.filter((c) => c.status === "live").map((c) => c.goal));
    for (const opt of ctx.router.options) {
      if (!liveGoals.has(opt.goal)) {
        errors.push(`router option "${opt.label}" points to non-live goal "${opt.goal}"`);
      }
    }
  }

  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

function nextAfterGoal(ctx: CardsValidateContext, goal: string): string {
  const goalNode = ctx.questions.nodes[ctx.questions.start] as { options?: { sets?: Record<string, unknown>; next?: string }[] };
  for (const o of goalNode?.options ?? []) {
    if (o.sets && o.sets.goal === goal && o.next) return o.next;
  }
  return "";
}
