/**
 * True once a farm has been paid for its last reward week (`endEpochInclusive`
 * from the rewards breakdown), so it will earn nothing more.
 *
 * Use this, not `weeksLeft === 0`, before hiding a farm's last payout:
 * `weeksLeft` reaches 0 in the final week itself, before a late weekly report
 * has delivered that week's payout.
 */
export function hasReceivedFinalPayout(farm: {
  endEpochInclusive?: number | null;
  weeklyBreakdown: ReadonlyArray<{ weekNumber: number }>;
}): boolean {
  const endWeek = farm.endEpochInclusive;
  if (endWeek === null || endWeek === undefined) return false;
  let lastPaidWeek = -1;
  for (const week of farm.weeklyBreakdown) {
    lastPaidWeek = Math.max(lastPaidWeek, week.weekNumber);
  }
  return lastPaidWeek >= endWeek;
}

/**
 * Total reward weeks for a bought farm: weeks earned plus the backend's
 * `weeksLeft`, so miners who bought mid-life and ended farms read correctly.
 * Falls back to `defaultTotal` (100 for delegations, 99 for miners) when
 * `weeksLeft` is unknown.
 */
export function getBoughtFarmTotalWeeks(
  farm: { totalWeeksEarned: number; weeksLeft?: number | null },
  defaultTotal: number
): number {
  if (typeof farm.weeksLeft !== "number") return defaultTotal;
  return Math.max(farm.totalWeeksEarned + farm.weeksLeft, 1);
}
