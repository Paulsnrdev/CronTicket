import { describe, expect, it } from "vitest";

import { salesMilestone } from "./milestones";

describe("salesMilestone", () => {
  it("steps 10, 25, 50, then the same steps at every power of ten", () => {
    const cases: [number, number][] = [
      [0, 0],
      [9, 0],
      [10, 10],
      [24, 10],
      [25, 25],
      [99, 50],
      [100, 100],
      [260, 250],
      [999, 500],
      [1000, 1000],
      [7400, 5000],
      [25_000, 25_000],
    ];
    for (const [sold, milestone] of cases) expect(salesMilestone(sold), `${sold} sold`).toBe(milestone);
  });
});
