import { describe, it, expect } from "vitest";
import { answer, back, current, skip, start, toProfile } from "../packages/quiz-engine/src/index";
import type { QuizConfig, QuizState } from "../packages/quiz-engine/src/types";
import { makeQuizConfig } from "./quiz-helpers";

const config = makeQuizConfig();

function scaleState(nodeId: string, probe: { index: number; score: number | null }[]): QuizState {
  return {
    version: config.version,
    trail: [{ nodeId: "goal", optionIds: ["arabic-letters"] }, { nodeId, probe: probe.map((p) => ({ index: p.index, score: p.score, unsure: p.score === null })) }],
    current: "END",
    pending: null,
    scale: null,
  };
}

describe("scale probe — engine behavior", () => {
  it("answers an item and advances within the scale node", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    const first = current(s, config);
    expect(first).toMatchObject({ kind: "scale", nodeId: "pray-wudu-check" });
    if (!("kind" in first) || first.kind !== "scale") return;
    const itemId1 = first.itemId;
    s = answer(s, "pray-wudu-check", { score: 4 }, config);
    const second = current(s, config);
    expect(second).toMatchObject({ kind: "scale" });
    if (!("kind" in second) || second.kind !== "scale") return;
    expect(second.itemId).not.toBe(itemId1);
  });

  it("skip means unsure", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = skip(s, config);
    // Still on the scale node, one item answered as unsure.
    expect(s.scale?.history).toHaveLength(1);
    expect(s.scale?.history[0]!.unsure).toBe(true);
  });

  it("never exceeds maxQuestions", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    for (let i = 0; i < 10; i++) {
      const view = current(s, config);
      if ("done" in view) break;
      if (view.kind !== "scale") break;
      s = answer(s, view.nodeId, { score: 4 }, config);
    }
    // The scale node completed (advanced past pray-wudu-check) within maxQuestions.
    expect(s.current).not.toBe("pray-wudu-check");
  });

  it("two unsure answers complete the scale with needsOverview", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = skip(s, config); // unsure
    s = skip(s, config); // unsure
    // After 2 unsure, the scale completes.
    expect(s.current).not.toBe("pray-wudu-check");
    const profile = toProfile(s, config);
    expect(profile.needsOverview).toBe(true);
  });

  it("back undoes the last probe answer", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = answer(s, "pray-wudu-check", { score: 4 }, config);
    const before = s.scale!.history.length;
    s = back(s);
    expect(s.scale!.history).toHaveLength(before - 1);
  });

  it("back then a different answer recomputes (no mutation of old branches)", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = answer(s, "pray-wudu-check", { score: 4 }, config);
    s = back(s);
    s = answer(s, "pray-wudu-check", { score: 0 }, config);
    // The second item's history reflects the edited first answer.
    expect(s.scale!.history[0]!.score).toBe(0);
  });
});

describe("scale probe — placement outputs (toProfile)", () => {
  it("adds skills for score >= 3", () => {
    const s = scaleState("arabic-letters-check", [
      { index: 0, score: 4 }, // letters-isolated
    ]);
    const profile = toProfile(s, config);
    expect(profile.skills).toContain("letters-isolated");
  });

  it("does not add skills for score < 3", () => {
    const s = scaleState("arabic-letters-check", [{ index: 0, score: 2 }]);
    expect(toProfile(s, config).skills).not.toContain("letters-isolated");
  });

  it("outlier: high-index score 4 after a low-index score 1 is excluded", () => {
    // index 0 scored 1 (letters-isolated), index 4 scored 4 (short-vowels).
    // The short-vowels item is an outlier (a lower item scored <= 1).
    const s = scaleState("arabic-letters-check", [
      { index: 0, score: 1 },
      { index: 4, score: 4 },
    ]);
    const profile = toProfile(s, config);
    expect(profile.skills).not.toContain("short-vowels");
  });

  it("level band from mean score", () => {
    const beginner = scaleState("arabic-letters-check", [{ index: 0, score: 0 }]);
    expect(toProfile(beginner, config).level).toBe("beginner");

    const confident = scaleState("arabic-letters-check", [
      { index: 0, score: 4 },
      { index: 1, score: 4 },
    ]);
    expect(toProfile(confident, config).level).toBe("confident");
  });

  it("needsOverview is false with fewer than 2 unsure", () => {
    const s = scaleState("arabic-letters-check", [{ index: 0, score: 3 }]);
    expect(toProfile(s, config).needsOverview).toBeFalsy();
  });

  it("needsOverview is true with 2 unsure", () => {
    const s = scaleState("arabic-letters-check", [
      { index: 0, score: null },
      { index: 1, score: null },
    ]);
    expect(toProfile(s, config).needsOverview).toBe(true);
  });
});
