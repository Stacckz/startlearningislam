# Cards (first screen)

`config/islam/cards.json` drives the first screen — a card grid that routes a
visitor into the quiz. Validated at build time by `CardsConfigSchema`.

## Format

```jsonc
{
  "niche": "islam",
  "cards": [
    {
      "id": "goal-pray-wudu",
      "type": "goal",                 // "goal" | "situation"
      "title": "Learn to pray and do wudu",
      "description": "…",
      "group": "pray-practice",       // start-here | pray-practice | read-arabic | understand | people-life
      "goal": "pray-wudu",            // goal cards only
      "status": "live",               // "live" | "coming-soon"
      "order": 4
    },
    {
      "id": "situation-talk-privately",
      "type": "situation",
      "title": "Talk to someone privately",
      "description": "…",
      "group": "start-here",
      "startNode": "mentor-support",  // situation cards only
      "status": "coming-soon",
      "order": 3
    }
  ]
}
```

## Rules

- **Goal cards** set a `goal` (one per goal code). They are live only when that
  goal has verified library entries. Clicking one starts the quiz at that goal.
- **Situation cards** set only a `startNode` (a router question or the support
  path). They are **never stored in the profile** and carry no identity labels.
- `status: "live"` only for goals with verified library entries; everything
  else is `coming-soon`.
- `art` is an optional image path; the front end falls back to an icon on a
  tinted background when missing.

## Current status

Live goal cards: `pray-wudu`, `arabic-letters`, `quran-reading-tajweed`,
`find-mentor-community`. Everything else (including the four new coming-soon
goals `fasting-ramadan`, `duas-adhkar`, `first-mosque-visit`, `life-family`)
and the "Talk to someone privately" situation card is `coming-soon`.

Situation card titles/descriptions are short placeholders and are marked
**NEEDS HUMAN REVIEW** in the JSON.
