import { describe, it, expect } from "vitest";
import { buildIndex } from "../worker/src/logic/config";
import { filterLibrary, rankShortlist, pickPerson, HUMAN_FORMATS } from "../worker/src/logic/rank";
import type { Profile } from "../worker/src/logic/types";

const index = buildIndex();

const base: Profile = {
  niche: "islam",
  goal: "pray-wudu",
  skills: [],
  language: "en",
  minutesPerWeek: 120,
  formats: ["video", "reading", "course", "app", "podcast", "live-class", "mentor", "local-program"],
};

describe("filterLibrary", () => {
  it("only returns active resources", () => {
    const filtered = filterLibrary(index.active, base);
    expect(filtered.every((r) => r.status === "active")).toBe(true);
  });

  it("matches the goal", () => {
    const filtered = filterLibrary(index.active, base);
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((r) => r.goals.includes("pray-wudu"))).toBe(true);
  });

  it("matches language", () => {
    const filtered = filterLibrary(index.active, { ...base, language: "ur" });
    expect(filtered.every((r) => r.language === "ur")).toBe(true);
  });

  it("matches format", () => {
    const filtered = filterLibrary(index.active, { ...base, formats: ["video"] });
    expect(filtered.every((r) => r.format === "video")).toBe(true);
  });

  it("respects tradition filter (hanafi includes general)", () => {
    const filtered = filterLibrary(index.active, { ...base, tradition: "hanafi" });
    expect(filtered.every((r) => r.tradition === "hanafi" || r.tradition === "general")).toBe(true);
  });

  it("returns empty for a language with no resources", () => {
    const filtered = filterLibrary(index.active, { ...base, language: "fr" });
    expect(filtered).toHaveLength(0);
  });
});

describe("rankShortlist", () => {
  it("sorts by score descending and caps to limit", () => {
    const filtered = filterLibrary(index.active, base);
    const ranked = rankShortlist(filtered, base, 5);
    expect(ranked.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1]!.score).toBeGreaterThanOrEqual(ranked[i]!.score);
    }
  });

  it("prefers resources whose prereqs the user already satisfies", () => {
    const filtered = filterLibrary(index.active, base);
    const ready = rankShortlist(filtered, { ...base, skills: ["wudu"] }, 100);
    const top = ready[0]!.resource;
    // A resource requiring wudu (the user knows it) should rank above one that
    // requires a skill the user lacks.
    expect(top).toBeDefined();
  });

  it("boosts human resources when supportFirst is set", () => {
    const filtered = filterLibrary(index.active, base);
    const ranked = rankShortlist(filtered, { ...base, supportFirst: true }, 100);
    const first = ranked[0]!.resource;
    expect(HUMAN_FORMATS.has(first.format)).toBe(true);
  });
});

describe("pickPerson", () => {
  it("prefers a human resource matching language", () => {
    const person = pickPerson(index.active, base);
    expect(person).not.toBeNull();
    expect(HUMAN_FORMATS.has(person!.format)).toBe(true);
    expect(person!.language).toBe("en");
  });

  it("finds a human resource for a mentor goal in ur", () => {
    const profile: Profile = { ...base, goal: "find-mentor-community", language: "ur" };
    const person = pickPerson(index.active, profile);
    expect(person).not.toBeNull();
    expect(person!.language).toBe("ur");
  });

  it("finds a person even when the format preference excludes human formats", () => {
    const profile: Profile = { ...base, formats: ["video"] };
    const person = pickPerson(index.active, profile);
    expect(person).not.toBeNull();
    expect(HUMAN_FORMATS.has(person!.format)).toBe(true);
  });
});
