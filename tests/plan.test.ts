import { describe, it, expect } from "vitest";
import { buildIndex } from "../worker/src/logic/config";
import { buildPlan, MAX_STEPS } from "../worker/src/logic/plan";
import type { Profile } from "../worker/src/logic/types";

const index = buildIndex();
const allFormats: Profile["formats"] = ["video", "reading", "course", "app", "podcast", "live-class", "mentor", "local-program"];

function profile(over: Partial<Profile> = {}): Profile {
  return {
    niche: "islam",
    goal: "pray-wudu",
    skills: [],
    language: "en",
    minutesPerWeek: 120,
    formats: allFormats,
    ...over,
  };
}

const activeIds = new Set(index.active.map((r) => r.id));

function assertPlanIsValid(plan: Awaited<ReturnType<typeof buildPlan>>) {
  expect(plan.steps.length).toBeGreaterThan(0);
  expect(plan.steps.length).toBeLessThanOrEqual(MAX_STEPS);
  for (const s of plan.steps) {
    expect(activeIds.has(s.resourceId)).toBe(true);
    const r = index.byId.get(s.resourceId)!;
    expect(r.status).toBe("active");
    expect(s.url).toBe(r.url);
    expect(s.title).toBe(r.title);
  }
  if (plan.person) {
    expect(activeIds.has(plan.person.resourceId)).toBe(true);
    expect(index.byId.get(plan.person.resourceId)!.status).toBe("active");
  }
  plan.steps.forEach((s, i) => expect(s.order).toBe(i + 1));
}

describe("buildPlan (deterministic)", () => {
  it("returns a valid deterministic plan when AI is disabled", async () => {
    const plan = await buildPlan({ index, profile: profile() });
    expect(plan.generatedBy).toBe("deterministic");
    assertPlanIsValid(plan);
  });

  it("includes a human option", async () => {
    const plan = await buildPlan({ index, profile: profile() });
    expect(plan.person).not.toBeNull();
  });

  it("never includes hidden/suspect/archived resources", async () => {
    const plan = await buildPlan({ index, profile: profile({ goal: "seerah" }) });
    for (const s of plan.steps) {
      expect(["suspect", "hidden", "archived"]).not.toContain(index.byId.get(s.resourceId)!.status);
    }
  });

  it("respects prerequisite order", async () => {
    const p = profile({ goal: "quran-reading-tajweed" });
    const plan = await buildPlan({ index, profile: p });
    const pos = new Map<string, number>();
    for (const s of p.skills) pos.set(s, 0);
    plan.steps.forEach((s) => {
      const r = index.byId.get(s.resourceId)!;
      for (const skill of r.teaches_skills) {
        if (!pos.has(skill)) pos.set(skill, s.order);
      }
    });
    for (const s of plan.steps) {
      const r = index.byId.get(s.resourceId)!;
      for (const prereq of r.prereq_skills) {
        if (pos.has(prereq)) {
          expect(pos.get(prereq)!).toBeLessThan(s.order);
        }
      }
    }
  });

  it("filters by language", async () => {
    const plan = await buildPlan({ index, profile: profile({ language: "ur" }) });
    for (const s of plan.steps) {
      expect(index.byId.get(s.resourceId)!.language).toBe("ur");
    }
  });

  it("produces a stable planId for the same profile", async () => {
    const a = await buildPlan({ index, profile: profile() });
    const b = await buildPlan({ index, profile: profile() });
    expect(a.planId).toBe(b.planId);
  });

  it("puts human support first when supportFirst is set", async () => {
    const plan = await buildPlan({ index, profile: profile({ supportFirst: true }) });
    expect(plan.person).not.toBeNull();
    // At least one human-format resource appears among the first steps.
    const firstFew = plan.steps.slice(0, 3).map((s) => index.byId.get(s.resourceId)!.format);
    expect(firstFew.some((f) => f === "mentor" || f === "live-class" || f === "local-program")).toBe(true);
  });
});

describe("buildPlan (AI)", () => {
  const aiResult = {
    steps: [
      { resourceId: "placeholder-wudu-guide", reason: "covers the basics of wudu" },
      { resourceId: "placeholder-salah-course", reason: "builds on wudu to teach prayer" },
    ],
    person: { resourceId: "placeholder-prayer-mentor", reason: "a person to check your prayer" },
  };

  function fakeFetch(json: unknown, ok = true, status = 200) {
    return (async () => ({
      ok,
      status,
      json: async () => json,
    })) as unknown as typeof fetch;
  }

  it("uses AI when it returns a valid selection", async () => {
    const plan = await buildPlan({
      index,
      profile: profile(),
      ai: {
        enabled: true,
        apiKey: "test-key",
        model: "gemini-3.5-flash-lite",
        fetchImpl: fakeFetch({ candidates: [{ content: { parts: [{ text: JSON.stringify(aiResult) }] } }] }),
      },
    });
    expect(plan.generatedBy).toBe("ai");
    expect(plan.steps.map((s) => s.resourceId)).toContain("placeholder-wudu-guide");
    expect(plan.steps.find((s) => s.resourceId === "placeholder-wudu-guide")!.reason).toContain("wudu");
  });

  it("drops unknown ids returned by the model and refills", async () => {
    const bad = {
      steps: [
        { resourceId: "not-a-real-id", reason: "invented" },
        { resourceId: "placeholder-wudu-guide", reason: "valid" },
      ],
    };
    const plan = await buildPlan({
      index,
      profile: profile(),
      ai: {
        enabled: true,
        apiKey: "k",
        fetchImpl: fakeFetch({ candidates: [{ content: { parts: [{ text: JSON.stringify(bad) }] } }] }),
      },
    });
    expect(plan.steps.some((s) => s.resourceId === "not-a-real-id")).toBe(false);
    expect(plan.steps.some((s) => s.resourceId === "placeholder-wudu-guide")).toBe(true);
    expect(plan.steps.length).toBeGreaterThan(1);
  });

  it("falls back to deterministic when the AI call fails", async () => {
    const failing = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    let reportedKind = "";
    const plan = await buildPlan({
      index,
      profile: profile(),
      ai: { enabled: true, apiKey: "k", fetchImpl: failing },
      onAiError: (kind) => {
        reportedKind = kind;
      },
    });
    expect(plan.generatedBy).toBe("deterministic");
    expect(reportedKind).toBe("http");
    assertPlanIsValid(plan);
  });

  it("falls back to deterministic on a 404 (model not available)", async () => {
    const notFound = fakeFetch({ error: { message: "model not found" } }, false, 404);
    let kind = "";
    await buildPlan({
      index,
      profile: profile(),
      ai: { enabled: true, apiKey: "k", fetchImpl: notFound },
      onAiError: (k) => (kind = k),
    });
    expect(kind).toBe("not_found");
  });

  it("does not call AI when no api key is present", async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return { ok: true, status: 200, json: async () => ({}) };
    }) as unknown as typeof fetch;
    const plan = await buildPlan({
      index,
      profile: profile(),
      ai: { enabled: true, apiKey: undefined, fetchImpl: spy },
    });
    expect(plan.generatedBy).toBe("deterministic");
    expect(called).toBe(false);
  });
});
