import { describe, it, expect } from "vitest";
import { computeConfidence, isConfident, HONEST_OFFLINE_MESSAGE } from "@/lib/rag/confidence";

describe("computeConfidence", () => {
  it("returns 0 for empty", () => {
    expect(computeConfidence([])).toBe(0);
  });
  it("clamps to [0,1]", () => {
    expect(computeConfidence([{ similarity: 2 }])).toBeLessThanOrEqual(1);
    expect(computeConfidence([{ similarity: -1 }])).toBeGreaterThanOrEqual(0);
  });
  it("weights top match double", () => {
    // top=1, rest mean=0  → (2*1 + 0)/3 = 0.6667
    const c = computeConfidence([{ similarity: 1 }, { similarity: 0 }, { similarity: 0 }]);
    expect(c).toBeCloseTo(0.6667, 3);
  });
  it("perfect match yields 1", () => {
    const c = computeConfidence([{ similarity: 1 }, { similarity: 1 }, { similarity: 1 }]);
    expect(c).toBe(1);
  });
});

describe("isConfident", () => {
  it("respects threshold", () => {
    expect(isConfident(0.7, 0.65)).toBe(true);
    expect(isConfident(0.6, 0.65)).toBe(false);
    expect(isConfident(0.65, 0.65)).toBe(true);
  });
});

describe("HONEST_OFFLINE_MESSAGE", () => {
  it("is non-empty and signals uncertainty", () => {
    expect(HONEST_OFFLINE_MESSAGE.toLowerCase()).toContain("don't have enough");
  });
});
