# Adaptive question system (`quiz`)

The quiz turns a few browser answers into a small, privacy-safe **profile of
codes** that is sent to `POST /api/plan`. It models the person by **skills and
goals**, never by identity. The words never leave the browser.

## Where it lives

- `config/islam/constants.json` — languages, formats, traditions, regions, time buckets, defaults.
- `config/islam/goals.json` — the 10 goals (code, label, description, icon).
- `config/islam/skills.json` — the skill DAG (code, name, description, prerequisites).
- `config/islam/questions.json` — the question graph (see format below).
- `packages/quiz-engine/` — the dependency-free engine (browsers + Workers).
- `scripts/validate-questions.ts` — graph validator (runs in CI).

## Question-graph format

`questions.json`:

```jsonc
{
  "version": 1,
  "start": "goal",
  "nodes": {
    "goal": {
      "type": "single",            // "single" | "multi"
      "prompt": "What would you like to learn first?",
      "helper": "optional helper text",
      "skippable": false,          // default false; required for "multi" checklists
      "options": [
        {
          "id": "pray-wudu",
          "label": "Learn to pray and do wudu",
          "sets": { "goal": "pray-wudu" },   // write a scalar profile field
          "adds": ["wudu"],                 // append codes to skills/formats
          "exclusive": true,                // multi only: clears other selections
          "next": "pray-wudu-check"         // overrides node-level next
        }
      ],
      "next": "language"           // string, or a rules object (see below)
    }
  }
}
```

- `"END"` ends the quiz.
- `sets` writes one scalar: `goal`, `language`, `minutesPerWeek`, `tradition`, `supportFirst`, `region`.
- `adds` appends codes to a list: `skills` or `formats` (distinguished by the code).
- `exclusive` (multi only) clears the other selections, e.g. "None of these yet".
- Option-level `next` overrides node-level `next`.

Conditional routing (used for the tradition question):

```json
"next": {
  "rules": [
    { "when": { "goalIn": ["pray-wudu", "memorize-quran", "quran-reading-tajweed"] }, "to": "tradition" }
  ],
  "default": "END"
}
```

`when` supports `goalIn`, `hasSkill`, and `lacksSkill`.

## Engine API (`@startlearningislam/quiz-engine`)

Dependency-free, immutable (every call returns a new state), JSON-serializable.

```ts
import { start, answer, skip, back, current, progress, toProfile, serialize, restore, evaluateNext } from "./packages/quiz-engine/src";

const state = start(config);                 // config = questions.json + validation lists
const s2 = answer(state, "goal", ["pray-wudu"], config);
const s3 = skip(s2, config);                 // only if the node is skippable
const s4 = back(s3);                         // restores the previous answer for editing
const view = current(s4, config);            // { nodeId, node, selectedIds, canSkip, canBack } | { done: true }
const p = progress(s4, config);              // { step, aboutTotal, minTotal, maxTotal }
const profile = toProfile(s4, config);       // { goal, skills[], language, minutesPerWeek, formats[], tradition?, supportFirst?, region? }
const saved = serialize(s4);                 // localStorage
const restored = restore(config, saved);     // fresh start on version mismatch
const next = evaluateNext(node, option, profile); // pure
```

`toProfile` output (validated against constants + skills):

```jsonc
{
  "goal": "pray-wudu",
  "skills": ["wudu", "prayer-movements"],     // deduped, sorted
  "language": "en",
  "minutesPerWeek": 60,
  "formats": ["video"],                       // deduped
  "tradition": "unstated",                    // default
  // optional:
  "supportFirst": true,
  "region": "online"
}
```

Defaults for skipped questions: `language "en"`, `minutesPerWeek` lowest bucket,
`formats []`, `tradition "unstated"`.

## Validator

`npm run questions:validate` (and CI) fails on: missing/duplicate nodes or
options, unreachable nodes, paths that cannot reach `END`, forward cycles,
`sets`/`adds` values not in constants/skills, goals not in goals.json,
`exclusive` on single nodes, multi nodes without a "none" option, skill
prerequisite cycles, the tradition question reachable from non-prayer goals,
the location question reachable from non-mentor goals, path lengths outside
4–8, labels > 100 chars, helpers > 160 chars, and the forbidden words
"new Muslim", "revert", "convert".

## Path report

| Goal | Paths | Depth (nodes) |
|---|---|---|
| pray-wudu | 2 | 7–8 |
| arabic-letters | 1 | 6 |
| quran-reading-tajweed | 2 | 7–8 |
| memorize-quran | 2 | 7–8 |
| understand-quran | 1 | 7 |
| names-of-allah | 1 | 6 |
| belief-halal-haram | 1 | 7 |
| seerah | 1 | 6 |
| find-mentor-community | 1 | 8 |
| learn-arabic-language | 1 | 7 |

(Depth includes the goal node. The tradition node adds one question on the
three prayer-related goals, which is why their depth is one higher.)

## Adding a question

1. Add a node to `config/islam/questions.json` (or extend an existing node's options).
2. Wire a `next` to it from an existing node, or an option-level `next`.
3. If it `sets` or `adds` new codes, make sure they exist in `constants.json`, `goals.json`, or `skills.json`.
4. Run `npm run questions:validate` — it must pass before merging.

## Adding a niche

1. Create `config/<niche>/constants.json`, `goals.json`, `skills.json`, `questions.json`.
2. Create `library/<niche>/resources.json`.
3. The Worker loads config per-niche; extend the niche routing in `worker/src/logic/config.ts` when more than one niche is active.
