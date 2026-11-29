// Weekly discovery: finds candidate resources via Brave Search + RSS feeds,
// dedupes, classifies each with Gemini, and writes one JSON per candidate to
// library/candidates/. Nothing is published without human review.
//
//   npm run discovery
//
// Requires: BRAVE_API_KEY (search) and/or GEMINI_API_KEY (classify). Runs
// against the seed queries in config/islam/seed-queries.json.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { XMLParser } from "fast-xml-parser";
import * as cheerio from "cheerio";
import { Readability } from "@mozilla/readability";
import { SeedQueriesSchema } from "../worker/src/logic/schema";
import { extractOutboundLinks } from "../worker/src/logic/links";

const ROOT = resolve(process.cwd());
const UA = "StartLearningIslamBot/0.1 (+https://startlearningislam.com; contact: hello@startlearningislam.com)";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const seed = SeedQueriesSchema.parse(
  JSON.parse(readFileSync(resolve(ROOT, "config/islam/seed-queries.json"), "utf8")),
);

function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    u.hash = "";
    if (u.hostname.startsWith("www.")) u.hostname = u.hostname.slice(4);
    return u.toString();
  } catch {
    return null;
  }
}

function blacklisted(url: string): boolean {
  const host = new URL(url).hostname;
  return seed.blacklist_domains.some((d) => host === d || host.endsWith("." + d));
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow" });
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  }
}

