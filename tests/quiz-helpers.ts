// Shared helpers for quiz-engine tests.
import questionsJson from "../config/islam/questions.json";
import constantsJson from "../config/islam/constants.json";
import goalsJson from "../config/islam/goals.json";
import skillsJson from "../config/islam/skills.json";
import type { QuizConfig, QuizState } from "../packages/quiz-engine/src/types";
import { answer, current, skip, toProfile } from "../packages/quiz-engine/src/index";

export function makeQuizConfig(): QuizConfig {
  return {
    version: questionsJson.version,
    start: questionsJson.start,
    nodes: questionsJson.nodes as QuizConfig["nodes"],
    validation: {
      goals: goalsJson.goals.map((g) => g.code),
      skills: skillsJson.skills.map((s) => s.code),
      formats: constantsJson.formats,
      languages: constantsJson.languages.map((l) => l.code),
      traditions: constantsJson.traditions,
      regions: constantsJson.regions,
      scaleLabels: constantsJson.scaleLabels,
      levelBands: constantsJson.levelBands,
      defaults: {
        language: constantsJson.defaults.language,
        minutesPerWeek: constantsJson.defaults.minutesPerWeek,
        tradition: constantsJson.defaults.tradition,
        formats: constantsJson.defaults.formats,
      },
    },
  };
}

export const GOAL_CODES = goalsJson.goals.map((g) => g.code);

/** Drive a state to completion: skip choice nodes, answer scale items with 2. */
export function driveToEnd(config: QuizConfig, state: QuizState): QuizState {
  let s = state;
  let guard = 0;
  for (;;) {
    const view = current(s, config);
    if ("done" in view) return s;
    if (++guard > 200) throw new Error("driveToEnd: too many steps (possible cycle)");
    if (view.kind === "scale") {
      s = answer(s, view.nodeId, { score: 2 }, config);
    } else if (view.canSkip) {
      s = skip(s, config);
    } else if (view.node.options.length > 0) {
      s = answer(s, view.nodeId, [view.node.options[0]!.id], config);
    } else {
      s = skip(s, config);
    }
  }
}

export function profileOf(config: QuizConfig, state: QuizState) {
  return toProfile(state, config);
}
