// Dependency-free quiz engine. Immutable: every function returns a new state.
// State is JSON-serializable via serialize()/restore().
import type {
  CurrentResult,
  Next,
  NextRules,
  Profile,
  ProgressView,
  QuizConfig,
  QuizNode,
  QuizOption,
  QuizState,
  TrailEntry,
} from "./types";

export const END = "END";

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
  };
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function getNode(config: QuizConfig, nodeId: string): QuizNode {
  const node = config.nodes[nodeId];
  if (!node) throw new Error(`Unknown node: ${nodeId}`);
  return node;
}

function optionById(node: QuizNode, id: string): QuizOption | undefined {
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
function effectiveOptions(node: QuizNode, optionIds: string[]): QuizOption[] {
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
  added: string[]; // raw `adds` values before splitting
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

function replay(config: QuizConfig, trail: TrailEntry[]): Accumulator {
  const acc = emptyAccumulator();
  for (const entry of trail) {
    const node = config.nodes[entry.nodeId];
    if (!node) continue;
    const effective = effectiveOptions(node, entry.optionIds);
    for (const option of effective) applyOption(acc, option);
  }
  return acc;
}

/** Split raw `adds` into skills vs formats using the validation lists. */
function splitAdded(config: QuizConfig, acc: Accumulator): void {
  const v = config.validation;
  const skillSet = v ? new Set(v.skills) : null;
  const formatSet = v ? new Set(v.formats) : null;
  for (const code of acc.added) {
    if (skillSet?.has(code)) acc.skills.push(code);
    else if (formatSet?.has(code)) acc.formats.push(code);
    // Unknown codes are dropped (config error, not user error).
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

  // Validate codes against the allowed lists.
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

function normalizeSelection(node: QuizNode, optionIds: string[]): string[] {
  const ids = optionIds.filter((id) => optionById(node, id) !== undefined);
  // Dedupe while preserving order.
  const unique = [...new Set(ids)];
  // Apply exclusive: if an exclusive option is selected, keep only it.
  const exclusive = unique.find((id) => optionById(node, id)?.exclusive === true);
  if (exclusive) return [exclusive];
  return unique;
}

function advance(
  state: QuizState,
  config: QuizConfig,
  nodeId: string,
  optionIds: string[],
): QuizState {
  const node = getNode(config, nodeId);
  const normalized = normalizeSelection(node, optionIds);

  // Re-answering an earlier node discards this node and everything after it.
  let trail = state.trail;
  const idx = trail.findIndex((e) => e.nodeId === nodeId);
  if (idx !== -1) trail = trail.slice(0, idx);

  const newTrail = [...trail, { nodeId, optionIds: normalized }];
  const profile = toProfile({ version: state.version, trail: newTrail, current: END, pending: null }, config);

  // Determine the option that drives `next` (last selected, or none).
  const driverOption = normalized.length > 0 ? optionById(node, normalized[normalized.length - 1]!) : undefined;

  return {
    version: state.version,
    trail: newTrail,
    current: evaluateNext(node, driverOption, profile),
    pending: null,
  };
}

export function answer(state: QuizState, nodeId: string, selectedOptionIds: string[], config: QuizConfig): QuizState {
  if (state.current !== nodeId) {
    throw new Error(`answer: expected current node "${state.current}", got "${nodeId}"`);
  }
  return advance(state, config, nodeId, selectedOptionIds);
}

export function skip(state: QuizState, config: QuizConfig): QuizState {
  const node = getNode(config, state.current);
  if (!node.skippable) {
    throw new Error(`skip: node "${state.current}" is not skippable`);
  }
  return advance(state, config, state.current, []);
}

export function back(state: QuizState): QuizState {
  if (state.trail.length === 0) return state;
  const trail = state.trail.slice(0, -1);
  const popped = state.trail[state.trail.length - 1]!;
  return {
    version: state.version,
    trail,
    current: popped.nodeId,
    pending: popped.optionIds,
  };
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export function current(state: QuizState, config: QuizConfig): CurrentResult {
  if (state.current === END) return { done: true };
  const node = getNode(config, state.current);
  const committed = state.trail.find((e) => e.nodeId === state.current);
  const selectedIds = state.pending ?? committed?.optionIds ?? [];
  return {
    nodeId: state.current,
    node,
    selectedIds,
    canSkip: node.skippable === true,
    canBack: state.trail.length > 0,
  };
}

// ---------------------------------------------------------------------------
// Progress (min/max remaining depth from the graph)
// ---------------------------------------------------------------------------

function allNextTargets(node: QuizNode): string[] {
  const targets: string[] = [];
  for (const o of node.options) {
    if (o.next) targets.push(o.next);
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
  const step = state.trail.length + 1;

  const memoMin = new Map<string, number>();
  const memoMax = new Map<string, number>();

  function minToEnd(nodeId: string, seen: Set<string>): number {
    if (nodeId === END) return 0;
    if (seen.has(nodeId)) return 0; // cycle guard
    if (memoMin.has(nodeId)) return memoMin.get(nodeId)!;
    const node = config.nodes[nodeId];
    if (!node) return 0;
    const seenNext = new Set(seen).add(nodeId);
    const targets = allNextTargets(node);
    const dists = targets.map((t) => minToEnd(t, seenNext));
    const result = (dists.length ? Math.min(...dists) : 0) + 1;
    memoMin.set(nodeId, result);
    return result;
  }

  function maxToEnd(nodeId: string, seen: Set<string>): number {
    if (nodeId === END) return 0;
    if (seen.has(nodeId)) return 0; // cycle guard
    if (memoMax.has(nodeId)) return memoMax.get(nodeId)!;
    const node = config.nodes[nodeId];
    if (!node) return 0;
    const seenNext = new Set(seen).add(nodeId);
    const targets = allNextTargets(node);
    const dists = targets.map((t) => maxToEnd(t, seenNext));
    const result = (dists.length ? Math.max(...dists) : 0) + 1;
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
  });
}

export function restore(config: QuizConfig, saved: string): QuizState {
  let parsed: { version?: number; trail?: TrailEntry[]; current?: string; pending?: string[] | null };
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
  };
}

// ---------------------------------------------------------------------------
// Config validation (developer-facing; catches structural mistakes)
// ---------------------------------------------------------------------------

function validateConfig(config: QuizConfig): void {
  if (!config || typeof config.version !== "number") {
    throw new Error("quiz config: missing version");
  }
  if (!config.start || !config.nodes[config.start]) {
    throw new Error(`quiz config: start node "${config.start}" not found`);
  }
  for (const [id, node] of Object.entries(config.nodes)) {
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
