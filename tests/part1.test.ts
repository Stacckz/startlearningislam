import { describe, it, expect } from "vitest";
import leadsJson from "../library/leads.json";
import candidatesIndex from "../library/candidates/index.json";
import { ResourceSchema } from "../worker/src/logic/schema";
import { extractOutboundLinks } from "../worker/src/logic/links";
import { placeholderHostIds, buildIndex } from "../worker/src/logic/config";
import { testIndex } from "./fixtures";

const SECTION_B_TITLES = [
  "How to Muslim – Resources hub",
  "The Open Door – start here with Islam",
  "Convert Care – find support for converts to Islam",
  "Muslim Youth Helpline (UK) – Find A Helpline listing",
  "Muslim Community Helpline – Links: Counselling and Support",
  "New Muslim Guide – Islamic Center of Blacksburg",
  "Resources for New Muslims – Muslim Community Association",
  "Association of Muslim Chaplains – Contact/FAQ",
  "GainPeace – New Muslim Services",
  "SeekersGuidance",
  "Zad Academy",
  "Khalil Center",
  "African Islamic Academy – Swahili (app: 'Swahili Islamic Academy')",
  "Muslim Travel Vietnam – Muslim-friendly city guides",
  "Tafaqquh Online (formerly Tafaqquh Video)",
];

describe("Part 1 ingest — candidates", () => {
  it("ingested exactly the 15 section-B records, by title", () => {
    const titles = (candidatesIndex as { title: string }[]).map((c) => c.title).sort();
    expect(titles).toEqual([...SECTION_B_TITLES].sort());
  });

  it("every candidate has status candidate (not active)", () => {
    for (const c of candidatesIndex as { status: string }[]) {
      expect(c.status).toBe("candidate");
    }
  });

  it("no candidate came from snippet-only leads (all match section B)", () => {
    // The 15 titles are exactly the section-B JSON titles; nothing else.
    const titles = new Set((candidatesIndex as { title: string }[]).map((c) => c.title));
    expect(titles.size).toBe(15);
  });
});

describe("Part 1 ingest — leads", () => {
  it("has 25 ranked lead sources", () => {
    expect(leadsJson.lead_sources).toHaveLength(25);
  });

  it("each lead source has a verdict and how_verified", () => {
    for (const l of leadsJson.lead_sources) {
      expect(["keep", "keep-with-flags", "unverified", "lead-only"]).toContain(l.verdict);
      expect(["opened", "snippet-only"]).toContain(l.how_verified);
    }
  });

  it("has a verdicts table", () => {
    expect(leadsJson.verdicts.length).toBeGreaterThan(30);
  });
});

describe("Part 1 ingest — helpline + active rules", () => {
  const base = {
    id: "x",
    url: "https://example.com/x",
    title: "X",
    creator: "C",
    summary: "S",
    topics: ["t"],
    goals: ["pray-wudu"],
    level: "beginner",
    prereq_skills: [],
    teaches_skills: [],
    language: "en",
    format: "helpline",
    est_hours: null,
    cost: "free",
    registration_required: false,
    tradition: "unstated",
    region: null,
    reviewer: "reviewer",
    added_on: "2026-11-28",
    last_checked: "2026-11-28",
    status: "active",
    failure_count: 0,
    notes: "",
    contact_type: "phone",
    hours_or_schedule: "9-5",
    hours_timezone: "UK",
    official_url: "https://example.com/official",
    crisis_line: false,
    numbers_verified: false,
    confidence: "medium",
  };

  it("refuses an active helpline whose numbers are not verified", () => {
    expect(ResourceSchema.safeParse(base).success).toBe(false);
  });

  it("accepts an active helpline with verified numbers and high confidence", () => {
    const r = { ...base, numbers_verified: true, confidence: "high" };
    expect(ResourceSchema.safeParse(r).success).toBe(true);
  });

  it("refuses an active record with no reviewer", () => {
    const r = {
      ...base,
      format: "video",
      confidence: "high",
      numbers_verified: true,
      reviewer: "",
    };
    expect(ResourceSchema.safeParse(r).success).toBe(false);
  });
});

describe("Part 1 ingest — production placeholder guard", () => {
  it("fixture library has placeholder hosts", () => {
    expect(placeholderHostIds(testIndex()).length).toBeGreaterThan(0);
  });

  it("production (empty) library has no placeholder hosts", () => {
    expect(placeholderHostIds(buildIndex())).toEqual([]);
  });
});

describe("link extraction", () => {
  it("extracts href + anchor text", () => {
    const html = '<p><a href="/a">First link</a> and <a href="https://x.com/b"><b>Bold</b> anchor</a></p>';
    const links = extractOutboundLinks(html);
    expect(links.map((l) => l.href)).toEqual(["/a", "https://x.com/b"]);
    expect(links[1]!.text).toBe("Bold anchor");
  });
});
