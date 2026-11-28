// Config validator for questions.json. Pure functions, no Node-only APIs.
import type { NextRules, QuizConfig, QuizNode } from "./types";

export interface ValidateContext {
  questions: QuizConfig;
  goals: string[];
  skills: { code: string; prerequisites: string[] }[];
  constants: {
    formats: string[];
    languages: string[];
    traditions: string[];
    regions: string[];
    timeBuckets: { minutesPerWeek: number }[];
  };
  prayerGoals?: string[];
  mentorGoal?: string;
}

export interface PathReport {
  code: string;
  minDepth: number;
  maxDepth: number;
  pathCount: number;
}

export interface ValidationResult {
  errors: string[];
  report: {
    paths: PathReport[];
    totalNodes: number;
    reachableNodes: number;
  };
}

const FORBIDDEN_WORDS = ["new muslim", "revert", "convert"];

const SCALAR_SET_KEYS = new Set(["goal", "language", "minutesPerWeek", "tradition", "supportFirst", "region"]);

function optionTargets(node: QuizNode): string[] {
  if (node.type === "scale") return [];
  return node.options.filter((o) => o.next).map((o) => o.next!);
}

function nextTargets(node: QuizNode): string[] {
  const targets = optionTargets(node);
  if (typeof node.next === "string") targets.push(node.next);
  else if (node.next && typeof node.next === "object") {
    const rules = node.next as NextRules;
    for (const r of rules.rules) targets.push(r.to);
    targets.push(rules.default);
  }
  return [...new Set(targets)];
}

function structuralTargets(node: QuizNode): string[] {
  return nextTargets(node);
}

