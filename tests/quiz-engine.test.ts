import { describe, it, expect } from "vitest";
import {
  answer,
  back,
  current,
  evaluateNext,
  progress,
  restore,
  serialize,
  skip,
  start,
  toProfile,
} from "../packages/quiz-engine/src/index";
import { makeQuizConfig, driveToEnd } from "./quiz-helpers";

const config = makeQuizConfig();

describe("start", () => {
  it("starts at the goal node", () => {
    const s = start(config);
    expect(s.current).toBe("goal");
    expect(s.trail).toHaveLength(0);
  });

  it("throws on a config with a missing start node", () => {
    expect(() => start({ version: 1, start: "nope", nodes: {} })).toThrow();
  });
});

describe("answer + current", () => {
  it("advances from goal to the goal-specific path", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    expect(s.current).toBe("pray-wudu-check");
  });

  it("throws when answering the wrong node", () => {
    const s = start(config);
    expect(() => answer(s, "language", ["en"], config)).toThrow();
  });

  it("exclusive option clears the other selections", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    // Select both a skill and the exclusive "None of these yet".
    s = answer(s, "pray-wudu-check", ["can-wudu", "none-yet"], config);
    // After answering, the trail should hold only the exclusive option.
    expect(s.trail.find((e) => e.nodeId === "pray-wudu-check")!.optionIds).toEqual(["none-yet"]);
  });

  it("exclusive option does not add skills", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = answer(s, "pray-wudu-check", ["can-wudu", "none-yet"], config);
    const profile = toProfile(s, config);
    expect(profile.skills).not.toContain("wudu");
  });
});

describe("skip", () => {
  it("skips a skippable node", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = skip(s, config);
    expect(s.current).toBe("pray-wudu-arabic");
  });

  it("throws on a non-skippable node", () => {
    const s = start(config); // goal node is not skippable
    expect(() => skip(s, config)).toThrow();
  });
});

describe("back", () => {
  it("restores the previous answer (pending) and undoes its effects", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = answer(s, "pray-wudu-check", ["can-wudu"], config);
    s = back(s);
    // Now at pray-wudu-check, with the previous selection restored for editing.
    const view = current(s, config);
    expect(view).not.toHaveProperty("done");
    if ("done" in view) return;
    expect(view.nodeId).toBe("pray-wudu-check");
    expect(view.selectedIds).toEqual(["can-wudu"]);
    // The skill is no longer committed.
    expect(toProfile(s, config).skills).not.toContain("wudu");
  });

  it("cannot go back from the start", () => {
    const s = start(config);
    expect(back(s)).toEqual(s);
  });
});

describe("re-answering earlier discards later", () => {
  it("changing the goal drops the old path", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    s = answer(s, "pray-wudu-check", ["can-wudu"], config);
    s = answer(s, "pray-wudu-arabic", ["fatiha-only"], config);
    // Back to the goal and pick a different goal.
    s = back(s);
    s = back(s);
    s = back(s);
    expect(current(s, config)).toMatchObject({ nodeId: "goal" });
    s = answer(s, "goal", ["seerah"], config);
    expect(s.current).toBe("seerah-check");
    // The old pray-wudu answers are gone.
    expect(s.trail.map((e) => e.nodeId)).toEqual(["goal"]);
  });
});

describe("evaluateNext", () => {
  it("prefers option-level next", () => {
    const node = { type: "single" as const, prompt: "", options: [{ id: "a", label: "A", next: "X" }], next: "Y" };
    expect(evaluateNext(node, node.options[0], null)).toBe("X");
  });

  it("falls back to node-level next string", () => {
    const node = { type: "single" as const, prompt: "", options: [{ id: "a", label: "A" }], next: "Y" };
    expect(evaluateNext(node, node.options[0], null)).toBe("Y");
  });

  it("evaluates rules against the profile", () => {
    const node = {
      type: "single" as const,
      prompt: "",
      options: [{ id: "a", label: "A" }],
      next: { rules: [{ when: { goalIn: ["pray-wudu"] }, to: "T" }], default: "END" },
    };
    expect(evaluateNext(node, node.options[0], { goal: "pray-wudu", skills: [], language: "en", minutesPerWeek: 60, formats: [] })).toBe("T");
    expect(evaluateNext(node, node.options[0], { goal: "seerah", skills: [], language: "en", minutesPerWeek: 60, formats: [] })).toBe("END");
  });
});

describe("progress", () => {
  it("reports step and an aboutTotal", () => {
    const s = start(config);
    const p = progress(s, config);
    expect(p.step).toBe(1);
    expect(p.aboutTotal).toBeGreaterThanOrEqual(p.step);
    expect(p.maxTotal).toBeGreaterThanOrEqual(p.minTotal);
  });
});

describe("toProfile defaults", () => {
  it("applies defaults for skipped optional questions", () => {
    let s = start(config);
    s = answer(s, "goal", ["seerah"], config);
    s = driveToEnd(config, s);
    const profile = toProfile(s, config);
    expect(profile.goal).toBe("seerah");
    expect(profile.language).toBe("en");
    expect(profile.minutesPerWeek).toBe(60);
    expect(profile.formats).toEqual([]);
    expect(profile.tradition).toBe("unstated");
  });
});

describe("serialize / restore", () => {
  it("round-trips state", () => {
    let s = start(config);
    s = answer(s, "goal", ["pray-wudu"], config);
    const restored = restore(config, serialize(s));
    expect(restored.current).toBe("pray-wudu-check");
    expect(restored.trail).toEqual(s.trail);
  });

  it("returns a fresh start on version mismatch", () => {
    const saved = JSON.stringify({ version: 999, trail: [], current: "language", pending: null });
    const restored = restore(config, saved);
    expect(restored.current).toBe("goal");
    expect(restored.trail).toHaveLength(0);
  });

  it("returns a fresh start on corrupt JSON", () => {
    expect(restore(config, "not json").current).toBe("goal");
  });
});
