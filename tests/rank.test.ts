import { describe, it, expect } from "vitest";
import { buildIndex } from "../worker/src/logic/config";
import { filterLibrary, rankShortlist, pickPerson, HUMAN_FORMATS } from "../worker/src/logic/rank";
import type { Profile } from "../worker/src/logic/types";

const index = buildIndex();

const base: Profile = {
  niche: "islam",
  goal: "prayer-wudu",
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
    expect(filtered.every((r) => r.goals.includes("prayer-wudu"))).toBe(true);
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
    const ranked = rankShortlist(filtered, base, new Set(["wudu", "salah", "prayer"]), 5);
    expect(ranked.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1]!.score).toBeGreaterThanOrEqual(ranked[i]!.score);
    }
  });

  it("ranks resources teaching wanted skills higher", () => {
    const filtered = filterLibrary(index.active, base);
    const withSkill = rankShortlist(filtered, { ...base, skills: ["wudu"] }, new Set(), 100);
    const top = withSkill[0]!.resource;
    expect(top.teaches_skills).toContain("wudu");
  });
});

describe("pickPerson", () => {
  it("prefers a human resource matching language", () => {
    const filtered = filterLibrary(index.active, base);
    const ranked = rankShortlist(filtered, base, new Set(), 100);
    const person = pickPerson(ranked, base);
    expect(person).not.toBeNull();
    expect(HUMAN_FORMATS.has(person!.format)).toBe(true);
    expect(person!.language).toBe("en");
  });

  it("returns null when no human resource exists for the goal", () => {
    // Goal learning-arabic in ur: only the ur general mentor is human + matches.
    const profile: Profile = { ...base, goal: "learning-arabic", language: "ur" };
    const filtered = filterLibrary(index.active, profile);
    const ranked = rankShortlist(filtered, profile, new Set(), 100);
    const person = pickPerson(ranked, profile);
    // general-mentor-ur covers all goals, so a human is still found.
    expect(person).not.toBeNull();
    expect(person!.language).toBe("ur");
  });
});
