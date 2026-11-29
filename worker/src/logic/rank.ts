// Filtering + ranking of library resources. Pure logic, no I/O.
import type { Level, Profile, Resource } from "./types";

export const LEVEL_ORDER = [
  "absolute-beginner",
  "beginner",
  "intermediate",
  "advanced",
] as const;

export const HUMAN_FORMATS = new Set(["live-class", "mentor", "local-program"]);

/** Formats that count as "human support" (helplines + live people). */
export const SUPPORT_FORMATS = new Set(["live-class", "mentor", "local-program", "helpline"]);

/** Map a placement band to the resource levels it should prefer (at, then just above). */
export function bandToResourceLevels(band: Profile["level"]): { at: Set<Level>; above: Set<Level> } {
  switch (band) {
    case "beginner":
      return { at: new Set(["absolute-beginner"]), above: new Set(["beginner"]) };
    case "early":
      return { at: new Set(["beginner"]), above: new Set(["intermediate"]) };
    case "developing":
      return { at: new Set(["intermediate"]), above: new Set(["advanced"]) };
    case "confident":
      return { at: new Set(["advanced"]), above: new Set() };
    default:
      return { at: new Set(), above: new Set() };
  }
}

/**
 * Hard filter per the API contract: active only, then goal, language, format,
 * tradition. (No level filter — the profile models ability by skills, not a
 * self-assessed level.)
 */
export function filterLibrary(resources: Resource[], profile: Profile): Resource[] {
  const { goal, language, formats, tradition } = profile;
  const formatSet = new Set(formats);
  // Helplines are shown only for support-first or the mentor/community goal,
  // and only once their numbers are verified.
  const showHelpline = profile.supportFirst === true || goal === "find-mentor-community";

  return resources.filter((r) => {
    if (r.status !== "active" && r.status !== "candidate") return false;
    if (!r.goals.includes(goal)) return false;
    if (r.language !== language) return false;
    if (!formatSet.has(r.format)) return false;
    if (tradition && tradition !== "general") {
      if (r.tradition !== tradition && r.tradition !== "general") return false;
    }
    if (r.format === "helpline" || r.type === "helpline") {
      if (!showHelpline) return false;
      if (r.numbers_verified !== true) return false;
    }
    return true;
  });
}

/**
 * Score a resource against the profile. Higher is better. Deterministic.
 * `profile.skills` are skills the user already has, so we reward readiness
 * (prerequisites satisfied) and novelty (teaches something new), and avoid
 * resources that only teach what the user already knows.
 */
export function scoreResource(r: Resource, profile: Profile): number {
  let score = 0;
  const known = new Set(profile.skills);

  // Readiness: prerequisites satisfied by the user's known skills.
  for (const p of r.prereq_skills) {
    if (known.has(p)) score += 3;
    else score -= 2;
  }

  // Novelty: reward resources that teach at least one new skill.
  let novel = 0;
  for (const s of r.teaches_skills) {
    if (!known.has(s)) novel += 1;
  }
  score += novel;

  // Support-first: put human support + helplines at the front.
  if (profile.supportFirst && SUPPORT_FORMATS.has(r.format)) score += 25;

  // Level placement: prefer resources at or just above the learner's band.
  if (profile.level) {
    const { at, above } = bandToResourceLevels(profile.level);
    if (at.has(r.level)) score += 8;
    else if (above.has(r.level)) score += 4;
  }

  // Region preference (find-a-mentor goal): prefer nearby or online resources.
  if (profile.region) {
    if (r.region === profile.region) score += 15;
    else if (r.region === "online" || r.region == null) score += 5;
  }

  // Prefer free resources (the site is free and non-commercial).
  if (r.cost === "free") score += 2;
  if (r.cost === "freemium") score += 1;

  // Prefer resources that fit a small weekly time budget.
  const weeklyHours = profile.minutesPerWeek / 60;
  if (weeklyHours > 0 && r.est_hours != null && r.est_hours <= Math.max(1, weeklyHours * 4)) score += 1;

  // Small penalty for recent failures (active resources should have none).
  score -= r.failure_count;

  return score;
}

export interface RankedResource {
  resource: Resource;
  score: number;
  /** Stable original position in the filtered list (tiebreak). */
  index: number;
}

/**
 * Rank the filtered resources and return the top `limit` (or all if fewer),
 * already sorted best-first.
 */
export function rankShortlist(
  filtered: Resource[],
  profile: Profile,
  limit: number,
): RankedResource[] {
  const ranked: RankedResource[] = filtered.map((resource, index) => ({
    resource,
    score: scoreResource(resource, profile),
    index,
  }));

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // Prefer lower level (more foundational) first.
    const la = LEVEL_ORDER.indexOf(a.resource.level);
    const lb = LEVEL_ORDER.indexOf(b.resource.level);
    if (la !== lb) return la - lb;
    // Stable tiebreak by original order.
    return a.index - b.index;
  });

  return ranked.slice(0, limit);
}

/**
 * Pick the best human option (live person, mentor, or class) for the profile.
 * Searches active human-format resources matching goal + language + tradition,
 * regardless of the user's preferred formats (a person is always useful).
 * Returns null only if the library has no matching human resource.
 */
export function pickPerson(resources: Resource[], profile: Profile): Resource | null {
  const candidates = resources.filter((r) => {
    if (r.status !== "active") return false;
    if (!HUMAN_FORMATS.has(r.format)) return false;
    if (!r.goals.includes(profile.goal)) return false;
    if (r.language !== profile.language) return false;
    if (profile.tradition && profile.tradition !== "general") {
      if (r.tradition !== profile.tradition && r.tradition !== "general") return false;
    }
    return true;
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const sa = scoreResource(a, profile);
    const sb = scoreResource(b, profile);
    if (sb !== sa) return sb - sa;
    return LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level);
  });

  return candidates[0]!;
}
