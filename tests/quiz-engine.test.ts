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
import type { QuizConfig } from "../packages/quiz-engine/src/types";
import { makeQuizConfig, driveToEnd } from "./quiz-helpers";

const real = makeQuizConfig();

// A small synthetic config for choice-node behavior (exclusive, skip, back).
function syntheticConfig(): QuizConfig {
  return {
    version: 1,
    start: "a",
    nodes: {
      a: {
        type: "single",
        prompt: "A?",
        options: [{ id: "a1", label: "A1", sets: { goal: "pray-wudu" }, next: "b" }],
      },
      b: {
        type: "multi",
        prompt: "B?",
        skippable: true,
        next: "c",
        options: [
          { id: "b1", label: "B1", adds: ["wudu"] },
          { id: "b-none", label: "None", adds: [], exclusive: true },
        ],
      },
      c: {
        type: "single",
        prompt: "C?",
        skippable: true,
        next: "END",
        options: [
          { id: "c1", label: "C1", sets: { language: "en" } },
          { id: "c2", label: "C2", sets: { language: "fr" } },
        ],
      },
    },
    validation: {
      goals: ["pray-wudu"],
      skills: ["wudu"],
      formats: ["video"],
      languages: ["en", "fr"],
      traditions: ["unstated"],
      regions: ["online"],
      defaults: { language: "en", minutesPerWeek: 60, tradition: "unstated", formats: [] },
    },
  };
}

describe("start", () => {
  it("starts at the start node", () => {
    const s = start(syntheticConfig());
    expect(s.current).toBe("a");
    expect(s.trail).toHaveLength(0);
  });

  it("throws on a missing start node", () => {
    expect(() => start({ version: 1, start: "nope", nodes: {} })).toThrow();
  });
});

describe("answer + current (choice nodes)", () => {
  it("advances via option-level next", () => {
    let s = start(syntheticConfig());
    s = answer(s, "a", ["a1"], syntheticConfig());
    expect(s.current).toBe("b");
  });

  it("throws when answering the wrong node", () => {
    const s = start(syntheticConfig());
    expect(() => answer(s, "b", ["b1"], syntheticConfig())).toThrow();
  });

  it("exclusive option clears the other selections", () => {
    let s = start(syntheticConfig());
    s = answer(s, "a", ["a1"], syntheticConfig());
    s = answer(s, "b", ["b1", "b-none"], syntheticConfig());
    expect(s.trail.find((e) => e.nodeId === "b")!).toEqual({ nodeId: "b", optionIds: ["b-none"] });
  });

  it("exclusive option does not add skills", () => {
    let s = start(syntheticConfig());
    s = answer(s, "a", ["a1"], syntheticConfig());
    s = answer(s, "b", ["b1", "b-none"], syntheticConfig());
    expect(toProfile(s, syntheticConfig()).skills).not.toContain("wudu");
  });
});

describe("skip", () => {
  it("skips a skippable choice node", () => {
    let s = start(syntheticConfig());
    s = answer(s, "a", ["a1"], syntheticConfig());
    s = skip(s, syntheticConfig()); // skip b
    expect(s.current).toBe("c");
  });

  it("throws on a non-skippable node", () => {
    const s = start(syntheticConfig()); // "a" is not skippable
    expect(() => skip(s, syntheticConfig())).toThrow();
  });
});

describe("back", () => {
  it("restores the previous answer and undoes its effects", () => {
    let s = start(syntheticConfig());
    s = answer(s, "a", ["a1"], syntheticConfig());
    s = answer(s, "b", ["b1"], syntheticConfig());
    s = back(s);
    const view = current(s, syntheticConfig());
    expect(view).not.toHaveProperty("done");
    if ("done" in view) return;
    expect(view.kind).toBe("choice");
    if (view.kind !== "choice") return;
    expect(view.nodeId).toBe("b");
    expect(view.selectedIds).toEqual(["b1"]);
    expect(toProfile(s, syntheticConfig()).skills).not.toContain("wudu");
  });

  it("cannot go back from the start", () => {
    const s = start(syntheticConfig());
    expect(back(s)).toEqual(s);
  });
});

describe("re-answering earlier discards later", () => {
  it("changing the goal drops the old path", () => {
    let s = start(syntheticConfig());
    s = answer(s, "a", ["a1"], syntheticConfig());
    s = answer(s, "b", ["b1"], syntheticConfig());
    s = back(s);
    s = back(s);
    expect(current(s, syntheticConfig())).toMatchObject({ nodeId: "a" });
    s = answer(s, "a", ["a1"], syntheticConfig());
    expect(s.trail.map((e) => e.nodeId)).toEqual(["a"]);
  });
});

describe("evaluateNext", () => {
  it("prefers option-level next", () => {
    const node = { type: "single" as const, prompt: "", options: [{ id: "a", label: "A", next: "X" }], next: "Y" };
    expect(evaluateNext(node, node.options[0], null)).toBe("X");
  });

  it("evaluates rules against the profile", () => {
    const node = {
      type: "single" as const,
      prompt: "",
      options: [{ id: "a", label: "A" }],
      next: { rules: [{ when: { goalIn: ["pray-wudu"] }, to: "T" }], default: "END" },
    };
    const profile = { goal: "pray-wudu", skills: [], language: "en", minutesPerWeek: 60, formats: [] };
    expect(evaluateNext(node, node.options[0], profile)).toBe("T");
    expect(evaluateNext(node, node.options[0], { ...profile, goal: "seerah" })).toBe("END");
  });
});

describe("progress", () => {
  it("reports step and aboutTotal", () => {
    const s = start(real);
    const p = progress(s, real);
    expect(p.step).toBe(1);
    expect(p.aboutTotal).toBeGreaterThanOrEqual(p.step);
    expect(p.maxTotal).toBeGreaterThanOrEqual(p.minTotal);
  });
});

describe("real config integration", () => {
  it("goal routes to the scale node", () => {
    let s = start(real);
    s = answer(s, "goal", ["pray-wudu"], real);
    expect(s.current).toBe("pray-wudu-check");
    expect(current(s, real)).toMatchObject({ kind: "scale", nodeId: "pray-wudu-check" });
  });

  it("a full run produces a valid profile", () => {
    let s = start(real);
    s = answer(s, "goal", ["seerah"], real);
    s = driveToEnd(real, s);
    const profile = toProfile(s, real);
    expect(profile.goal).toBe("seerah");
    expect(profile.language).toBe("en");
    expect(profile.minutesPerWeek).toBe(60);
    expect(profile.formats).toEqual([]);
    expect(profile.tradition).toBe("unstated");
  });
});

describe("serialize / restore", () => {
  it("round-trips state", () => {
    let s = start(syntheticConfig());
    s = answer(s, "a", ["a1"], syntheticConfig());
    const restored = restore(syntheticConfig(), serialize(s));
    expect(restored.current).toBe("b");
    expect(restored.trail).toEqual(s.trail);
  });

  it("returns a fresh start on version mismatch", () => {
    const saved = JSON.stringify({ version: 999, trail: [], current: "language", pending: null, scale: null });
    expect(restore(real, saved).current).toBe("goal");
  });

  it("returns a fresh start on corrupt JSON", () => {
    expect(restore(real, "not json").current).toBe("goal");
  });
});
