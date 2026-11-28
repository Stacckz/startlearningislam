# startlearningislam.com — backend & tooling

A free, non-commercial, no-signup "librarian for the internet" for Islamic learning.
Visitors pick a learning goal, answer a few adaptive questions, and receive a
personalized, ordered plan of links to **existing** Islamic learning resources —
chosen only from the curated library in this repo. We host no content; we link and
describe in our own words.

## What's here

- `config/islam/` — niche-specific config: goals, adaptive question graph, skill taxonomy, seed queries.
- `library/resources.json` — the curated library (source of truth; PRs are the review queue).
- `library/candidates/` — bot output; never served.
- `worker/src/` — the Cloudflare Worker (API).
- `scripts/` — link checker, discovery, classify, schema validation.
- `.github/workflows/` — weekly link check, weekly discovery, PR validation.
- `tests/` — unit tests + persona suite.
- `docs/` — API contract, privacy notes, env var list, "add a niche" guide.

## Quick start

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in values (optional for local dev)
npm test                         # run the test suite
npm run schema:validate          # validate the library + config schemas
npm run dev                      # wrangler dev, local API
```

## Environment variables

See `docs/env-vars.md`. Names only — fill values into `.dev.vars` (local) or
`wrangler secret put` (production). Never commit secrets.

## Status

Early scaffold. See `docs/` for the API contract and roadmap.
