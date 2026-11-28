import { describe, it, expect } from "vitest";
import { answer, current, start, toProfile } from "../packages/quiz-engine/src/index";
import type { QuizConfig, QuizState } from "../packages/quiz-engine/src/types";
import { makeQuizConfig } from "./quiz-helpers";

const config = makeQuizConfig();

/**
 * Depth-first walk of every path. For multi nodes we test: the exclusive
 * "none" option, each single option, and all options together. Every path must
 * end in a valid profile with the goal the user selected at the start.
 */
function walkAll(state: QuizState, goal: string, onEnd: (state: QuizState) => void): void {
  const view = current(state, config);
  if ("done" in view) {
    onEnd(state);
    return;
  }

  const node = view.node;
  if (node.type === "single") {
    for (const opt of node.options) {
      walkAll(answer(state, view.nodeId, [opt.id], config), goal, onEnd);
    }
  } else {
    const exclusive = node.options.filter((o) => o.exclusive);
    const nonExclusive = node.options.filter((o) => !o.exclusive);

    // "none" via the exclusive option (e.g. "None of these yet").
    for (const o of exclusive) {
      walkAll(answer(state, view.nodeId, [o.id], config), goal, onEnd);
    }
    // each single option.
    for (const o of nonExclusive) {
      walkAll(answer(state, view.nodeId, [o.id], config), goal, onEnd);
    }
    // all options together.
    if (nonExclusive.length > 0) {
      walkAll(answer(state, view.nodeId, nonExclusive.map((o) => o.id), config), goal, onEnd);
    }
  }
}

describe("every path ends in a valid profile with the right goal", () => {
  const startNode = config.nodes[config.start]!;
  const goalOptions = startNode.options.filter((o) => o.sets && typeof o.sets.goal === "string");

  let pathCount = 0;
  let checked = 0;
  const goalsCovered = new Set<string>();

  for (const goalOpt of goalOptions) {
    const goal = goalOpt.sets!.goal as string;
    goalsCovered.add(goal);
    walkAll(answer(start(config), config.start, [goalOpt.id], config), goal, (s) => {
      pathCount++;
      const profile = toProfile(s, config);
      expect(profile.goal).toBe(goal);
      expect(profile.skills.every((x) => config.validation!.skills.includes(x))).toBe(true);
      expect(profile.formats.every((x) => config.validation!.formats.includes(x))).toBe(true);
      expect(config.validation!.languages.includes(profile.language)).toBe(true);
      checked++;
    });
  }

  it("covered every goal", () => {
    expect(goalsCovered.size).toBe(config.validation!.goals.length);
  });

  it("walked a meaningful number of paths", () => {
    expect(pathCount).toBeGreaterThan(0);
  });

  it(`validated ${checked} completed paths`, () => {
    expect(checked).toBe(pathCount);
  });
});
