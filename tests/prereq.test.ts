import { describe, it, expect } from "vitest";
import { orderByPrereqs } from "../worker/src/logic/prereq";
import type { Resource } from "../worker/src/logic/types";

function res(over: Partial<Resource>): Resource {
  return {
    id: "x",
    url: "https://example.com/x",
    title: "x",
    creator: "c",
    summary: "s",
    topics: [],
    goals: ["prayer-wudu"],
    level: "beginner",
    prereq_skills: [],
    teaches_skills: [],
    language: "en",
    format: "video",
    est_hours: 1,
    cost: "free",
    registration_required: false,
    tradition: "general",
    region: null,
    reviewer: "r",
    added_on: "2026-11-01",
    last_checked: "2026-11-27",
    status: "active",
    failure_count: 0,
    notes: "",
    ...over,
  };
}

describe("orderByPrereqs", () => {
  it("places a prerequisite resource before its dependent", () => {
    const a = res({ id: "a", teaches_skills: ["wudu"] });
    const b = res({ id: "b", prereq_skills: ["wudu"], teaches_skills: ["salah"] });
    const ordered = orderByPrereqs([b, a], []);
    expect(ordered.map((r) => r.id).indexOf("a")).toBeLessThan(
      ordered.map((r) => r.id).indexOf("b"),
    );
  });

  it("treats known skills as already satisfied", () => {
    const a = res({ id: "a", teaches_skills: ["wudu"] });
    const b = res({ id: "b", prereq_skills: ["wudu"] });
    // If wudu is already known, b has no unmet prereqs and can come first.
    const ordered = orderByPrereqs([b, a], ["wudu"]);
    expect(ordered[0]!.id).toBe("b");
  });

  it("chains three resources in dependency order", () => {
    const a = res({ id: "a", teaches_skills: ["x"] });
    const b = res({ id: "b", prereq_skills: ["x"], teaches_skills: ["y"] });
    const c = res({ id: "c", prereq_skills: ["y"] });
    const ordered = orderByPrereqs([c, b, a], []);
    expect(ordered.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("never drops a resource whose prereq is unmet by the set", () => {
    const a = res({ id: "a", prereq_skills: ["nonexistent-skill"] });
    const b = res({ id: "b", teaches_skills: [] });
    const ordered = orderByPrereqs([a, b], []);
    expect(ordered).toHaveLength(2);
    expect(ordered.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("handles a cycle without dropping or infinite looping", () => {
    const a = res({ id: "a", prereq_skills: ["y"], teaches_skills: ["x"] });
    const b = res({ id: "b", prereq_skills: ["x"], teaches_skills: ["y"] });
    const ordered = orderByPrereqs([a, b], []);
    expect(ordered).toHaveLength(2);
  });

  it("returns empty for empty input", () => {
    expect(orderByPrereqs([], [])).toEqual([]);
  });
});
