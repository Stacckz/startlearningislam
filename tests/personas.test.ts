import { describe, it, expect } from "vitest";
import { buildIndex } from "../worker/src/logic/config";
import { buildPlan, MAX_STEPS } from "../worker/src/logic/plan";
import type { Profile } from "../worker/src/logic/types";

const index = buildIndex();
const allFormats: Profile["formats"] = ["video", "reading", "course", "app", "podcast", "live-class", "mentor", "local-program"];
const activeIds = new Set(index.active.map((r) => r.id));

const goals = [
  "pray-wudu",
  "arabic-letters",
  "quran-reading-tajweed",
  "memorize-quran",
  "understand-quran",
  "names-of-allah",
  "belief-halal-haram",
  "seerah",
  "find-mentor-community",
  "learn-arabic-language",
];
const languages = ["en", "ar", "ur"];
const skillSets: string[][] = [
  [],
  ["wudu", "prayer-movements"],
  ["letters-isolated"],
  ["letters-joined"],
  ["letters-joined", "basic-tajweed"],
  ["letters-joined", "word-meaning-short-surahs"],
  ["wudu"],
  ["tawhid-basics"],
  ["tawhid-basics", "core-rulings-food-money-daily"],
  ["letters-joined", "simple-grammar"],
  ["core-duas"],
  ["short-overview"],
  ["letters-joined", "short-surahs-by-ear"],
];
const times = [60, 150, 300];
const traditions: (Profile["tradition"] | undefined)[] = [undefined, "general", "hanafi", "shia"];

function makePersonas(): Profile[] {
  const personas: Profile[] = [];
  for (let i = 0; i < 50; i++) {
    const tradition = traditions[i % traditions.length];
    personas.push({
      niche: "islam",
      goal: goals[i % goals.length]!,
      language: languages[i % languages.length]!,
      skills: skillSets[Math.floor(i / 3) % skillSets.length]!,
      minutesPerWeek: times[i % times.length]!,
      formats: allFormats,
      ...(tradition ? { tradition } : {}),
    });
  }
  // Two explicit "odd combination" personas from the brief.
  personas[0] = {
    niche: "islam",
    goal: "quran-reading-tajweed",
    skills: ["wudu", "prayer-movements"], // can pray but can't read Arabic
    language: "en",
    minutesPerWeek: 90,
    formats: allFormats,
  };
  personas[1] = {
    niche: "islam",
    goal: "pray-wudu",
    skills: ["letters-joined", "word-meaning-short-surahs"], // reads Arabic but doesn't know prayer
    language: "en",
    minutesPerWeek: 60,
    formats: allFormats,
  };
  return personas;
}

const failingFetch = (async () => {
  throw new Error("AI unavailable");
}) as unknown as typeof fetch;

describe("plan persona suite (50 profiles)", () => {
  const personas = makePersonas();

  it("generates exactly 50 personas", () => {
    expect(personas).toHaveLength(50);
  });

  for (const [i, p] of personas.entries()) {
    it(`persona #${i}: goal=${p.goal} lang=${p.language} skills=[${p.skills.join(",")}]`, async () => {
      const plan = await buildPlan({ index, profile: p });

      for (const s of plan.steps) {
        expect(activeIds.has(s.resourceId), `unknown id ${s.resourceId}`).toBe(true);
      }
      expect(plan.steps.length).toBeLessThanOrEqual(MAX_STEPS);
      expect(plan.person).not.toBeNull();
      for (const s of plan.steps) {
        expect(index.byId.get(s.resourceId)!.status).toBe("active");
      }
      if (plan.person) {
        expect(index.byId.get(plan.person.resourceId)!.status).toBe("active");
      }
      // Prerequisites respected.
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
