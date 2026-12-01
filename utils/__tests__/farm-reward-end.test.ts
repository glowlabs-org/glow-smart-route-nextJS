import { describe, expect, it } from "vitest";
import { hasReceivedFinalPayout } from "../farm-reward-end";

const weeks = (...numbers: number[]) =>
  numbers.map((weekNumber) => ({ weekNumber }));

describe("hasReceivedFinalPayout", () => {
  it("is true once the last reward week has been paid", () => {
    expect(
      hasReceivedFinalPayout({
        endEpochInclusive: 159,
        weeklyBreakdown: weeks(157, 158, 159),
      })
    ).toBe(true);
  });

  it("is false in the final week before its report lands", () => {
    expect(
      hasReceivedFinalPayout({
        endEpochInclusive: 159,
        weeklyBreakdown: weeks(157, 158),
      })
    ).toBe(false);
  });

  it("is false when the end week is unknown", () => {
    expect(
      hasReceivedFinalPayout({
        endEpochInclusive: null,
        weeklyBreakdown: weeks(158, 159),
      })
    ).toBe(false);
  });

  it("does not depend on row order", () => {
    expect(
      hasReceivedFinalPayout({
        endEpochInclusive: 159,
        weeklyBreakdown: weeks(159, 157, 158),
      })
    ).toBe(true);
  });
});
