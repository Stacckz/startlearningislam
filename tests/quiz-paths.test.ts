import { describe, it, expect } from "vitest";
import { answer, current, start, toProfile } from "../packages/quiz-engine/src/index";
import type { QuizState } from "../packages/quiz-engine/src/types";
import { makeQuizConfig } from "./quiz-helpers";

const config = makeQuizConfig();

/**
 * Depth-first walk of every choice-branch. Scale nodes are driven with a fixed
 * "somewhat" (score 2) strategy — their internal branching is covered by
 * next-item.test.ts and quiz-scale.test.ts.
 */
function walkAll(state: QuizState, goal: string, onEnd: (state: QuizState) => void): void {
  const view = current(state, config);
  if ("done" in view) {
    onEnd(state);
    return;
  }
  if (view.kind === "scale") {
    walkAll(answer(state, view.nodeId, { score: 2 }, config), goal, onEnd);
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
    for (const o of exclusive) {
      walkAll(answer(state, view.nodeId, [o.id], config), goal, onEnd);
    }
    for (const o of nonExclusive) {
      walkAll(answer(state, view.nodeId, [o.id], config), goal, onEnd);
    }
    if (nonExclusive.length > 0) {
      walkAll(answer(state, view.nodeId, nonExclusive.map((o) => o.id), config), goal, onEnd);
    }
  }
}

describe("every path ends in a valid profile with the right goal", () => {
  const startNode = config.nodes[config.start]!;
  if (startNode.type === "scale") throw new Error("start node must be a choice node");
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

  it("covered every goal that has a question path", () => {
    // goals.json includes 4 coming-soon goals with no question path yet.
    expect(goalsCovered.size).toBe(goalOptions.length);
  });

  it("walked a meaningful number of paths", () => {
    expect(pathCount).toBeGreaterThan(0);
  });

  it(`validated ${checked} completed paths`, () => {
    expect(checked).toBe(pathCount);
  });
});
