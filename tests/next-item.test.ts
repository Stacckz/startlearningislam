import { describe, it, expect } from "vitest";
import { nextItemIndex, type ProbeHistoryItem } from "../packages/quiz-engine/src/next-item";

const h = (index: number, score: number | null): ProbeHistoryItem => ({
  index,
  score,
  unsure: score === null,
});

describe("nextItemIndex", () => {
  it("starts at the middle of the pool", () => {
    expect(nextItemIndex(6, [], 4)).toBe(3);
    expect(nextItemIndex(5, [], 4)).toBe(2);
  });

  it("score 3 or 4 goes to the nearest harder item", () => {
    expect(nextItemIndex(6, [h(3, 4)], 4)).toBe(4);
    expect(nextItemIndex(6, [h(3, 3)], 4)).toBe(4);
  });

  it("score 0 or 1 goes to the nearest easier item", () => {
    expect(nextItemIndex(6, [h(3, 0)], 4)).toBe(2);
    expect(nextItemIndex(6, [h(3, 1)], 4)).toBe(2);
  });

  it("score 2 checks the item one step easier first", () => {
    expect(nextItemIndex(6, [h(3, 2)], 4)).toBe(2);
  });

  it("score 2 at index 0 goes to the nearest harder item", () => {
    expect(nextItemIndex(6, [h(0, 2)], 4)).toBe(1);
  });

  it("score 2 at index 1 goes to the one-step-easier item", () => {
    expect(nextItemIndex(6, [h(1, 2)], 4)).toBe(0);
  });

  it("all scores 0 never repeats and stops at maxQuestions", () => {
    let history: ProbeHistoryItem[] = [];
    let idx = nextItemIndex(6, history, 4);
    const seen: number[] = [];
    while (idx !== null) {
      expect(seen).not.toContain(idx);
      seen.push(idx);
      history = [...history, h(idx, 0)];
      idx = nextItemIndex(6, history, 4);
    }
    expect(seen).toEqual([3, 2, 1, 0]);
  });

  it("all scores 4 never repeats and stops at maxQuestions", () => {
    let history: ProbeHistoryItem[] = [];
    let idx = nextItemIndex(6, history, 4);
    const seen: number[] = [];
    while (idx !== null) {
      expect(seen).not.toContain(idx);
      seen.push(idx);
      history = [...history, h(idx, 4)];
      idx = nextItemIndex(6, history, 4);
    }
    expect(seen).toEqual([3, 4, 5, 2]);
  });

  it("stops after two unsure answers", () => {
    expect(nextItemIndex(6, [h(3, null), h(2, null)], 4)).toBe(null);
  });

  it("one unsure then a score continues", () => {
    // unsure at 3 -> easier 2; then score 4 -> harder from 2 -> 4.
    expect(nextItemIndex(6, [h(3, null), h(2, 4)], 4)).toBe(4);
  });

  it("unsure goes to the nearest easier item", () => {
    expect(nextItemIndex(6, [h(3, null)], 4)).toBe(2);
  });

  it("unsure at index 0 stops (no easier item)", () => {
    expect(nextItemIndex(6, [h(0, null)], 4)).toBe(null);
  });

  it("stops when maxQuestions is reached", () => {
    expect(nextItemIndex(6, [h(3, 4), h(4, 4), h(5, 4), h(2, 4)], 4)).toBe(null);
  });

  it("falls back to the other direction when one side is exhausted", () => {
    // At index 4 with everything harder asked: go easier.
    expect(nextItemIndex(6, [h(3, 4), h(4, 4), h(5, 4)], 4)).toBe(2);
  });
});
