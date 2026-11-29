// One-off link check for the Part 1 candidate + lead-source URLs. Writes
// docs/research/part1-link-check.md. Treats 403/429 as "unknown", not broken.
//
//   npm run check:part1
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd());
const UA = "StartLearningIslamBot/0.1 (+https://startlearningislam.com; contact: hello@startlearningislam.com)";
const TIMEOUT_MS = 10_000;

interface Item {
  url: string;
  label: string;
}

function loadItems(): Item[] {
  const items: Item[] = [];
  const candidates = JSON.parse(readFileSync(resolve(ROOT, "library/candidates/index.json"), "utf8")) as { url: string; title: string }[];
  for (const c of candidates) items.push({ url: c.url, label: c.title });
  const leads = JSON.parse(readFileSync(resolve(ROOT, "library/leads.json"), "utf8")) as { lead_sources?: { url: string; curator: string }[] };
  for (const l of leads.lead_sources ?? []) items.push({ url: l.url, label: l.curator });
  return items;
}

async function check(url: string): Promise<{ code: number | null; status: string; finalUrl: string; redirect: boolean }> {
  const doFetch = async (method: string) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      return await fetch(url, { method, redirect: "follow", headers: { "User-Agent": UA }, signal: ctrl.signal });
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  };

  let resp = await doFetch("HEAD");
  if (!resp || resp.status === 403 || resp.status === 405 || resp.status === 501) {
    resp = await doFetch("GET");
  }
  if (!resp) return { code: null, status: "error", finalUrl: url, redirect: false };
  const code = resp.status;
  const finalUrl = resp.url;
  const redirect = resp.redirected || finalUrl !== url;

  let status: string;
  if (code === 200) status = "healthy";
  else if (code === 301 || code === 308) status = "moved";
  else if (code === 404 || code === 410) status = "suspect";
  else if (code === 403 || code === 429) status = "unknown"; // blocked, not broken
  else if (code >= 500) status = "error";
  else status = "healthy";

  return { code, status, finalUrl, redirect };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const items = loadItems();
  const rows: string[] = [];
  const lastHost = new Map<string, number>();

  for (const item of items) {
    let host = "";
    try {
      host = new URL(item.url).host;
    } catch {
      host = "";
    }
    const since = Date.now() - (lastHost.get(host) ?? 0);
    if (host && since < 5000) await sleep(5000 - since);
    lastHost.set(host, Date.now());

    const r = await check(item.url);
    rows.push(`| ${r.status} | ${r.code ?? "-"} | ${r.redirect ? "yes" : "no"} | ${r.finalUrl} | ${item.label} |`);
  }

  const md = [
    "# Part 1 link check",
    "",
    `Date: ${new Date().toISOString().slice(0, 10)}. User-Agent: ${UA}. HEAD with GET fallback; 403/429 treated as "unknown" (blocked, not broken).`,
    "",
    "| Status | HTTP | Redirect | Final URL | Label |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "Notes: candidate records must be promoted before publishing; helpline hours/numbers are unverified.",
    "",
  ].join("\n");

  mkdirSync(resolve(ROOT, "docs/research"), { recursive: true });
  writeFileSync(resolve(ROOT, "docs/research/part1-link-check.md"), md);
  console.log(`Wrote ${rows.length} URL result(s) to docs/research/part1-link-check.md.`);
  const counts = rows.reduce<Record<string, number>>((acc, r) => {
    const status = r.split("|")[1].trim();
    acc[status] = (acc[status] ?? 0) + 1;
    return acc;
  }, {});
  console.log(counts);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
