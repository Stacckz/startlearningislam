# API contract

Base URL: `https://startlearningislam.com` (Worker). All endpoints return JSON.
CORS is locked to the production origin and the local dev origin. All POST
bodies are capped at 64 KB and treated as untrusted.

## `POST /api/plan`

Build a personalized, ordered plan of library resources.

Request:
```jsonc
{
  "niche": "islam",
  "goal": "pray-wudu",
  "skills": ["wudu"],
  "language": "en",
  "minutesPerWeek": 60,
  "formats": ["video", "reading"],
  "tradition": "unstated",       // optional
  "supportFirst": false,         // optional
  "region": "online",            // optional
  "level": "beginner",           // optional placement band (beginner|early|developing|confident)
  "needsOverview": false         // optional
}
```

- All values are **codes** — no free text, no identity labels.
- `goal`, `skills`, `language`, `formats`, `tradition`, `region`, `level` are
  validated against `constants.json`, `goals.json`, and `skills.json` (enums
  built from the config). Unknown codes and extra fields return `400`.
- `level` is a placement band, never shown to the user as a grade. The plan
  builder uses it to prefer resources at or just above that level.
- `needsOverview` (true when the learner was unsure of 2+ scale statements)
  puts a plain-language overview/glossary resource first when one exists.

Response:
```jsonc
{
  "planId": "a1b2c3d4",
  "steps": [
    {
      "order": 1,
      "resourceId": "resource-id",
      "title": "...",
      "url": "https://...",       // always from the library, never model text
      "creator": "...",
      "summary": "...",
      "format": "video",
      "level": "beginner",
      "estHours": 1,
      "lastChecked": "2026-11-27",
      "reason": "one-line why-this",
      "hours": "4pm–10pm daily",     // helplines only
      "note": "Hours can change. Check the official page."   // helplines only
    }
  ],
  "person": { "order": 0, "resourceId": "...", "url": "...", /* ... */ },
  "generatedBy": "ai" | "deterministic",
  "libraryVersion": "a1b2c3d4"
}
```

- `person` is always present when the library has a live person/mentor/class
  matching the profile; it is `null` only if the library has none.
- `generatedBy` is `"deterministic"` when the AI is disabled or fails/times out.
- Steps respect prerequisite order and a max of 12; hidden/suspect/archived
  resources never appear.

## `POST /api/email`

Email the plan. Optional feature, behind `EMAIL_ENABLED`.

Request: `{ email, profile | planId, turnstileToken }` (either `profile` or
`planId`; `profile` is preferred and rebuilds the plan server-side).

- Verifies Turnstile, validates the email, rate-limits per IP and per address.
- Sends a plain-language transactional email; stores nothing.

## `POST /api/report`

Report a broken link or correction.

Request: `{ resourceId, reason: "broken-link" | "correction", note?, turnstileToken }`

- Verifies Turnstile, sanitizes the note, and creates a GitHub issue on the
  repo with the `broken-link` / `correction` label.

## `GET /api/health`

`{ ok: true, niche, libraryVersion, activeResources, aiEnabled, emailEnabled, model }` — no secrets.
