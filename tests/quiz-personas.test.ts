import { describe, it, expect } from "vitest";
import { answer, current, skip, start, toProfile } from "../packages/quiz-engine/src/index";
import type { Profile, QuizState } from "../packages/quiz-engine/src/types";
import { makeQuizConfig } from "./quiz-helpers";

const config = makeQuizConfig();

interface Persona {
  name: string;
  steps: Record<string, (string | number)[]>;
  expect: {
    goal: string;
    skills?: string[];
    skillsContains?: string[];
    noSkills?: boolean;
    formats?: string[];
    supportFirst?: boolean;
    region?: string;
    minutesPerWeek?: number;
  };
}

function run(steps: Record<string, (string | number)[]>): Profile {
  let s: QuizState = start(config);
  const goal = steps["goal"]![0] as string;
  s = answer(s, "goal", [goal], config);
  let guard = 0;
  for (;;) {
    const view = current(s, config);
    if ("done" in view) break;
    if (++guard > 200) throw new Error("run: too many steps");
    if (view.kind === "scale") {
      const scores = (steps[view.nodeId] ?? []) as number[];
      const answered = s.scale?.history.length ?? 0;
      if (answered < scores.length) {
        s = answer(s, view.nodeId, { score: scores[answered]! }, config);
      } else {
        s = skip(s, config);
      }
    } else if (steps[view.nodeId]) {
      s = answer(s, view.nodeId, steps[view.nodeId] as string[], config);
    } else if (view.canSkip) {
      s = skip(s, config);
    } else {
      s = answer(s, view.nodeId, [view.node.options[0]!.id], config);
    }
  }
  return toProfile(s, config);
}

const personas: Persona[] = [
  { name: "can pray but no Arabic", steps: { goal: ["pray-wudu"], "pray-wudu-check": [4, 4], "pray-wudu-arabic": ["nothing-yet"] }, expect: { goal: "pray-wudu", skills: ["wudu"] } },
  { name: "reads Arabic but doesn't know prayer", steps: { goal: ["pray-wudu"], "pray-wudu-check": [0], "pray-wudu-arabic": ["can-read"] }, expect: { goal: "pray-wudu", skills: ["fatiha", "letters-joined", "short-surahs"] } },
  { name: "wants Quran memorization with no Arabic", steps: { goal: ["memorize-quran"], "memorize-check": [0], "memorize-method": ["by-ear"] }, expect: { goal: "memorize-quran", noSkills: true, formats: ["podcast"] } },
  { name: "memorizer who reads and likes both", steps: { goal: ["memorize-quran"], "memorize-check": [4, 4], "memorize-method": ["both"] }, expect: { goal: "memorize-quran", formats: ["podcast", "reading"] } },
  { name: "busy commuter wanting audio seerah", steps: { goal: ["seerah"], "formats": ["podcast"], "time": ["little"] }, expect: { goal: "seerah", formats: ["podcast"], minutesPerWeek: 60 } },
  { name: "wants a mentor online only", steps: { goal: ["find-mentor-community"], "mentor-location": ["online"] }, expect: { goal: "find-mentor-community", region: "online" } },
  { name: "wants support first", steps: { goal: ["find-mentor-community"], "mentor-support": ["support-first"] }, expect: { goal: "find-mentor-community", supportFirst: true } },
  { name: "local mosque in the US", steps: { goal: ["find-mentor-community"], "mentor-kind": ["local"], "mentor-location": ["us"] }, expect: { goal: "find-mentor-community", region: "us", skills: ["find-masjid-or-group"] } },
  { name: "knows letters, learning to join them", steps: { goal: ["arabic-letters"], "arabic-letters-check": [4, 4] }, expect: { goal: "arabic-letters" } },
  { name: "new to Arabic letters", steps: { goal: ["arabic-letters"], "arabic-letters-check": [0] }, expect: { goal: "arabic-letters", noSkills: true } },
  { name: "reading Quran slowly", steps: { goal: ["quran-reading-tajweed"], "quran-reading-check": [2, 2], "quran-reading-follow": ["slowly"] }, expect: { goal: "quran-reading-tajweed", skills: ["letters-joined"] } },
  { name: "reads fluently, wants tajweed", steps: { goal: ["quran-reading-tajweed"], "quran-reading-check": [4, 4], "quran-reading-follow": ["fluently"] }, expect: { goal: "quran-reading-tajweed", skillsContains: ["fluent-reading"] } },
  { name: "understand Quran, reads Arabic", steps: { goal: ["understand-quran"], "understand-check": [4, 4], "understand-follow": ["yes"] }, expect: { goal: "understand-quran", skillsContains: ["read-translation"] } },
  { name: "understand Quran, translation only", steps: { goal: ["understand-quran"], "understand-check": [0], "understand-follow": ["yes"] }, expect: { goal: "understand-quran", skills: ["read-translation"] } },
  { name: "names of Allah, knows tawhid", steps: { goal: ["names-of-allah"], "names-check": [4, 4] }, expect: { goal: "names-of-allah" } },
  { name: "belief, pillars known, food matters", steps: { goal: ["belief-halal-haram"], "belief-check": [4, 4], "belief-area": ["food"] }, expect: { goal: "belief-halal-haram" } },
  { name: "belief, halal/haram beginner", steps: { goal: ["belief-halal-haram"], "belief-check": [0], "belief-area": ["money"] }, expect: { goal: "belief-halal-haram", noSkills: true } },
  { name: "seerah overview known", steps: { goal: ["seerah"], "seerah-check": [4, 4] }, expect: { goal: "seerah" } },
  { name: "Arabic language, knows letters", steps: { goal: ["learn-arabic-language"], "arabic-language-check": [0, 0, 2, 4], "arabic-language-focus": ["quran"] }, expect: { goal: "learn-arabic-language", skillsContains: ["letters-joined"] } },
  { name: "Arabic language, complete beginner", steps: { goal: ["learn-arabic-language"], "arabic-language-check": [0], "arabic-language-focus": ["speak"] }, expect: { goal: "learn-arabic-language", noSkills: true } },
];

describe("quiz persona suite (20 people)", () => {
  it("has at least 20 personas", () => {
    expect(personas.length).toBeGreaterThanOrEqual(20);
  });

  for (const p of personas) {
    it(`${p.name}`, () => {
      const profile = run(p.steps);
      expect(profile.goal).toBe(p.expect.goal);
      if (p.expect.skills) expect(profile.skills).toEqual([...p.expect.skills].sort());
      if (p.expect.skillsContains) {
        for (const s of p.expect.skillsContains) expect(profile.skills).toContain(s);
      }
      if (p.expect.noSkills) expect(profile.skills).toEqual([]);
      if (p.expect.formats) expect(profile.formats).toEqual([...p.expect.formats].sort());
      if (p.expect.supportFirst !== undefined) expect(profile.supportFirst).toBe(p.expect.supportFirst);
      if (p.expect.region !== undefined) expect(profile.region).toBe(p.expect.region);
      if (p.expect.minutesPerWeek !== undefined) expect(profile.minutesPerWeek).toBe(p.expect.minutesPerWeek);
    });
  }
});
