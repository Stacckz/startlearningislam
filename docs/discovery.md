# Discovery

`scripts/discovery.ts` finds candidate resources. Nothing it finds is published
automatically — every candidate needs human review before it becomes `active`.

## Sources

- `config/islam/seed-queries.json` — Brave Search queries, RSS feeds, awesome
  lists, blacklisted domains.
- `library/leads.json` — the 25 ranked lead sources from Part 1, plus the
  "new sites" they led to and the verdicts table. Only `keep` and
  `keep-with-flags` lead sources are fetched.

## Flow

1. Fetch RSS feeds and run Brave Search queries.
2. For each `keep`/`keep-with-flags` lead source, fetch the page and extract
   outbound links as **raw leads** (URL, source page, anchor text, found-on).
3. Dedupe against the library and existing candidates; drop blacklisted domains.
4. Classify candidates with Gemini (topic/goal/level/language/format/tradition/
   red flags/relevance). Gemini may guess relevance but **never writes facts**.
5. Write one file per candidate/lead to `library/candidates/`.

## Politeness

- Identifying User-Agent: `StartLearningIslamBot/0.1 (+https://startlearningislam.com; contact: hello@startlearningislam.com)`.
- 1 request per host per 5 seconds, plus a small gap between hosts.
- No scraping of Reddit, Telegram or Discord outside official APIs; no bypassing
  logins or paywalls. Respect robots.txt.

## Publishing

Run `npm run review:list` and `npm run review:promote` (or `review:reject`) to
review candidates. See `docs/library.md`.
