# startlearningislam.com — backend & tooling

A free, non-commercial, no-signup "librarian for the internet" for Islamic
learning. Visitors answer a few adaptive questions, and receive a personalized,
ordered plan of links to **existing** Islamic learning resources — chosen only
from the curated library in this repo. We host no content; we link and describe
in our own words.

## What's here

- `config/islam/` — constants, goals, skill DAG, and the adaptive question graph.
- `library/resources.json` — the curated library (source of truth; PRs are the review queue).
- `library/candidates/` — discovery-bot output; never served.
- `packages/quiz-engine/` — dependency-free adaptive quiz engine (browsers + Workers).
- `worker/src/` — the Cloudflare Worker (API).
- `scripts/` — link checker, discovery, schema + question-graph validation.
- `.github/workflows/` — weekly link check, weekly discovery, PR validation.
- `tests/` — unit tests, persona suites, property + path-walk tests.
- `docs/` — API contract, quiz format, privacy, env vars.

## Quick start

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in values (optional for local dev)
npm test                         # 272 tests
npm run schema:validate          # library + config schema validation
npm run questions:validate       # question-graph validation
npm run dev                      # wrangler dev, local API
```

## Key scripts

- `npm run typecheck` — `tsc --noEmit`.
- `npm run schema:validate` — zod + cross-reference + duplicate-URL + skill-DAG checks.
- `npm run questions:validate` — question-graph validator + path report.
- `npm run link-check -- --check` — link checker (report only); `--write` updates the library.
- `npm run discovery` — discovery bot → `library/candidates/`.
- `npm run deploy` — `wrangler deploy`.

## Environment variables

See `docs/env-vars.md`. Names only — values go in `.dev.vars` (local) or
`wrangler secret put` (production). Never commit secrets.

## Docs

- `docs/api-contract.md` — the API the front end depends on.
- `docs/quiz.md` — question-graph format + path report.
- `docs/privacy.md` — privacy model.
- `docs/env-vars.md` — environment variables.

## Status

Working end-to-end with a **placeholder library** (example.com URLs, fake ids).
Replace `library/resources.json` with the real vetted library, and review the
draft skills/questions (see the "DRAFT, needs teacher review" notes) before launch.
