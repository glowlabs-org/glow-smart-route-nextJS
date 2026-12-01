import { describe, expect, it } from "vitest";
import {
  getBoughtFarmTotalWeeks,
  hasReceivedFinalPayout,
} from "../farm-reward-end";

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

describe("getBoughtFarmTotalWeeks", () => {
  it("adds weeks left to weeks earned", () => {
    expect(
      getBoughtFarmTotalWeeks({ totalWeeksEarned: 34, weeksLeft: 41 }, 99)
    ).toBe(75);
  });

  it("equals weeks earned once the farm has ended", () => {
    expect(
      getBoughtFarmTotalWeeks({ totalWeeksEarned: 100, weeksLeft: 0 }, 100)
    ).toBe(100);
  });

  it("falls back to the default when weeks left is unknown", () => {
    expect(
      getBoughtFarmTotalWeeks({ totalWeeksEarned: 34, weeksLeft: null }, 99)
    ).toBe(99);
    expect(getBoughtFarmTotalWeeks({ totalWeeksEarned: 34 }, 100)).toBe(100);
  });
});