async function braveSearch(query: string): Promise<string[]> {
  const key = process.env.BRAVE_API_KEY;
  if (!key) return [];
  const resp = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`,
    { headers: { "X-Subscription-Token": key, "User-Agent": UA } },
  );
  if (!resp.ok) return [];
  const data = (await resp.json()) as { web?: { results?: { url?: string }[] } };
  return (data.web?.results ?? []).map((r) => r.url).filter((u): u is string => !!u);
}

async function rssLinks(feed: string): Promise<string[]> {
  const xml = await fetchText(feed);
  if (!xml) return [];
  try {
    const parser = new XMLParser({ ignoreAttributes: true });
    const doc = parser.parse(xml);
    const items = (doc?.rss?.channel?.item ?? doc?.feed?.entry ?? []) as unknown[];
    return (Array.isArray(items) ? items : []).slice(0, 20).map((it) => (it as { link?: string })?.link ?? "").filter(Boolean);
  } catch {
    return [];
  }
}

function extractArticle(html: string): { title: string; text: string } | null {
  try {
    const $ = cheerio.load(html);
    const readable = new Readability($.root().get(0) as never, {});
    const parsed = readable.parse();
    if (!parsed?.textContent) return null;
    return { title: parsed.title ?? "", text: parsed.textContent.slice(0, 4000) };
  } catch {
    return null;
  }
}

interface Classification {
  topic: string;
  goal: string;
  level: string;
  language: string;
  format: string;
  tradition: string;
  red_flags: string[];
  relevance: number;
  title: string;
  creator: string;
  summary: string;
}

async function classify(url: string, text: string): Promise<Classification | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return {
      topic: "unclassified",
      goal: "",
      level: "beginner",
      language: "unstated",
      format: "reading",
      tradition: "unstated",
      red_flags: ["not classified — no GEMINI_API_KEY"],
      relevance: 0,
      title: "",
      creator: "",
      summary: "",
    };
  }
  const schema = {
    type: "object",
    properties: {
      topic: { type: "string" },
      goal: { type: "string" },
      level: { type: "string", enum: ["absolute-beginner", "beginner", "intermediate", "advanced"] },
      language: { type: "string" },
      format: { type: "string", enum: ["video", "reading", "course", "app", "live-class", "mentor", "podcast", "local-program"] },
      tradition: { type: "string", enum: ["general", "hanafi", "maliki", "shafii", "hanbali", "shia", "unstated"] },
      red_flags: { type: "array", items: { type: "string" } },
      relevance: { type: "number" },
      title: { type: "string" },
      creator: { type: "string" },
      summary: { type: "string" },
    },
    required: ["topic", "level", "language", "format", "tradition", "red_flags", "relevance", "title", "creator", "summary"],
  };
  const prompt = [
    "Classify this Islamic learning resource. Never give a ruling. Return JSON only.",
    "Red flags to check: paywall before basics, donation pressure, anonymous teachers, no cited sources, sectarian extremism, scams.",
    "Do NOT auto-reject for tradition; label it.",
    `URL: ${url}`,
    `TEXT (truncated): ${text.slice(0, 3500)}`,
  ].join("\n");

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: schema },
      }),
    },
  );
  if (!resp.ok) return null;
  const data = (await resp.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return JSON.parse(out) as Classification;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const candidates = new Map<string, { url: string; title: string; text: string; source?: string; anchor?: string }>();

  // RSS feeds.
  for (const feed of seed.feeds) {
    for (const link of await rssLinks(feed)) {
      const n = normalizeUrl(link);
      if (n && !blacklisted(n)) candidates.set(n, { url: n, title: "", text: "" });
    }
  }

  // Brave Search.
  for (const q of seed.search_queries) {
    for (const link of await braveSearch(q)) {
      const n = normalizeUrl(link);
      if (n && !blacklisted(n)) candidates.set(n, { url: n, title: "", text: "" });
    }
  }

  // Lead sources (library/leads.json): fetch keep/keep-with-flags pages,
  // extract outbound links as raw leads. Polite: 1 request per host / 5s.
  await fetchLeadSources(candidates);

  mkdirSync(resolve(ROOT, "library/candidates"), { recursive: true });

  let i = 0;
  for (const c of candidates.values()) {
    // Raw leads from a source page keep only URL + anchor + source; no facts.
    if (c.source) {
      const slug = c.url.replace(/[^a-z0-9]+/gi, "-").slice(0, 50);
      writeFileSync(
        resolve(ROOT, `library/candidates/lead-${slug}-${i++}.json`),
        JSON.stringify(
          {
            url: c.url,
            source_page: c.source,
            anchor_text: c.anchor ?? "",
            found_on: new Date().toISOString().slice(0, 10),
            note: "Raw lead — nothing is published without human review.",
          },
          null,
          2,
        ) + "\n",
      );
      continue;
    }
    const html = await fetchText(c.url);
    if (html) {
      const article = extractArticle(html);
      if (article) {
        c.title = article.title;
        c.text = article.text;
      }
    }
    const cls = await classify(c.url, c.text || c.title);
    const slug = c.url.replace(/[^a-z0-9]+/gi, "-").slice(0, 60);
    const file = resolve(ROOT, `library/candidates/${slug}-${i++}.json`);
    writeFileSync(
      file,
      JSON.stringify(
        {
          url: c.url,
          title: cls?.title || c.title,
          creator: cls?.creator || "",
          summary: cls?.summary || "",
          classification: cls
            ? { topic: cls.topic, goal: cls.goal, level: cls.level, language: cls.language, format: cls.format, tradition: cls.tradition, red_flags: cls.red_flags, relevance: cls.relevance }
            : null,
          discovered_on: new Date().toISOString().slice(0, 10),
          note: "Candidate — nothing is published without human review.",
        },
        null,
        2,
      ) + "\n",
    );
  }

  console.log(`Discovered and wrote ${candidates.size} candidate(s)/lead(s) to library/candidates/.`);
}

interface LeadSource {
  url: string;
  verdict: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchLeadSources(
  candidates: Map<string, { url: string; title: string; text: string; source?: string; anchor?: string }>,
): Promise<void> {
  let leads: LeadSource[] = [];
  try {
    const raw = JSON.parse(readFileSync(resolve(ROOT, "library/leads.json"), "utf8")) as { lead_sources?: LeadSource[] };
    leads = raw.lead_sources ?? [];
  } catch {
    return; // no leads.json — skip
  }

  const keep = leads.filter((l) => l.verdict === "keep" || l.verdict === "keep-with-flags");
  const lastFetch = new Map<string, number>();

  for (const lead of keep) {
    const host = new URL(lead.url).host;
    const since = Date.now() - (lastFetch.get(host) ?? 0);
    if (since < 5000) await sleep(5000 - since); // 1 request per host per 5s
    lastFetch.set(host, Date.now());

    const html = await fetchText(lead.url);
    if (!html) continue;
    for (const link of extractOutboundLinks(html)) {
      let abs: string;
      try {
        abs = new URL(link.href, lead.url).toString();
      } catch {
        continue;
      }
      const n = normalizeUrl(abs);
      if (!n || blacklisted(n)) continue;
      if (candidates.has(n)) continue;
      candidates.set(n, { url: n, title: "", text: "", source: lead.url, anchor: link.text });
    }
    await sleep(500); // small gap between hosts
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
