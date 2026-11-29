# Library

The library is the source of truth for what the site links to. Only `status:
"active"` resources are served; `candidate` resources live in
`library/candidates/` and are never served unless `INCLUDE_CANDIDATES` is set
(local/preview only).

## Resource schema

See `worker/src/logic/schema.ts` (`ResourceSchema`). Core fields: `id`, `url`,
`title`, `creator`, `summary` (own words, ≤280), `topics`, `goals`, `level`,
`prereq_skills`, `teaches_skills`, `language`, `format`, `est_hours`,
`cost`, `registration_required`, `tradition`, `region`, `reviewer`,
`added_on`, `last_checked`, `status`, `failure_count`, `notes`.

Classification fields (optional):

- `type`: `learning` | `directory` | `live-help` | `helpline`.
- `framing`: `education` | `outreach` | `support` | `clinical`.
- `tradition_stated`: free text shown to people, never sent to Gemini.
- `languages_available`: ISO codes (the `language` field is the primary one).
- `lead_source`: where the record came from.
- Live/private-help: `anonymous_friendly`, `contact_type`, `hours_or_schedule`,
  `red_flags`, `confidence`, `how_verified`.
- Helpline-only: `crisis_line`, `hours_timezone`, `official_url`,
  `numbers_verified`, `verified_on`.

## Rules (enforced by the validator)

- A `helpline` record must have `official_url`, `hours_or_schedule`,
  `hours_timezone`, `contact_type`, and `crisis_line`.
- A `helpline` can be `active` only when `numbers_verified` is true and
  `confidence` is `"high"`.
- Any `active` record requires a non-empty `reviewer`.
- In production (`PRODUCTION=true`), placeholder hosts (example.com/org) are
  refused.

## Review workflow

Nothing is published automatically. Candidates are reviewed by hand:

- `npm run review:list` — list candidates with a review checklist.
- `npm run review:promote -- <id> --reviewer "Name"` — promote to `active`
  (re-runs validation; refuses on failure).
- `npm run review:reject -- <id> --reason "..."` — archive with the reason.

## Fixtures

The placeholder `example.com` resources live in `tests/fixtures/placeholder-library.json`
and are used only in tests. `library/resources.json` must contain only real
records.
