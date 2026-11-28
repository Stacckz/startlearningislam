// Dependency-free quiz engine. Immutable: every function returns a new state.
// State is JSON-serializable via serialize()/restore().
import type {
  ChoiceNode,
  CurrentResult,
  NextRules,
  Profile,
  ProgressView,
  ProbeHistoryItem,
  QuizConfig,
  QuizNode,
  QuizOption,
  QuizState,
  ScaleNode,
  TrailEntry,
} from "./types";
import { nextItemIndex } from "./next-item";

export const END = "END";

export const DEFAULT_SCALE_LABELS = ["Not at all", "A little", "Somewhat", "Mostly", "Completely"];

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

export function start(config: QuizConfig): QuizState {
  validateConfig(config);
  return {
    version: config.version,
    trail: [],
    current: config.start,
    pending: null,
    scale: null,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getNode(config: QuizConfig, nodeId: string): QuizNode {
  const node = config.nodes[nodeId];
  if (!node) throw new Error(`Unknown node: ${nodeId}`);
  return node;
}

function optionById(node: ChoiceNode, id: string): QuizOption | undefined {
  return node.options.find((o) => o.id === id);
}

/**
 * Compute the next node for a given node + selected option.
 * Option-level `next` wins over node-level `next`. Rules are evaluated against
 * the profile so far.
 */
export function evaluateNext(
  node: QuizNode,
  option: QuizOption | undefined,
  profileSoFar: Profile | null,
): string {
  if (option?.next) return option.next;
  if (typeof node.next === "string") return node.next;
  if (node.next && typeof node.next === "object") {
    const rules = node.next as NextRules;
    for (const rule of rules.rules) {
      if (matchesWhen(rule.when, profileSoFar)) return rule.to;
    }
    return rules.default;
  }
  return END;
}

function matchesWhen(
  when: { goalIn?: string[]; hasSkill?: string; lacksSkill?: string },
  profile: Profile | null,
): boolean {
  if (when.goalIn && (!profile || !when.goalIn.includes(profile.goal))) return false;
  if (when.hasSkill && (!profile || !profile.skills.includes(when.hasSkill))) return false;
  if (when.lacksSkill && profile && profile.skills.includes(when.lacksSkill)) return false;
  return true;
}

/** The effective options after applying the `exclusive` rule. */
function effectiveOptions(node: ChoiceNode, optionIds: string[]): QuizOption[] {
  const selected = optionIds
    .map((id) => optionById(node, id))
    .filter((o): o is QuizOption => o !== undefined);
  const exclusive = selected.filter((o) => o.exclusive);
  if (exclusive.length > 0) return exclusive.slice(0, 1);
  return selected;
}

// ---------------------------------------------------------------------------
// Profile accumulation (replays the trail)
// ---------------------------------------------------------------------------

interface Accumulator {
  goal?: string;
  skills: string[];
  language?: string;
  minutesPerWeek?: number;
  formats: string[];
  tradition?: string;
  supportFirst?: boolean;
  region?: string;
  level?: string;
  needsOverview?: boolean;
  added: string[];
}

function emptyAccumulator(): Accumulator {
  return { skills: [], formats: [], added: [] };
}

function applyOption(acc: Accumulator, option: QuizOption): void {
  if (option.sets) {
    for (const [k, v] of Object.entries(option.sets)) {
      (acc as unknown as Record<string, unknown>)[k] = v;
    }
  }
  if (option.adds) {
    for (const code of option.adds) acc.added.push(code);
  }
}

/** Resolve a completed scale probe into placement outputs. */
function resolveProbe(
  node: ScaleNode,
  probe: ProbeHistoryItem[],
  validation: QuizConfig["validation"],
): { skills: string[]; level?: string; needsOverview: boolean } {
  const answered = probe.filter((h) => !h.unsure);
  const unsureCount = probe.length - answered.length;

  const skills: string[] = [];
  for (const h of answered) {
    if ((h.score ?? 0) < 3) continue;
    // Outlier: a lower-index answered item has score <= 1.
    const outlier = answered.some((o) => o.index < h.index && (o.score ?? 0) <= 1);
    if (outlier) continue;
    const item = node.items[h.index];
    if (item) skills.push(item.skill);
  }

  let level: string | undefined;
  if (answered.length > 0) {
    const mean = answered.reduce((s, h) => s + (h.score ?? 0), 0) / answered.length;
    const scaled = Math.round(mean * 4); // 0..16
    const band = validation?.levelBands?.find((b) => scaled >= b.min && scaled <= b.max);
    if (band) level = band.code;
  }

  return { skills: [...new Set(skills)], level, needsOverview: unsureCount >= 2 };
}

function replay(config: QuizConfig, trail: TrailEntry[]): Accumulator {
  const acc = emptyAccumulator();
  for (const entry of trail) {
    const node = config.nodes[entry.nodeId];
    if (!node) continue;
    if ("probe" in entry) {
      const resolved = resolveProbe(node as ScaleNode, entry.probe, config.validation);
      for (const s of resolved.skills) acc.skills.push(s);
      if (resolved.level) acc.level = resolved.level;
      if (resolved.needsOverview) acc.needsOverview = true;
    } else {
      const effective = effectiveOptions(node as ChoiceNode, entry.optionIds);
      for (const option of effective) applyOption(acc, option);
    }
  }
  return acc;
}

function splitAdded(config: QuizConfig, acc: Accumulator): void {
  const v = config.validation;
  const skillSet = v ? new Set(v.skills) : null;
  const formatSet = v ? new Set(v.formats) : null;
  for (const code of acc.added) {
    if (skillSet?.has(code)) acc.skills.push(code);
    else if (formatSet?.has(code)) acc.formats.push(code);
  }
}

function dedupeSorted(list: string[]): string[] {
  return [...new Set(list)].sort();
}

export function toProfile(state: QuizState, config?: QuizConfig): Profile {
  const cfg = config ?? null;
  const acc = replay(cfg as QuizConfig, state.trail);
  splitAdded(cfg as QuizConfig, acc);

  const validation = (cfg as QuizConfig)?.validation;
  const defaults = validation?.defaults ?? {
    language: "en",
    minutesPerWeek: 60,
    tradition: "unstated",
    formats: [],
  };

  const profile: Profile = {
    goal: acc.goal ?? "",
    skills: dedupeSorted(acc.skills),
    language: acc.language ?? defaults.language,
    minutesPerWeek: acc.minutesPerWeek ?? defaults.minutesPerWeek,
    formats: dedupeSorted(acc.formats),
    tradition: acc.tradition ?? defaults.tradition,
  };
  if (acc.supportFirst === true) profile.supportFirst = true;
  if (acc.region) profile.region = acc.region;
  if (acc.level) profile.level = acc.level;
  if (acc.needsOverview) profile.needsOverview = true;

  const v = validation;
  if (v) {
    if (!v.goals.includes(profile.goal)) {
      throw new Error(`toProfile: unknown goal "${profile.goal}"`);
    }
    for (const s of profile.skills) {
      if (!v.skills.includes(s)) throw new Error(`toProfile: unknown skill "${s}"`);
    }
    for (const f of profile.formats) {
      if (!v.formats.includes(f)) throw new Error(`toProfile: unknown format "${f}"`);
    }
    if (!v.languages.includes(profile.language)) {
      throw new Error(`toProfile: unknown language "${profile.language}"`);
    }
    if (profile.tradition && !v.traditions.includes(profile.tradition)) {
      throw new Error(`toProfile: unknown tradition "${profile.tradition}"`);
    }
    if (profile.region && !v.regions.includes(profile.region)) {
      throw new Error(`toProfile: unknown region "${profile.region}"`);
    }
  }

  return profile;
}

// ---------------------------------------------------------------------------
// State transitions
// ---------------------------------------------------------------------------

function normalizeSelection(node: ChoiceNode, optionIds: string[]): string[] {
  const ids = optionIds.filter((id) => optionById(node, id) !== undefined);
  const unique = [...new Set(ids)];
  const exclusive = unique.find((id) => optionById(node, id)?.exclusive === true);
  if (exclusive) return [exclusive];
  return unique;
}

function advanceChoice(
  state: QuizState,
  config: QuizConfig,
  nodeId: string,
  optionIds: string[],
): QuizState {
  const node = getNode(config, nodeId) as ChoiceNode;
  const normalized = normalizeSelection(node, optionIds);

  let trail = state.trail;
  const idx = trail.findIndex((e) => e.nodeId === nodeId);
  if (idx !== -1) trail = trail.slice(0, idx);

  const newTrail: TrailEntry[] = [...trail, { nodeId, optionIds: normalized }];
  const profile = toProfile(
    { version: state.version, trail: newTrail, current: END, pending: null, scale: null },
    config,
  );

  const driverOption =
    normalized.length > 0 ? optionById(node, normalized[normalized.length - 1]!) : undefined;

  return {
    version: state.version,
    trail: newTrail,
    current: evaluateNext(node, driverOption, profile),
    pending: null,
    scale: null,
  };
}

function recordScale(
  state: QuizState,
  config: QuizConfig,
  nodeId: string,
  score: number | null,
): QuizState {
  const node = getNode(config, nodeId) as ScaleNode;
  const scale = state.scale ?? { history: [] };
  const idx = nextItemIndex(node.items.length, scale.history, node.maxQuestions);
  if (idx === null) {
    throw new Error(`scale node "${nodeId}" is already complete`);
  }
  const history: ProbeHistoryItem[] = [
    ...scale.history,
    { index: idx, score, unsure: score === null },
  ];
  const nextIdx = nextItemIndex(node.items.length, history, node.maxQuestions);

  if (nextIdx === null) {
    // Scale complete: commit to trail and advance.
    const newTrail: TrailEntry[] = [...state.trail, { nodeId, probe: history }];
    const profile = toProfile(
      { version: state.version, trail: newTrail, current: END, pending: null, scale: null },
      config,
    );
    return {
      version: state.version,
      trail: newTrail,
      current: evaluateNext(node, undefined, profile),
      pending: null,
      scale: null,
    };
  }

  return { ...state, scale: { history }, current: nodeId };
}

export function answer(
  state: QuizState,
  nodeId: string,
  payload: string[] | { score: number },
  config: QuizConfig,
): QuizState {
  if (state.current !== nodeId) {
    throw new Error(`answer: expected current node "${state.current}", got "${nodeId}"`);
  }
  const node = getNode(config, nodeId);
  if (node.type === "scale") {
    const score = (payload as { score: number }).score;
    return recordScale(state, config, nodeId, score);
  }
  return advanceChoice(state, config, nodeId, payload as string[]);
}

export function skip(state: QuizState, config: QuizConfig): QuizState {
  const node = getNode(config, state.current);
  if (node.type === "scale") {
    // "I'm not sure what this means" => unsure.
    return recordScale(state, config, state.current, null);
  }
  if (!node.skippable) {
    throw new Error(`skip: node "${state.current}" is not skippable`);
  }
  return advanceChoice(state, config, state.current, []);
}

export function back(state: QuizState): QuizState {
  // On an in-progress scale node, undo the last probe answer.
  if (state.scale && state.scale.history.length > 0) {
    return { ...state, scale: { history: state.scale.history.slice(0, -1) } };
  }
  if (state.trail.length === 0) return state;
  const trail = state.trail.slice(0, -1);
  const popped = state.trail[state.trail.length - 1]!;
  if ("probe" in popped) {
    // Re-enter a completed scale node fresh (recompute from edited history).
    return { ...state, trail, current: popped.nodeId, scale: { history: [] }, pending: null };
  }
  return { ...state, trail, current: popped.nodeId, pending: popped.optionIds, scale: null };
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export function current(state: QuizState, config: QuizConfig): CurrentResult {
  if (state.current === END) return { done: true };
  const node = getNode(config, state.current);

  if (node.type === "scale") {
    const scale = state.scale ?? { history: [] };
    const idx = nextItemIndex(node.items.length, scale.history, node.maxQuestions);
    if (idx === null) return { done: true };
    const item = node.items[idx]!;
    const last = scale.history[scale.history.length - 1];
    const showSimpler = last?.unsure && item.simplerText;
    return {
      kind: "scale",
      nodeId: state.current,
      itemId: item.id,
      text: showSimpler ? item.simplerText! : item.text,
      helper: node.helper,
      labels: config.validation?.scaleLabels ?? DEFAULT_SCALE_LABELS,
      estimate: progress(state, config).step,
    };
  }

  const committed = state.trail.find((e) => e.nodeId === state.current);
  const selectedIds =
    state.pending ?? (committed && "optionIds" in committed ? committed.optionIds : []);
  return {
    kind: "choice",
    nodeId: state.current,
    node,
    selectedIds,
    canSkip: node.skippable === true,
    canBack: state.trail.length > 0,
  };
}

// ---------------------------------------------------------------------------
// Progress (scale nodes weigh 3 steps)
// ---------------------------------------------------------------------------

function nodeWeight(node: QuizNode): number {
  return node.type === "scale" ? 3 : 1;
}

function allNextTargets(node: QuizNode): string[] {
  const targets: string[] = [];
  if (node.type !== "scale") {
    for (const o of node.options) if (o.next) targets.push(o.next);
  }
  if (typeof node.next === "string") targets.push(node.next);
  else if (node.next && typeof node.next === "object") {
    const rules = node.next as NextRules;
    for (const r of rules.rules) targets.push(r.to);
    targets.push(rules.default);
  }
  return targets;
}

export function progress(state: QuizState, config: QuizConfig): ProgressView {
  let step = 0;
  for (const e of state.trail) {
    step += "probe" in e ? 3 : 1;
  }
  if (state.scale) {
    step += Math.min(state.scale.history.length, 3);
  }
  step += 1;

  const memoMin = new Map<string, number>();
  const memoMax = new Map<string, number>();

  function minToEnd(nodeId: string, seen: Set<string>): number {
    if (nodeId === END) return 0;
    if (seen.has(nodeId)) return 0;
    if (memoMin.has(nodeId)) return memoMin.get(nodeId)!;
    const node = config.nodes[nodeId];
    if (!node) return 0;
    const seenNext = new Set(seen).add(nodeId);
    const dists = allNextTargets(node).map((t) => minToEnd(t, seenNext));
    const result = (dists.length ? Math.min(...dists) : 0) + nodeWeight(node);
    memoMin.set(nodeId, result);
    return result;
  }

  function maxToEnd(nodeId: string, seen: Set<string>): number {
    if (nodeId === END) return 0;
    if (seen.has(nodeId)) return 0;
    if (memoMax.has(nodeId)) return memoMax.get(nodeId)!;
    const node = config.nodes[nodeId];
    if (!node) return 0;
    const seenNext = new Set(seen).add(nodeId);
    const dists = allNextTargets(node).map((t) => maxToEnd(t, seenNext));
    const result = (dists.length ? Math.max(...dists) : 0) + nodeWeight(node);
    memoMax.set(nodeId, result);
    return result;
  }

  const remaining = minToEnd(state.current, new Set());
  const minTotal = step + remaining;
  const maxTotal = step + maxToEnd(state.current, new Set());
  return { step, aboutTotal: minTotal, minTotal, maxTotal };
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export function serialize(state: QuizState): string {
  return JSON.stringify({
    version: state.version,
    trail: state.trail,
    current: state.current,
    pending: state.pending,
    scale: state.scale,
  });
}

export function restore(config: QuizConfig, saved: string): QuizState {
  let parsed: {
    version?: number;
    trail?: TrailEntry[];
    current?: string;
    pending?: string[] | null;
    scale?: { history: ProbeHistoryItem[] } | null;
  };
  try {
    parsed = JSON.parse(saved) as typeof parsed;
  } catch {
    return start(config);
  }
  if (!parsed || parsed.version !== config.version) return start(config);
  return {
    version: config.version,
    trail: Array.isArray(parsed.trail) ? parsed.trail : [],
    current: typeof parsed.current === "string" ? parsed.current : config.start,
    pending: Array.isArray(parsed.pending) ? parsed.pending : null,
    scale: parsed.scale && Array.isArray(parsed.scale.history) ? parsed.scale : null,
  };
}

// ---------------------------------------------------------------------------
// Config validation (developer-facing)
// ---------------------------------------------------------------------------

function validateConfig(config: QuizConfig): void {
  if (!config || typeof config.version !== "number") {
    throw new Error("quiz config: missing version");
  }
  if (!config.start || !config.nodes[config.start]) {
    throw new Error(`quiz config: start node "${config.start}" not found`);
  }
  for (const [id, node] of Object.entries(config.nodes)) {
    if (node.type === "scale") {
      if (node.maxQuestions > node.items.length) {
        throw new Error(`quiz config: scale node "${id}" maxQuestions > items.length`);
      }
      const ids = node.items.map((i) => i.id);
      if (new Set(ids).size !== ids.length) {
        throw new Error(`quiz config: scale node "${id}" has duplicate item ids`);
      }
      continue;
    }
    if (node.type !== "single" && node.type !== "multi") {
      throw new Error(`quiz config: node "${id}" has invalid type`);
    }
    if (node.type === "single" && node.options.some((o) => o.exclusive)) {
      throw new Error(`quiz config: single node "${id}" has an exclusive option`);
    }
    const ids = node.options.map((o) => o.id);
    if (new Set(ids).size !== ids.length) {
      throw new Error(`quiz config: node "${id}" has duplicate option ids`);
    }
  }
}
