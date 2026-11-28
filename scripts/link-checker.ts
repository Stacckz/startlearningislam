// Weekly link checker. Checks every library URL, classifies by HTTP status and
// soft-404 signals, updates failure_count/status via a state machine, and (with
// --write) commits the updated JSON back.
//
//   npm run link-check -- --check     (report only)
//   npm run link-check -- --write     (report + update library/resources.json)
//
// Placeholder library note: the example.com URLs will report as broken; run
// this against the real vetted library.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { LibrarySchema, ResourceSchema } from "../worker/src/logic/schema";
import type { Resource } from "../worker/src/logic/types";

const ROOT = resolve(process.cwd());
const UA = "startlearningislam-linkchecker/0.1 (+https://startlearningislam.com; contact: hello@startlearningislam.com)";
const TIMEOUT_MS = 10_000;
const DELAY_MS = 1_000;

const args = process.argv.slice(2);
const WRITE = args.includes("--write");

interface CheckResult {
  id: string;
  url: string;
  status: string; // healthy | moved | suspect | blocked | error
  code: number | null;
  detail: string;
}

async function checkUrl(url: string): Promise<CheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let resp: Response | null = null;
  try {
    resp = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      headers: { "User-Agent": UA },
      signal: controller.signal,
    });
  } catch {
    // fall through to GET below
  } finally {
    clearTimeout(timer);
  }

  // HEAD may be blocked (403/405); fall back to GET.
  if (!resp || resp.status === 403 || resp.status === 405 || resp.status === 501) {
    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), TIMEOUT_MS);
    try {
      resp = await fetch(url, {
        method: "GET",
        redirect: "follow",
        headers: { "User-Agent": UA },
        signal: c2.signal,
      });
    } catch {
      resp = null;
    } finally {
      clearTimeout(t2);
    }
  }

  if (!resp) return { id: "", url, status: "error", code: null, detail: "network error/timeout" };

  const code = resp.status;

  if (code === 200) {
    // Soft-404 detection on a cheap text sample.
    const text = await resp.text().catch(() => "");
    const lower = text.toLowerCase();
    if (/domain (is )?for sale|parked|this domain|buy this domain/.test(lower)) {
      return { id: "", url, status: "suspect", code, detail: "soft-404 (parked/for-sale)" };
    }
    return { id: "", url, status: "healthy", code, detail: "" };
  }
  if (code === 301 || code === 308) return { id: "", url, status: "moved", code, detail: "redirect" };
  if (code === 404 || code === 410) return { id: "", url, status: "suspect", code, detail: "not found" };
  if (code === 403 || code === 429) return { id: "", url, status: "blocked", code, detail: "blocked/rate-limited" };
  if (code >= 500) return { id: "", url, status: "error", code, detail: "server error" };
  return { id: "", url, status: "healthy", code, detail: "" };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const library = LibrarySchema.parse(JSON.parse(readFileSync(resolve(ROOT, "library/resources.json"), "utf8")));
  const resources = library.resources as Resource[];
  const results: CheckResult[] = [];
  const seenHosts = new Set<string>();
  const lastCheck = new Date().toISOString().slice(0, 10);

  for (const r of resources) {
    const host = new URL(r.url).host;
    if (seenHosts.has(host)) await sleep(DELAY_MS); // polite per-host delay
    seenHosts.add(host);
    const result = await checkUrl(r.url);
    result.id = r.id;
    results.push(result);

    // State machine update (applied only with --write).
    if (WRITE) {
      if (result.status === "healthy") {
        r.failure_count = 0;
        if (r.status === "suspect" || r.status === "hidden") r.status = "active";
      } else if (result.status === "blocked") {
        // blocked is not broken; leave failure_count unchanged.
      } else {
        r.failure_count += 1;
        if (r.failure_count >= 3) r.status = "hidden";
        else if (r.status === "active") r.status = "suspect";
      }
      r.last_checked = lastCheck;
    }
  }

  const hidden = results.filter((x) => x.status === "suspect" || x.status === "moved" || x.status === "error");
  const healthy = results.filter((x) => x.status === "healthy").length;

  console.log(`Checked ${results.length} resources: ${healthy} healthy, ${hidden.length} need attention.`);
  for (const h of hidden) {
    console.log(`  ${h.status.padEnd(8)} ${h.code ?? "-"}  ${h.url}  (${h.detail})`);
  }

  if (WRITE) {
    writeFileSync(resolve(ROOT, "library/resources.json"), JSON.stringify({ niche: library.niche, resources }, null, 2) + "\n");
    console.log("\nWrote updated library/resources.json.");
  } else {
    console.log("\n(report only — use --write to update the library)");
  }

  // Exit non-zero if there are broken links, so CI can flag them.
  if (hidden.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
