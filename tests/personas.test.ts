import { describe, it, expect } from "vitest";
import { buildIndex } from "../worker/src/logic/config";
import { buildPlan, MAX_STEPS } from "../worker/src/logic/plan";
import type { Profile } from "../worker/src/logic/types";

const index = buildIndex();
const allFormats: Profile["formats"] = ["video", "reading", "course", "app", "podcast", "live-class", "mentor", "local-program"];
const activeIds = new Set(index.active.map((r) => r.id));

const goals = [
  "prayer-wudu",
  "arabic-letters",
  "quran-reading-tajweed",
  "quran-memorization",
  "quran-understanding",
  "names-of-allah",
  "belief-halal-haram",
  "prophets-life",
  "mentors-community",
  "learning-arabic",
];
const languages = ["en", "ar", "ur"];
const skillSets: string[][] = [
  [],
  ["wudu", "salah"],
  ["arabic-alphabet"],
  ["arabic-reading"],
  ["arabic-reading", "tajweed"],
  ["arabic-reading", "quran-vocabulary"],
  ["wudu"],
  ["aqeedah-basics"],
  ["aqeedah-basics", "fiqh-basics"],
  ["arabic-reading", "arabic-grammar"],
  ["duaa"],
  ["seerah-basics"],
  ["arabic-reading", "hifz-foundations"],
];
const times = [30, 90, 240, 420];
const traditions: (Profile["tradition"] | undefined)[] = [undefined, "general", "hanafi", "shia"];
const levels: (Profile["level"] | undefined)[] = [undefined, "absolute-beginner", "beginner", "intermediate"];

function makePersonas(): Profile[] {
  const personas: Profile[] = [];
  for (let i = 0; i < 50; i++) {
    const tradition = traditions[i % traditions.length];
    const level = levels[i % levels.length];
    personas.push({
      niche: "islam",
      goal: goals[i % goals.length]!,
      language: languages[i % languages.length]!,
      skills: skillSets[Math.floor(i / 3) % skillSets.length]!,
      minutesPerWeek: times[i % times.length]!,
      formats: allFormats,
      ...(tradition ? { tradition } : {}),
      ...(level ? { level } : {}),
    });
  }
  // Two explicit "odd combination" personas from the spec.
  personas[0] = {
    niche: "islam",
    goal: "quran-reading-tajweed",
    skills: ["wudu", "salah"], // can pray but can't read Arabic
    language: "en",
    minutesPerWeek: 90,
    formats: allFormats,
  };
  personas[1] = {
    niche: "islam",
    goal: "prayer-wudu",
    skills: ["arabic-reading", "quran-vocabulary"], // reads Arabic but doesn't know prayer
    language: "en",
    minutesPerWeek: 60,
    formats: allFormats,
  };
  return personas;
}

const failingFetch = (async () => {
  throw new Error("AI unavailable");
}) as unknown as typeof fetch;

describe("persona suite (50 profiles)", () => {
  const personas = makePersonas();

  it("generates exactly 50 personas", () => {
    expect(personas).toHaveLength(50);
  });

  for (const [i, p] of personas.entries()) {
    it(`persona #${i}: goal=${p.goal} lang=${p.language} skills=[${p.skills.join(",")}]`, async () => {
      const plan = await buildPlan({ index, profile: p });

      // All ids exist.
      for (const s of plan.steps) {
        expect(activeIds.has(s.resourceId), `unknown id ${s.resourceId}`).toBe(true);
      }
      // Steps within max.
      expect(plan.steps.length).toBeLessThanOrEqual(MAX_STEPS);
      // A human option is included.
      expect(plan.person).not.toBeNull();
      // No hidden resources (only active).
      for (const s of plan.steps) {
        expect(index.byId.get(s.resourceId)!.status).toBe("active");
      }
      if (plan.person) {
        expect(index.byId.get(plan.person.resourceId)!.status).toBe("active");
      }
      // Prerequisites respected: no step requires a skill taught by a later step.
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

    it(`persona #${i} falls back to deterministic when AI fails`, async () => {
      const plan = await buildPlan({
        index,
        profile: p,
        ai: { enabled: true, apiKey: "k", fetchImpl: failingFetch },
      });
      expect(plan.generatedBy).toBe("deterministic");
      expect(plan.steps.length).toBeLessThanOrEqual(MAX_STEPS);
      expect(plan.person).not.toBeNull();
    });
  }
});
