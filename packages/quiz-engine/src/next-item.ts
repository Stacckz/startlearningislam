// Pure next-item rule for the adaptive scale probe. No dependencies.

export interface ProbeHistoryItem {
  index: number;
  /** 0..4, or null when the learner was unsure. */
  score: number | null;
  unsure: boolean;
}

/**
 * Choose the next item index to ask, or null to stop.
 *
 * Rules (as specified):
 * - Stop when askedCount >= maxQuestions, or unsureCount >= 2, or no
 *   unanswered items remain.
 * - First item: pool middle (floor(poolSize / 2)).
 * - Never repeat an item. When a direction has no unanswered items, take the
 *   nearest unanswered item in that direction, then the other direction.
 * - After "unsure": nearest unanswered easier item (lower index). If none, stop.
 * - score 3 or 4: nearest unanswered harder item; if none, nearest easier.
 * - score 0 or 1: nearest unanswered easier item; if none, nearest harder.
 * - score 2: if the item one step easier exists and is unasked, ask it;
 *   otherwise the nearest unanswered harder item (then easier).
 */
export function nextItemIndex(
  poolSize: number,
  history: ProbeHistoryItem[],
  maxQuestions: number,
): number | null {
  if (poolSize <= 0) return null;
  if (history.length >= maxQuestions) return null;

  const unsureCount = history.reduce((n, h) => n + (h.unsure ? 1 : 0), 0);
  if (unsureCount >= 2) return null;

  const asked = new Set(history.map((h) => h.index));
  const unanswered = (i: number) => i >= 0 && i < poolSize && !asked.has(i);

  if (history.length === 0) {
    return Math.floor(poolSize / 2);
  }

  const last = history[history.length - 1]!;

  if (last.unsure) {
    for (let i = last.index - 1; i >= 0; i--) {
      if (unanswered(i)) return i;
    }
    return null;
  }

  const score = last.score!;

  if (score >= 3) {
    for (let i = last.index + 1; i < poolSize; i++) {
      if (unanswered(i)) return i;
    }
    for (let i = last.index - 1; i >= 0; i--) {
      if (unanswered(i)) return i;
    }
    return null;
  }

  if (score <= 1) {
    for (let i = last.index - 1; i >= 0; i--) {
      if (unanswered(i)) return i;
    }
    for (let i = last.index + 1; i < poolSize; i++) {
      if (unanswered(i)) return i;
    }
    return null;
  }

  // score === 2
  if (last.index - 1 >= 0 && unanswered(last.index - 1)) {
    return last.index - 1;
  }
  for (let i = last.index + 1; i < poolSize; i++) {
    if (unanswered(i)) return i;
  }
  for (let i = last.index - 1; i >= 0; i--) {
    if (unanswered(i)) return i;
  }
  return null;
}
