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
