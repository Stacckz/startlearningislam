// Filtering + ranking of library resources. Pure logic, no I/O.
import type { Profile, Resource } from "./types";

export const LEVEL_ORDER = [
  "absolute-beginner",
  "beginner",
  "intermediate",
  "advanced",
] as const;

export const HUMAN_FORMATS = new Set(["live-class", "mentor", "local-program"]);

/**
 * Hard filter per the API contract: active only, then goal, language, format,
 * tradition. (No level filter — the profile models ability by skills, not a
 * self-assessed level.)
 */
export function filterLibrary(resources: Resource[], profile: Profile): Resource[] {
  const { goal, language, formats, tradition } = profile;
  const formatSet = new Set(formats);

  return resources.filter((r) => {
    if (r.status !== "active") return false;
    if (!r.goals.includes(goal)) return false;
    if (r.language !== language) return false;
    if (!formatSet.has(r.format)) return false;
    if (tradition && tradition !== "general") {
      if (r.tradition !== tradition && r.tradition !== "general") return false;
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

  // Support-first: put human support resources at the front.
  if (profile.supportFirst && HUMAN_FORMATS.has(r.format)) score += 25;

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
  if (weeklyHours > 0 && r.est_hours <= Math.max(1, weeklyHours * 4)) score += 1;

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
 * Pick the best human option (live person, mentor, or class) from the
 * filtered, ranked resources. Goal + language match first; if none match on
 * language, fall back to any human resource for the goal so the user is never
 * left without a human to ask. Returns null only if the library has none.
 */
export function pickPerson(ranked: RankedResource[], profile: Profile): Resource | null {
  const humans = ranked.filter((r) => HUMAN_FORMATS.has(r.resource.format));

  const sameLang = humans.filter((r) => r.resource.language === profile.language);
  const pool = sameLang.length > 0 ? sameLang : humans;

  if (pool.length === 0) return null;
  // Already sorted best-first by rankShortlist.
  return pool[0]!.resource;
}
