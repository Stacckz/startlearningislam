// Prerequisite-aware ordering. Pure logic, no I/O.
import type { Resource } from "./types";

/**
 * Order resources so that a resource that teaches a skill appears before any
 * resource that requires that skill. A prerequisite is only considered an
 * ordering constraint if it is actually taught by some resource in the given
 * set; prerequisites satisfied by the user's known skills, or not taught by
 * any selected resource, do not block. Never drops a resource: cycles and
 * otherwise-unresolvable prerequisites fall back to rank order.
 *
 * The input array must already be in rank order (best-first). The output is a
 * topological sort that preserves rank order as much as possible.
 */
export function orderByPrereqs(
  resources: Resource[],
  knownSkills: string[],
): Resource[] {
  const known = new Set(knownSkills);

  // Set of skills taught anywhere in the selected set.
  const taughtInSet = new Set<string>();
  for (const r of resources) {
    for (const s of r.teaches_skills) taughtInSet.add(s);
  }

  // A prerequisite blocks only if it is taught by another resource in the set
  // (and the user doesn't already know it).
  const requiredBy = new Map<string, number[]>();
  const unmet = new Map<number, Set<string>>(); // index -> unmet prereq skills
  const remaining = new Map<number, Resource>();

  resources.forEach((r, i) => {
    remaining.set(i, r);
    const needs = new Set<string>();
    for (const p of r.prereq_skills) {
      if (known.has(p)) continue;
      if (!taughtInSet.has(p)) continue; // external: not teachable by this set
      needs.add(p);
      const list = requiredBy.get(p) ?? [];
      list.push(i);
      requiredBy.set(p, list);
    }
    unmet.set(i, needs);
  });

  const result: Resource[] = [];
  const satisfied = new Set<string>(known);

  while (remaining.size > 0) {
    // Find the highest-ranked remaining resource whose in-set prereqs are met.
    let readyIndex = -1;
    for (const i of remaining.keys()) {
      if ((unmet.get(i)?.size ?? 0) === 0) {
        readyIndex = i;
        break;
      }
    }

    if (readyIndex === -1) {
      // Cycle: place the highest-ranked remaining resource anyway.
      const fallback = remaining.keys().next().value;
      if (fallback === undefined) break;
      readyIndex = fallback;
    }

    const r = remaining.get(readyIndex)!;
    result.push(r);
    remaining.delete(readyIndex);
    unmet.delete(readyIndex);

    for (const s of r.teaches_skills) {
      if (satisfied.has(s)) continue;
      satisfied.add(s);
      const dependents = requiredBy.get(s) ?? [];
      for (const dep of dependents) {
        unmet.get(dep)?.delete(s);
      }
    }
  }

  return result;
}
