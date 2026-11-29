# Privacy notes

- The profile sent to `/api/plan` contains **only codes**: `goal`, `skills`,
  `language`, `minutesPerWeek`, `formats`, `tradition?`, `supportFirst?`,
  `region?`, `level?`, `needsOverview?`. No identity labels ("new Muslim",
  "convert", "born Muslim"), no free text, no location coordinates.
- `level` is a coarse placement band (`beginner/early/developing/confident`)
  derived from the self-assessment; no raw scores or "I can…" statements are
  ever stored or sent. `needsOverview` is a boolean.
- The quiz engine makes **no network calls, no logging, no storage**. The
  front end owns `localStorage`.
- Location is only collected for the `find-mentor-community` goal as a coarse
  region choice ("online" or a region code) — never coordinates.
- The Worker **does not log request bodies**, stores **no email addresses**,
  and has **no accounts**.
- The plan cache (KV) keys on a hash of the profile + library version; it
  stores the plan (links + one-line reasons), never personal data.
- The email feature stores nothing; it sends and forgets.
- Analytics: none in the backend (the front end uses cookieless Cloudflare Web
  Analytics).
- **Helpline numbers and hours are never shown until a human has verified them
  on the official page** (`numbers_verified`). Until then they stay candidates.
- The AI sees only codes + the shortlist of library resources; every returned
  resource id is validated against the library, and URLs always come from the
  library, never from model text.
