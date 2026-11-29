import { describe, it, expect } from "vitest";
import { buildIndex } from "../worker/src/logic/config";
import { validateCards } from "../worker/src/logic/cards";
import type { CardsValidateContext } from "../worker/src/logic/cards";
import cardsJson from "../config/islam/cards.json";
import backlogJson from "../config/islam/cards.backlog.json";
import goalsJson from "../config/islam/goals.json";
import skillsJson from "../config/islam/skills.json";
import questionsJson from "../config/islam/questions.json";
import libraryJson from "../library/resources.json";
import type { Card } from "../worker/src/logic/types";

type LibResource = { status: string; goals: string[] };

function makeContext(production: boolean): CardsValidateContext {
  const activeCounts = new Map<string, number>();
  for (const r of (libraryJson.resources as LibResource[])) {
    if (r.status !== "active") continue;
    for (const g of r.goals) activeCounts.set(g, (activeCounts.get(g) ?? 0) + 1);
  }
  return {
    cards: cardsJson.cards as Card[],
    backlog: backlogJson.cards as never,
    goals: goalsJson.goals,
    skillsNote: skillsJson.note ?? "",
    questions: questionsJson as never,
    activeCounts,
    production,
    router: (cardsJson as { router?: CardsValidateContext["router"] }).router,
  };
}

describe("cards validator", () => {
  it("rendered cards reference real goals with a question path (no errors in dev)", () => {
    const r = validateCards(makeContext(false));
    expect(r.errors).toEqual([]);
  });

  it("warns (not errors) in dev when a live goal has gaps", () => {
    const r = validateCards(makeContext(false));
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.errors).toEqual([]);
  });

  it("fails in production when a live goal has gaps", () => {
    const r = validateCards(makeContext(true));
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it("errors when a rendered card has an unknown goal", () => {
    const ctx = makeContext(false);
    ctx.cards = [
      ...ctx.cards,
      { id: "x", type: "goal", title: "X", description: "x", group: "understand", goal: "not-a-goal", status: "live", order: 99 },
    ];
    const r = validateCards(ctx);
    expect(r.errors.some((e) => e.includes("not-a-goal"))).toBe(true);
  });

  it("errors when a rendered card's goal has no question path", () => {
    const ctx = makeContext(false);
    // life-family exists in goals.json but has no question path.
    ctx.cards = [
      { id: "x", type: "goal", title: "X", description: "x", group: "understand", goal: "life-family", status: "live", order: 99 },
    ];
    const r = validateCards(ctx);
    expect(r.errors.some((e) => e.includes("no question path"))).toBe(true);
  });

  it("backlog cards are not validated against goals", () => {
    // The backlog contains many goals that do not exist in goals.json — that's allowed.
    const unknownBacklogGoals = (backlogJson.cards as { goal?: string }[])
      .map((c) => c.goal)
      .filter((g): g is string => !!g)
      .filter((g) => !goalsJson.goals.some((x) => x.code === g));
    expect(unknownBacklogGoals.length).toBeGreaterThan(0);
  });

  it("situation cards are gone from the backlog", () => {
    const situationIds = (backlogJson.cards as { id: string; type?: string }[])
      .filter((c) => c.type === "situation")
      .map((c) => c.id);
    expect(situationIds).toEqual([]);
  });

  it("backlog has no goal-* prefixed ids (deduped/renamed)", () => {
    const prefixed = (backlogJson.cards as { id: string }[]).filter((c) => c.id.startsWith("goal-"));
    expect(prefixed).toEqual([]);
  });
});

describe("router", () => {
  it("every router option points to a live card (no errors)", () => {
    const r = validateCards(makeContext(false));
    expect(r.errors).toEqual([]);
  });

  it("errors when a router option points to a non-live goal", () => {
    const ctx = makeContext(false);
    ctx.router = {
      prompt: "P",
      options: [{ label: "X", goal: "seerah" }], // seerah is not a live card
    };
    const r = validateCards(ctx);
    expect(r.errors.some((e) => e.includes("non-live goal"))).toBe(true);
  });
});

describe("front end never sees backlog entries", () => {
  it("buildIndex exposes only rendered cards", () => {
    const index = buildIndex();
    const renderedIds = new Set(index.cards.cards.map((c) => c.id));
    const backlogIds = (backlogJson.cards as { id: string }[]).map((c) => c.id);
    // No backlog card id is exposed, and there are no situation cards.
    for (const id of backlogIds) {
      expect(renderedIds.has(id)).toBe(false);
    }
    expect(index.cards.cards.every((c) => c.type === "goal")).toBe(true);
    expect(index.cards.cards.every((c) => c.status === "live")).toBe(true);
  });

  it("rendered cards are exactly the four live goals", () => {
    const index = buildIndex();
    const goals = index.cards.cards.map((c) => c.goal).sort();
    expect(goals).toEqual(["arabic-letters", "find-mentor-community", "pray-wudu", "quran-reading-tajweed"]);
  });
});
