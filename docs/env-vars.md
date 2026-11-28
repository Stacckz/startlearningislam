# Environment variables

Names only — values go in `.dev.vars` (local) or `wrangler secret put` (production).
Never commit values.

| Variable | Used by | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Worker, discovery | Gemini API key (paid tier). |
| `GEMINI_MODEL` | Worker, discovery | Model id; default `gemini-3.5-flash-lite`. |
| `GEMINI_ENABLED` | Worker | `"true"` enables the AI step; else deterministic. |
| `BRAVE_API_KEY` | discovery | Brave Search API (free ~$5/mo, needs a card). |
| `YOUTUBE_API_KEY` | link checker / discovery | YouTube Data API. |
| `RESEND_API_KEY` | Worker email | Resend key. |
| `RESEND_FROM` | Worker email | Verified sender address. |
| `EMAIL_ENABLED` | Worker | `"true"` enables `/api/email`. |
| `TURNSTILE_SECRET_KEY` | Worker | Turnstile secret (server). |
| `TURNSTILE_SITE_KEY` | front end | Turnstile site key (public). |
| `GITHUB_TOKEN` | Worker report | Fine-grained, issues-only on this repo. |
| `GITHUB_REPO` | Worker report | `owner/repo` (default `Stacckz/startlearningislam`). |
| `ALLOWED_ORIGIN` | Worker CORS | Default `https://startlearningislam.com`. |

Cloudflare (not app secrets): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
(for `wrangler deploy` and CI).

## Secrets already provisioned

- KV namespace `plan_cache` → `PLAN_CACHE` binding (id in `wrangler.toml`).
- Turnstile widget `startlearningislam` (domains: `startlearningislam.com`, `localhost`):
  - Site key: `0x4AAAAAAGWk8wEiqYY08Quj` (front end)
  - Secret: set as `TURNSTILE_SECRET_KEY` (Worker) — see `.dev.vars`.
- `GEMINI_API_KEY` and `RESEND_API_KEY` are in `.dev.vars` (gitignored).
