// Candidate review workflow. Nothing is promoted automatically.
//
//   npm run review:list
//   npm run review:promote -- <id> --reviewer "Name"
//   npm run review:reject -- <id> --reason "..."
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { ResourceSchema } from "../worker/src/logic/schema";

const ROOT = resolve(process.cwd());
const CANDIDATES_DIR = resolve(ROOT, "library/candidates");
const INDEX_PATH = resolve(CANDIDATES_DIR, "index.json");
const LIBRARY_PATH = resolve(ROOT, "library/resources.json");

type Candidate = Record<string, unknown> & { id: string };

function loadCandidates(): Candidate[] {
  if (!existsSync(INDEX_PATH)) return [];
  return JSON.parse(readFileSync(INDEX_PATH, "utf8")) as Candidate[];
}

function saveIndex(candidates: Candidate[]): void {
  writeFileSync(INDEX_PATH, JSON.stringify(candidates, null, 2) + "\n");
}

function loadLibrary(): { niche: string; resources: unknown[] } {
  return JSON.parse(readFileSync(LIBRARY_PATH, "utf8")) as { niche: string; resources: unknown[] };
}

function saveLibrary(library: { niche: string; resources: unknown[] }): void {
  writeFileSync(LIBRARY_PATH, JSON.stringify(library, null, 2) + "\n");
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function mode(): string {
  return process.argv[2] ?? "list";
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function list(): void {
  const candidates = loadCandidates();
  if (candidates.length === 0) {
    console.log("No candidates.");
    return;
  }
  for (const c of candidates) {
    console.log(`\n${c.id}`);
    console.log(`  title:     ${c.title}`);
    console.log(`  type:      ${c.type ?? "(unset)"}`);
    console.log(`  framing:   ${c.framing ?? "(unset)"}`);
    console.log(`  confidence:${c.confidence ?? "(unset)"}`);
    console.log(`  red_flags: ${(c.red_flags as string[] | undefined)?.join("; ") || "(none)"}`);
    console.log(`  checklist: page opens | named people | dates | cost | red flags | helpline numbers on official page`);
  }
}

function promote(): void {
  const id = arg("--id") ?? process.argv[3];
  const reviewer = arg("--reviewer");
  if (!id) {
    console.error("Usage: npm run review:promote -- <id> --reviewer \"Name\"");
    process.exit(2);
  }
  if (!reviewer) {
    console.error("promote requires --reviewer.");
    process.exit(2);
  }
  const candidates = loadCandidates();
  const idx = candidates.findIndex((c) => c.id === id);
  if (idx === -1) {
    console.error(`Candidate "${id}" not found.`);
    process.exit(1);
  }
  const candidate = candidates[idx]!;
  const promoted = { ...candidate, status: "active", reviewer, last_checked: today() };

  const parsed = ResourceSchema.safeParse(promoted);
  if (!parsed.success) {
    console.error(`Promotion refused — validation failed:`);
    for (const issue of parsed.error.issues) console.error(`  ✗ ${issue.message}`);
    process.exit(1);
  }

  const library = loadLibrary();
  library.resources = [...library.resources.filter((r) => (r as { id: string }).id !== id), promoted];
  saveLibrary(library);

  candidates.splice(idx, 1);
  saveIndex(candidates);
  unlinkIfExists(resolve(CANDIDATES_DIR, `${id}.json`));

  console.log(`Promoted "${id}" to active.`);
}

function reject(): void {
  const id = arg("--id") ?? process.argv[3];
  const reason = arg("--reason");
  if (!id) {
    console.error("Usage: npm run review:reject -- <id> --reason \"...\"");
    process.exit(2);
  }
  if (!reason) {
    console.error("reject requires --reason.");
    process.exit(2);
  }
  const candidates = loadCandidates();
  const idx = candidates.findIndex((c) => c.id === id);
  if (idx === -1) {
    console.error(`Candidate "${id}" not found.`);
    process.exit(1);
  }
  const candidate = candidates[idx]!;
  const archived = {
    ...candidate,
    status: "archived",
    notes: `${candidate.notes ?? ""}\nRejected (${today()}): ${reason}`.trim(),
  };

  const library = loadLibrary();
  library.resources = [...library.resources.filter((r) => (r as { id: string }).id !== id), archived];
  saveLibrary(library);

  candidates.splice(idx, 1);
  saveIndex(candidates);
  unlinkIfExists(resolve(CANDIDATES_DIR, `${id}.json`));

  console.log(`Rejected "${id}" (archived with reason).`);
}

function unlinkIfExists(path: string): void {
  if (existsSync(path)) unlinkSync(path);
}

switch (mode()) {
  case "list":
    list();
    break;
  case "promote":
    promote();
    break;
  case "reject":
    reject();
    break;
  default:
    console.error(`Unknown mode "${mode()}". Use list | promote | reject.`);
    process.exit(2);
}
