import { describe, it, expect } from "vitest";
import { answer, current, skip, start, toProfile } from "../packages/quiz-engine/src/index";
import type { QuizState } from "../packages/quiz-engine/src/types";
import { makeQuizConfig } from "./quiz-helpers";

const config = makeQuizConfig();

/** Deterministic PRNG (mulberry32) so the property test is reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomAnswers(): void {
  const rand = mulberry32(12345);
  for (let trial = 0; trial < 300; trial++) {
    let s: QuizState = start(config);
    let guard = 0;
    for (;;) {
      const view = current(s, config);
      if ("done" in view) {
        // Completed: profile must validate.
        const profile = toProfile(s, config);
        expect(config.validation!.goals.includes(profile.goal)).toBe(true);
        expect(profile.skills.every((x) => config.validation!.skills.includes(x))).toBe(true);
        expect(profile.formats.every((x) => config.validation!.formats.includes(x))).toBe(true);
        expect(config.validation!.languages.includes(profile.language)).toBe(true);
        break;
      }
      if (++guard > 200) throw new Error("random walk: too many steps (cycle)");

      const node = view.kind === "scale" ? null : view.node;

      if (view.kind === "scale") {
        if (rand() < 0.25) {
          s = skip(s, config); // unsure
        } else {
          const score = Math.floor(rand() * 5);
          s = answer(s, view.nodeId, { score }, config);
        }
      } else if (view.canSkip && rand() < 0.4) {
        s = skip(s, config);
      } else if (node && node.type === "single") {
        const opt = node.options[Math.floor(rand() * node.options.length)]!;
        s = answer(s, view.nodeId, [opt.id], config);
      } else if (node) {
        const picked = node.options.filter(() => rand() < 0.5).map((o) => o.id);
        s = answer(s, view.nodeId, picked, config);
      }
      // State must always be in a valid position.
      expect(s.current === "END" || config.nodes[s.current]).toBeTruthy();
    }
  }
}

describe("property: random answer sequences", () => {
  it("always end in a valid profile or a valid current node", () => {
    randomAnswers();
  });
});
