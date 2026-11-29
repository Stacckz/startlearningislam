// Plan builder: filter -> rank -> (AI or deterministic) -> validate ids ->
// refill -> enforce prerequisite order -> enforce max steps -> ensure a human.
import type {
  AiPlanResult,
  LibraryIndex,
  PlanResponse,
  PlanStep,
  Profile,
  Resource,
  ShortlistItem,
} from "./types";
import { filterLibrary, pickPerson, rankShortlist } from "./rank";
import { orderByPrereqs } from "./prereq";
import { callGemini } from "./gemini";
import { planId, profileKey } from "./hash";

export const MAX_STEPS = 12;
export const SHORTLIST_MAX = 40;

export interface AiConfig {
  enabled: boolean;
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface BuildPlanOptions {
  index: LibraryIndex;
  profile: Profile;
  ai?: AiConfig;
  onAiError?: (kind: string, message: string) => void;
}

function toShortlistItem(r: Resource): ShortlistItem {
  return {
    resourceId: r.id,
    title: r.title,
    summary: r.summary,
    format: r.format,
    level: r.level,
    estHours: r.est_hours,
    topics: r.topics,
    teachesSkills: r.teaches_skills,
  };
}

function toStep(r: Resource, order: number, reason: string): PlanStep {
  const step: PlanStep = {
    order,
    resourceId: r.id,
    title: r.title,
    url: r.url,
    creator: r.creator,
    summary: r.summary,
    format: r.format,
    level: r.level,
    estHours: r.est_hours,
    lastChecked: r.last_checked,
    reason,
  };
  if (r.format === "helpline") {
    if (r.hours_or_schedule) step.hours = r.hours_or_schedule;
    step.note = "Hours can change. Check the official page.";
  }
  return step;
}

/** Neutral, factual fallback "why this" note (no rulings, no free text). */
function deterministicReason(r: Resource, profile: Profile, index: LibraryIndex): string {
  const wanted = new Set(profile.skills);
  const taught = r.teaches_skills.filter((s) => wanted.has(s));
  if (taught.length > 0) {
    const names = taught.map((s) => index.skillsById.get(s)?.name ?? s);
    return `Teaches ${names.slice(0, 2).join(" and ")}`;
  }
  if (r.prereq_skills.length > 0) {
    const names = r.prereq_skills.map((s) => index.skillsById.get(s)?.name ?? s);
    return `Builds on ${names.slice(0, 2).join(" and ")}`;
  }
  const goal = index.goalsById.get(profile.goal);
  return `A starting point for ${goal?.label ?? profile.goal}`;
}

function sanitizeReason(text: string | undefined, fallback: string): string {
  const t = (text ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (t.length === 0) return fallback;
  return t.slice(0, 200);
}

/** Validate + dedupe AI ids, refill from ranked, cap to MAX_STEPS. */
function resolveSteps(
  aiResult: AiPlanResult | null,
  ranked: { resource: Resource }[],
  profile: Profile,
  index: LibraryIndex,
): { steps: PlanStep[]; usedAi: boolean } {
  const rankedById = new Map(ranked.map((r, i) => [r.resource.id, i]));
  const reasonById = new Map<string, string>();
  const selectedIds: string[] = [];

  if (aiResult && Array.isArray(aiResult.steps)) {
    const seen = new Set<string>();
    for (const s of aiResult.steps) {
      const id = typeof s.resourceId === "string" ? s.resourceId : "";
      // Only accept ids that are actually in the ranked shortlist.
      if (!id || !rankedById.has(id) || seen.has(id)) continue;
      seen.add(id);
      selectedIds.push(id);
      reasonById.set(id, s.reason ?? "");
    }
  }

  // Refill any remaining slots from the ranked list (drops unknown ids).
  if (selectedIds.length < MAX_STEPS) {
    for (const r of ranked) {
      if (selectedIds.length >= MAX_STEPS) break;
      if (reasonById.has(r.resource.id)) continue;
      selectedIds.push(r.resource.id);
    }
  }

  const selectedResources = selectedIds
    .map((id) => index.byId.get(id))
    .filter((r): r is Resource => r !== undefined);

  const ordered = orderByPrereqs(selectedResources, profile.skills);

  const steps = ordered.map((r, i) => {
    const aiReason = reasonById.get(r.id);
    const reason = aiReason
      ? sanitizeReason(aiReason, deterministicReason(r, profile, index))
      : deterministicReason(r, profile, index);
    return toStep(r, i + 1, reason);
  });

  return { steps, usedAi: aiResult !== null && selectedIds.some((id) => reasonById.has(id)) };
}

/**
 * Build a personalized, ordered plan. Returns deterministic results if the AI
 * is disabled, unconfigured, or fails/times out. Never invents ids or URLs.
 */
export async function buildPlan(opts: BuildPlanOptions): Promise<PlanResponse> {
  const { index, profile } = opts;

  const filtered = filterLibrary(index.active, profile);
  const ranked = rankShortlist(filtered, profile, SHORTLIST_MAX);

  let aiResult: AiPlanResult | null = null;
  let generatedBy: PlanResponse["generatedBy"] = "deterministic";

  const ai = opts.ai;
  if (ai?.enabled && ai.apiKey) {
    try {
      const shortlist = ranked.map((r) => toShortlistItem(r.resource));
      if (shortlist.length > 0) {
        aiResult = await callGemini(
          profile,
          shortlist,
          {
            apiKey: ai.apiKey,
            model: ai.model ?? "gemini-3.5-flash-lite",
            fetchImpl: ai.fetchImpl,
            timeoutMs: ai.timeoutMs,
          },
        );
        generatedBy = "ai";
      }
    } catch (e) {
      generatedBy = "deterministic";
      const err = e as { kind?: string; message?: string };
      opts.onAiError?.(err.kind ?? "unknown", err.message ?? String(e));
    }
  }

  let { steps, usedAi } = resolveSteps(aiResult, ranked, profile, index);

  // needsOverview: put a plain-language overview/glossary resource first.
  if (profile.needsOverview) {
    const overview = filtered.find((r) =>
      r.topics.some((t) => ["overview", "glossary", "basics", "introduction"].includes(t.toLowerCase())),
    );
    if (overview && !steps.some((s) => s.resourceId === overview.id)) {
      const overviewStep = toStep(overview, 1, "A plain-language overview to start");
      steps = [overviewStep, ...steps.map((s) => ({ ...s, order: s.order + 1 }))].slice(0, MAX_STEPS);
    }
  }

  const personResource = pickPerson(index.active, profile);
  const person = personResource
    ? toStep(
        personResource,
        0,
        sanitizeReason(
          aiResult?.person?.reason,
          deterministicReason(personResource, profile, index),
        ),
      )
    : null;

  return {
    planId: planId(profileKey(profile), index.version),
    steps,
    person,
    // Only report "ai" if the model actually contributed a selection.
    generatedBy: usedAi ? "ai" : "deterministic",
    libraryVersion: index.version,
  };
}
