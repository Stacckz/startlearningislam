import { describe, it, expect } from "vitest";
import { ResourceSchema, PlanRequestSchema, LibrarySchema } from "../worker/src/logic/schema";

const baseResource = {
  id: "test-resource",
  url: "https://example.com/test",
  title: "Test Resource",
  creator: "Test Creator",
  summary: "A test resource.",
  topics: ["topic"],
  goals: ["prayer-wudu"],
  level: "beginner",
  prereq_skills: [],
  teaches_skills: ["wudu"],
  language: "en",
  format: "video",
  est_hours: 1,
  cost: "free",
  registration_required: false,
  tradition: "general",
  region: null,
  reviewer: "tester",
  added_on: "2026-11-01",
  last_checked: "2026-11-27",
  status: "active",
  failure_count: 0,
  notes: "",
};

describe("ResourceSchema", () => {
  it("accepts a valid resource", () => {
    expect(ResourceSchema.safeParse(baseResource).success).toBe(true);
  });

  it("rejects an invalid URL", () => {
    const r = { ...baseResource, url: "not-a-url" };
    expect(ResourceSchema.safeParse(r).success).toBe(false);
  });

  it("rejects a summary over 280 chars", () => {
    const r = { ...baseResource, summary: "x".repeat(281) };
    expect(ResourceSchema.safeParse(r).success).toBe(false);
  });

  it("rejects an unknown format", () => {
    const r = { ...baseResource, format: "cassette" };
    expect(ResourceSchema.safeParse(r).success).toBe(false);
  });

  it("rejects an invalid id (uppercase/spaces)", () => {
    expect(ResourceSchema.safeParse({ ...baseResource, id: "Bad ID" }).success).toBe(false);
    expect(ResourceSchema.safeParse({ ...baseResource, id: "Bad-ID" }).success).toBe(false);
  });

  it("rejects unknown extra fields (strict)", () => {
    const r = { ...baseResource, injected: true };
    expect(ResourceSchema.safeParse(r).success).toBe(false);
  });

  it("rejects a negative failure_count", () => {
    expect(ResourceSchema.safeParse({ ...baseResource, failure_count: -1 }).success).toBe(false);
  });

  it("rejects an invalid status", () => {
    expect(ResourceSchema.safeParse({ ...baseResource, status: "banned" }).success).toBe(false);
  });
});

describe("LibrarySchema", () => {
  it("requires unique-shaped resources and a niche", () => {
    expect(
      LibrarySchema.safeParse({ niche: "islam", resources: [baseResource] }).success,
    ).toBe(true);
  });
});

describe("PlanRequestSchema", () => {
  const valid = {
    niche: "islam",
    goal: "prayer-wudu",
    skills: ["wudu"],
    language: "en",
    minutesPerWeek: 120,
    formats: ["video", "reading"],
  };

  it("accepts a valid request", () => {
    expect(PlanRequestSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects free-text fields not in the schema", () => {
    expect(
      PlanRequestSchema.safeParse({ ...valid, identity: "I am a new Muslim" }).success,
    ).toBe(false);
  });

  it("rejects an empty formats array", () => {
    expect(PlanRequestSchema.safeParse({ ...valid, formats: [] }).success).toBe(false);
  });

  it("rejects a non-enum goal that is free text", () => {
    expect(
      PlanRequestSchema.safeParse({ ...valid, goal: "teach me everything please" }).success,
    ).toBe(false);
  });

  it("rejects negative minutes", () => {
    expect(PlanRequestSchema.safeParse({ ...valid, minutesPerWeek: -5 }).success).toBe(false);
  });
});
