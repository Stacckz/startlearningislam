import { describe, it, expect } from "vitest";
import { answer, current, skip, start, toProfile } from "../packages/quiz-engine/src/index";
import type { Profile, QuizConfig, QuizState } from "../packages/quiz-engine/src/types";
import { makeQuizConfig } from "./quiz-helpers";

const config = makeQuizConfig();

interface Persona {
  name: string;
  steps: Record<string, string[]>;
  expect: Partial<Profile> & { goal: string };
}

/** Run the quiz, applying the given steps, skipping optional questions. */
function run(steps: Record<string, string[]>): Profile {
  let s: QuizState = start(config);
  const goal = steps["goal"]![0]!;
  s = answer(s, "goal", [goal], config);
  let guard = 0;
  for (;;) {
    const view = current(s, config);
    if ("done" in view) break;
    if (++guard > 100) throw new Error("run: too many steps");
    if (steps[view.nodeId]) {
      s = answer(s, view.nodeId, steps[view.nodeId]!, config);
    } else if (view.canSkip) {
      s = skip(s, config);
    } else {
      s = answer(s, view.nodeId, [view.node.options[0]!.id], config);
    }
  }
  return toProfile(s, config);
}

const personas: Persona[] = [
  { name: "can pray but no Arabic", steps: { goal: ["pray-wudu"], "pray-wudu-check": ["can-wudu", "know-positions", "know-fatiha"], "pray-wudu-arabic": ["nothing-yet"] }, expect: { goal: "pray-wudu", skills: ["fatiha", "prayer-movements", "wudu"] } },
  { name: "reads Arabic but doesn't know prayer", steps: { goal: ["pray-wudu"], "pray-wudu-check": ["none-yet"], "pray-wudu-arabic": ["can-read"] }, expect: { goal: "pray-wudu", skills: ["fatiha", "letters-joined", "short-surahs"] } },
  { name: "wants Quran memorization with no Arabic", steps: { goal: ["memorize-quran"], "memorize-check": ["none-yet"], "memorize-method": ["by-ear"] }, expect: { goal: "memorize-quran", skills: [], formats: ["podcast"] } },
  { name: "memorizer who reads and likes both", steps: { goal: ["memorize-quran"], "memorize-check": ["read-fluently", "know-fatiha"], "memorize-method": ["both"] }, expect: { goal: "memorize-quran", skills: ["fatiha", "fluent-reading"], formats: ["podcast", "reading"] } },
  { name: "busy commuter wanting audio seerah", steps: { goal: ["seerah"], "formats": ["podcast"], "time": ["little"] }, expect: { goal: "seerah", formats: ["podcast"], minutesPerWeek: 60 } },
  { name: "wants a mentor online only", steps: { goal: ["find-mentor-community"], "mentor-location": ["online"] }, expect: { goal: "find-mentor-community", region: "online" } },
  { name: "wants support first", steps: { goal: ["find-mentor-community"], "mentor-support": ["support-first"] }, expect: { goal: "find-mentor-community", supportFirst: true } },
  { name: "local mosque in the US", steps: { goal: ["find-mentor-community"], "mentor-kind": ["local"], "mentor-location": ["us"] }, expect: { goal: "find-mentor-community", region: "us", skills: ["find-masjid-or-group"] } },
  { name: "knows letters, learning to join them", steps: { goal: ["arabic-letters"], "arabic-letters-check": ["letters-alone"] }, expect: { goal: "arabic-letters", skills: ["letters-isolated"] } },
  { name: "new to Arabic letters", steps: { goal: ["arabic-letters"], "arabic-letters-check": ["none-yet"] }, expect: { goal: "arabic-letters", skills: [] } },
  { name: "reading Quran slowly", steps: { goal: ["quran-reading-tajweed"], "quran-reading-check": ["joined-words"], "quran-reading-follow": ["slowly"] }, expect: { goal: "quran-reading-tajweed", skills: ["letters-joined"] } },
  { name: "reads fluently, wants tajweed", steps: { goal: ["quran-reading-tajweed"], "quran-reading-check": ["vowels"], "quran-reading-follow": ["fluently"] }, expect: { goal: "quran-reading-tajweed", skills: ["fluent-reading", "short-vowels"] } },
  { name: "understand Quran, reads Arabic", steps: { goal: ["understand-quran"], "understand-check": ["read-arabic"], "understand-follow": ["yes"] }, expect: { goal: "understand-quran", skills: ["letters-joined", "read-translation"] } },
  { name: "understand Quran, translation only", steps: { goal: ["understand-quran"], "understand-check": ["none-yet"], "understand-follow": ["yes"] }, expect: { goal: "understand-quran", skills: ["read-translation"] } },
  { name: "names of Allah, knows tawhid", steps: { goal: ["names-of-allah"], "names-check": ["know-tawhid"] }, expect: { goal: "names-of-allah", skills: ["tawhid-basics"] } },
  { name: "belief, pillars known, food matters", steps: { goal: ["belief-halal-haram"], "belief-check": ["pillars-faith", "pillars-islam"], "belief-area": ["food"] }, expect: { goal: "belief-halal-haram", skills: ["pillars-faith", "pillars-islam"] } },
  { name: "belief, halal/haram beginner", steps: { goal: ["belief-halal-haram"], "belief-check": ["none-yet"], "belief-area": ["money"] }, expect: { goal: "belief-halal-haram", skills: [] } },
  { name: "seerah overview known", steps: { goal: ["seerah"], "seerah-check": ["know-overview"] }, expect: { goal: "seerah", skills: ["short-overview"] } },
  { name: "Arabic language, knows letters", steps: { goal: ["learn-arabic-language"], "arabic-language-check": ["know-letters"], "arabic-language-focus": ["quran"] }, expect: { goal: "learn-arabic-language", skills: ["letters-joined"] } },
  { name: "Arabic language, complete beginner, speaking focus", steps: { goal: ["learn-arabic-language"], "arabic-language-check": ["none-yet"], "arabic-language-focus": ["speak"] }, expect: { goal: "learn-arabic-language", skills: [] } },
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
      if (p.expect.formats) expect(profile.formats).toEqual([...p.expect.formats].sort());
      if (p.expect.supportFirst !== undefined) expect(profile.supportFirst).toBe(p.expect.supportFirst);
      if (p.expect.region !== undefined) expect(profile.region).toBe(p.expect.region);
      if (p.expect.minutesPerWeek !== undefined) expect(profile.minutesPerWeek).toBe(p.expect.minutesPerWeek);
      if (p.expect.tradition !== undefined) expect(profile.tradition).toBe(p.expect.tradition);
      if (p.expect.language !== undefined) expect(profile.language).toBe(p.expect.language);
    });
  }
});

describe("quiz config used by the suite", () => {
  it("has a validation object", () => {
    expect(config.validation).toBeDefined();
  });
});
