# Cards (first screen)

`config/islam/cards.json` drives the first screen. `config/islam/cards.backlog.json`
is the staging backlog — it is never rendered and never sent to the front end.

## cards.json (rendered)

```jsonc
{
  "niche": "islam",
  "layout": "flat",
  "topLabel": "Good first steps",
  "groups": {
    "pray-practice": "Pray and practice",
    "read-arabic": "Read and Arabic",
    "understand": "Understand",
    "people-life": "People and support",
    "life-events": "Life events"
  },
  "cards": [
    {
      "id": "goal-pray-wudu",
      "type": "goal",
      "title": "Learn to pray and do wudu",
      "description": "…",
      "group": "pray-practice",
      "goal": "pray-wudu",
      "status": "live",
      "order": 4
    }
  ]
}
```

- Only **live** goal cards are rendered: `pray-wudu`, `arabic-letters`,
  `quran-reading-tajweed`, `find-mentor-community` (order 1–4).
- `status: "live"` requires a goal in `goals.json` **with a question path**, and
  (in production) at least 5 active library records and a reviewed question
  path + reviewed skills.
- `groups` is the display name map for the `group` field. `layout` is `"flat"`,
  `topLabel` is the heading shown above the cards.
- `router` is the "Not sure where to start?" helper: a prompt plus options that
  each point at a live card's `goal`. Every router option **must** point at a
  live card (the validator enforces this). Router choices are **never saved** in
  the profile — they only pick a starting card.

## cards.backlog.json (never rendered)

Backlog cards may reference `goal` codes that do **not** exist in `goals.json`
yet. A card with `"sensitive": true` must be reviewed (and `reviewed_by` set)
before it can be promoted. `artSubject` is a note for generating art (objects
and scenes only, no people). Situation cards were removed from the backlog.

## Validation

- `npm run cards:validate` — rendered cards must reference a real goal with a
  question path, and router options must point at live cards. Production gaps
  (fewer than 5 active records, unreviewed skills/path) are **warnings** in dev
  and **errors** with `PRODUCTION=true`.
- `npm run cards:promote -- <id> [--reviewer "Name"]` — moves a backlog card
  into `cards.json` as `live`, runs the same checks, and refuses if they fail.
  Sensitive cards require `--reviewer`.

## Rules

- **Goal cards** set a `goal`; clicking one starts the quiz at that goal.
- **Situation cards** set only a `startNode` and are never stored in the
  profile. They live in the backlog for now.
- The front end reads only `cards.json`; `cards.backlog.json` is never shipped.