export function validateQuestions(ctx: ValidateContext): ValidationResult {
  const { questions, goals, skills, constants } = ctx;
  const prayerGoals = ctx.prayerGoals ?? ["pray-wudu", "memorize-quran", "quran-reading-tajweed"];
  const mentorGoal = ctx.mentorGoal ?? "find-mentor-community";

  const errors: string[] = [];
  const nodes = questions.nodes;
  const goalSet = new Set(goals);
  const skillSet = new Set(skills.map((s) => s.code));
  const formatSet = new Set(constants.formats);
  const languageSet = new Set(constants.languages);
  const traditionSet = new Set(constants.traditions);
  const regionSet = new Set(constants.regions);
  const timeBucketValues = new Set(constants.timeBuckets.map((t) => t.minutesPerWeek));

  const nodeIds = Object.keys(nodes);

  // 1. Structural checks per node.
  const seenNodeIds = new Set<string>();
  for (const id of nodeIds) {
    if (seenNodeIds.has(id)) errors.push(`duplicate node id: ${id}`);
    seenNodeIds.add(id);
    const node = nodes[id]!;

    if (node.type === "scale") {
      // Scale node checks.
      if (node.maxQuestions > node.items.length) {
        errors.push(`node ${id}: maxQuestions (${node.maxQuestions}) > items length (${node.items.length})`);
      }
      const itemIds = node.items.map((i) => i.id);
      if (new Set(itemIds).size !== itemIds.length) errors.push(`node ${id}: duplicate scale item ids`);
      for (const item of node.items) {
        if (!skillSet.has(item.skill)) errors.push(`node ${id}: item "${item.id}" uses unknown skill "${item.skill}"`);
        if (item.text.trim().length === 0) errors.push(`node ${id}: item "${item.id}" has empty text`);
        if (item.text.length > 140) errors.push(`node ${id}: item "${item.id}" text > 140 chars`);
        if (item.simplerText && item.simplerText.length > 140) {
          errors.push(`node ${id}: item "${item.id}" simplerText > 140 chars`);
        }
        for (const w of FORBIDDEN_WORDS) {
          if (item.text.toLowerCase().includes(w)) {
            errors.push(`node ${id}: item "${item.id}" contains forbidden word "${w}"`);
          }
        }
      }
      const text = `${node.prompt} ${node.helper ?? ""}`.toLowerCase();
      for (const w of FORBIDDEN_WORDS) {
        if (text.includes(w)) errors.push(`node ${id}: prompt contains forbidden word "${w}"`);
      }
      continue;
    }

    // Choice node checks.
    if (node.type !== "single" && node.type !== "multi") {
      errors.push(`node ${id}: invalid type "${(node as { type: string }).type}"`);
      continue;
    }
    const optIds = node.options.map((o) => o.id);
    if (new Set(optIds).size !== optIds.length) errors.push(`node ${id}: duplicate option ids`);

    if (node.type === "single" && node.options.some((o) => o.exclusive)) {
      errors.push(`node ${id}: exclusive option on a single-select node`);
    }
    if (node.type === "multi") {
      const hasNone = node.options.some((o) => !o.adds || o.adds.length === 0);
      if (!hasNone) errors.push(`node ${id}: multi node has no "none" option`);
    }
    for (const o of node.options) {
      if (o.label.length > 100) errors.push(`node ${id}: option "${o.id}" label > 100 chars`);
    }
    if (node.helper && node.helper.length > 160) errors.push(`node ${id}: helper > 160 chars`);

    const text = `${node.prompt} ${node.helper ?? ""}`.toLowerCase();
    for (const w of FORBIDDEN_WORDS) {
      if (text.includes(w)) errors.push(`node ${id}: prompt contains forbidden word "${w}"`);
    }
    for (const o of node.options) {
      for (const w of FORBIDDEN_WORDS) {
        if (o.label.toLowerCase().includes(w)) {
          errors.push(`node ${id}: option "${o.id}" label contains forbidden word "${w}"`);
        }
      }
    }
    for (const o of node.options) {
      if (o.sets) {
        for (const [k, v] of Object.entries(o.sets)) {
          if (!SCALAR_SET_KEYS.has(k)) errors.push(`node ${id}: option "${o.id}" sets unknown field "${k}"`);
          else if (k === "goal" && typeof v === "string" && !goalSet.has(v)) errors.push(`node ${id}: option "${o.id}" sets unknown goal "${v}"`);
          else if (k === "language" && typeof v === "string" && !languageSet.has(v)) errors.push(`node ${id}: option "${o.id}" sets unknown language "${v}"`);
          else if (k === "tradition" && typeof v === "string" && !traditionSet.has(v)) errors.push(`node ${id}: option "${o.id}" sets unknown tradition "${v}"`);
          else if (k === "region" && typeof v === "string" && !regionSet.has(v)) errors.push(`node ${id}: option "${o.id}" sets unknown region "${v}"`);
          else if (k === "minutesPerWeek" && typeof v === "number" && !timeBucketValues.has(v)) errors.push(`node ${id}: option "${o.id}" sets minutesPerWeek ${v} not in time buckets`);
        }
      }
      if (o.adds) {
        for (const code of o.adds) {
          if (!skillSet.has(code) && !formatSet.has(code)) errors.push(`node ${id}: option "${o.id}" adds unknown code "${code}"`);
        }
      }
    }
  }

  // 2. next references point to existing nodes or END.
  for (const id of nodeIds) {
    const node = nodes[id]!;
    for (const t of structuralTargets(node)) {
      if (t !== "END" && !nodes[t]) errors.push(`node ${id}: next points to missing node "${t}"`);
    }
  }

  // 3. start node exists.
  if (!nodes[questions.start]) errors.push(`start node "${questions.start}" not found`);

  // 4. Reachability + cycle detection.
  const reachable = new Set<string>();
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function dfs(id: string): void {
    if (id === "END" || !nodes[id]) return;
    if (visiting.has(id)) {
      errors.push(`forward cycle detected at node "${id}"`);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    reachable.add(id);
    for (const t of structuralTargets(nodes[id]!)) dfs(t);
    visiting.delete(id);
    visited.add(id);
  }
  dfs(questions.start);

  for (const id of nodeIds) {
    if (!reachable.has(id)) errors.push(`node ${id}: unreachable from start`);
  }

  // 5. Skill prerequisites + cycles.
  const skillByCode = new Map(skills.map((s) => [s.code, s]));
  for (const s of skills) {
    for (const p of s.prerequisites) {
      if (!skillByCode.has(p)) errors.push(`skill ${s.code}: unknown prerequisite "${p}"`);
    }
  }
  const skillColor = new Map<string, number>();
  const skillStack: string[] = [];
  function visitSkill(code: string): void {
    skillColor.set(code, 1);
    skillStack.push(code);
    const s = skillByCode.get(code);
    if (s) {
      for (const p of s.prerequisites) {
        const c = skillColor.get(p) ?? 0;
        if (c === 1) {
          errors.push(`skill prerequisite cycle: ${[...skillStack.slice(skillStack.indexOf(p)), p].join(" -> ")}`);
        } else if (c === 0 && skillByCode.has(p)) {
          visitSkill(p);
        }
      }
    }
    skillStack.pop();
    skillColor.set(code, 2);
  }
  for (const code of skillByCode.keys()) {
    if ((skillColor.get(code) ?? 0) === 0) visitSkill(code);
  }

  // 6. Identify the tradition node and location node.
  function nodeSetsField(id: string, field: string): boolean {
    const node = nodes[id];
    if (!node || node.type === "scale") return false;
    return node.options.some((o) => o.sets && field in (o.sets ?? {}));
  }
  const traditionNode = nodeIds.find((id) => nodeSetsField(id, "tradition"));
  const locationNode = nodeIds.find((id) => nodeSetsField(id, "region"));

  // 7. Goal option enumeration + per-goal analysis.
  const startNode = nodes[questions.start]!;
  if (startNode.type === "scale") {
    errors.push("start node must be a choice node");
  } else {
    const goalOptions = startNode.options.filter((o) => o.sets && typeof o.sets.goal === "string");

    const report: PathReport[] = [];

    for (const goalOpt of goalOptions) {
      const goal = goalOpt.sets!.goal as string;
      const startTarget = goalOpt.next ?? (typeof startNode.next === "string" ? startNode.next : undefined);
      if (!startTarget) continue;

      const seen = new Set<string>();
      const stack = [startTarget];
      while (stack.length > 0) {
        const id = stack.pop()!;
        if (id === "END" || !nodes[id] || seen.has(id)) continue;
        seen.add(id);
        const node = nodes[id]!;
        for (const o of optionTargets(node)) stack.push(o);
        if (typeof node.next === "string") stack.push(node.next);
        else if (node.next && typeof node.next === "object") {
          const rules = node.next as NextRules;
          for (const r of rules.rules) {
            const matches = r.when.goalIn ? r.when.goalIn.includes(goal) : true;
            if (matches) stack.push(r.to);
            if (r.when.hasSkill || r.when.lacksSkill) stack.push(r.to);
          }
          stack.push(rules.default);
        }
      }

      const depths = new Set<number>();
      function depthDFS(id: string, d: number, onPath: Set<string>): void {
        if (id === "END") {
          depths.add(d);
          return;
        }
        if (!nodes[id] || onPath.has(id)) return;
        const nextOn = new Set(onPath).add(id);
        const node = nodes[id]!;
        const targets = new Set<string>();
        for (const o of optionTargets(node)) targets.add(o);
        if (typeof node.next === "string") targets.add(node.next);
        else if (node.next && typeof node.next === "object") {
          const rules = node.next as NextRules;
          for (const r of rules.rules) {
            if (r.when.goalIn ? r.when.goalIn.includes(goal) : true) targets.add(r.to);
          }
          targets.add(rules.default);
        }
        if (targets.size === 0) targets.add("END");
        for (const t of targets) depthDFS(t, d + 1, nextOn);
      }
      depthDFS(startTarget, 1, new Set([questions.start]));

      const minDepth = depths.size ? Math.min(...depths) : 0;
      const maxDepth = depths.size ? Math.max(...depths) : 0;

      const paths = new Set<string>();
      function countPaths(id: string, seq: string[]): void {
        if (id === "END") {
          paths.add(seq.join(">"));
          return;
        }
        if (!nodes[id] || seq.includes(id)) return;
        const node = nodes[id]!;
        const targets = new Set<string>();
        for (const o of optionTargets(node)) targets.add(o);
        if (typeof node.next === "string") targets.add(node.next);
        else if (node.next && typeof node.next === "object") {
          const rules = node.next as NextRules;
          for (const r of rules.rules) {
            if (r.when.goalIn ? r.when.goalIn.includes(goal) : true) targets.add(r.to);
          }
          targets.add(rules.default);
        }
        if (targets.size === 0) targets.add("END");
        for (const t of targets) countPaths(t, [...seq, id]);
      }
      countPaths(startTarget, [questions.start]);

      report.push({ code: goal, minDepth, maxDepth, pathCount: paths.size });

      const totalMin = minDepth + 1;
      const totalMax = maxDepth + 1;
      if (totalMin < 4 || totalMax > 8) {
        errors.push(`goal ${goal}: path length ${totalMin}..${totalMax} outside 4..8`);
      }

      if (traditionNode && seen.has(traditionNode) && !prayerGoals.includes(goal)) {
        errors.push(`goal ${goal}: tradition question reachable from a non-prayer goal`);
      }
      if (locationNode && seen.has(locationNode) && goal !== mentorGoal) {
        errors.push(`goal ${goal}: location question reachable from a non-mentor goal`);
      }
    }

    return {
      errors: [...new Set(errors)],
      report: {
        paths: report,
        totalNodes: nodeIds.length,
        reachableNodes: reachable.size,
      },
    };
  }

  return {
    errors: [...new Set(errors)],
    report: {
      paths: [],
      totalNodes: nodeIds.length,
      reachableNodes: reachable.size,
    },
  };
}
