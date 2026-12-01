"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Gift, ChevronRight, ExternalLink } from "lucide-react";
import {
  useRewardsBreakdown,
  formatGLW,
  formatUSDC,
  useSplitsActivity,
  useMiningCenter,
  useMiningScore,
} from "@/hooks";
import { useWalletFarms, useRegions } from "@/hooks";
import { useLang } from "@/lib/i18n";
import type { RewardsBreakdownResponse } from "@/hooks/hub-fractions";
import type { SplitActivity } from "@/hooks/hub-listings";
import { FallbackImage } from "@/components/ui/fallback-image";
import { useGlowSpotPrice } from "@/hooks/useGlowPrices";
import { formatUnits } from "viem";
import { DECIMALS_BY_TOKEN } from "@glowlabs-org/utils/browser";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { estimateMiningCenterWeeklyGlw } from "@/utils/sponsorships-in-progress";
import { getCurrentEpoch } from "@/utils/getCurrentEpoch";
import { isPendingStartStatus } from "@/utils/pending-start-cards";

interface RewardsBreakdownPanelProps {
  walletAddress: string | undefined;
  rewardsBreakdownData?: RewardsBreakdownResponse | null;
  isRewardsBreakdownLoading?: boolean;
  isRewardsBreakdownError?: boolean;
  splitsActivity?: SplitActivity[];
}

export function RewardsBreakdownPanel({
  walletAddress,
  rewardsBreakdownData,
  isRewardsBreakdownLoading,
  isRewardsBreakdownError,
  splitsActivity: preloadedSplitsActivity,
}: RewardsBreakdownPanelProps) {
  const { t } = useLang();
  const rb = t.bigDialogs.rewardsBreakdown;
  const [selectedFarmForDetails, setSelectedFarmForDetails] = useState<{
    farmId: string;
    farmName: string;
    type: "launchpad" | "mining-center" | "other";
  } | null>(null);

  const rewardsBreakdownQuery = useRewardsBreakdown({
    walletAddress: walletAddress || null,
    enabled: Boolean(walletAddress) && rewardsBreakdownData === undefined,
  });
  const data = rewardsBreakdownData ?? rewardsBreakdownQuery.data;
  const isLoading =
    isRewardsBreakdownLoading ?? rewardsBreakdownQuery.isLoading;
  const isError = isRewardsBreakdownError ?? rewardsBreakdownQuery.isError;

  const { farms: purchasedFarms } = useWalletFarms({
    walletAddress: walletAddress || undefined,
    enabled: Boolean(walletAddress),
  });
  const splitsActivityQuery = useSplitsActivity({
    walletAddress: walletAddress || undefined,
    enabled: Boolean(walletAddress) && preloadedSplitsActivity === undefined,
    limit: 200,
  });
  const splitsActivity = React.useMemo(
    () => preloadedSplitsActivity ?? splitsActivityQuery.activity ?? [],
    [preloadedSplitsActivity, splitsActivityQuery.activity],
  );

  const { regions } = useRegions();

  const { spotPrice } = useGlowSpotPrice();

  const recentPendingMiningFarmIds = React.useMemo(() => {
    return new Set(
      (data?.recentPurchasesWithoutRewards || [])
        .filter((purchase) => purchase.types.includes("mining-center"))
        .map((purchase) => purchase.farmId)
    );
  }, [data?.recentPurchasesWithoutRewards]);

  const pendingMiningPurchasesByApplication = React.useMemo(() => {
    const map = new Map<
      string,
      { applicationId: string; farmId: string; userSteps: number }
    >();
    if (!data) return map;

    for (const evt of splitsActivity) {
      if (evt.fractionType !== "mining-center") continue;
      if (
        !isPendingStartStatus({
          fractionType: "mining-center",
          status: evt.fractionStatus ?? "",
        })
      ) {
        continue;
      }

      const farmId = evt.farmId ?? evt.applicationId;
      if (!farmId || !recentPendingMiningFarmIds.has(farmId)) continue;

      const eventEpoch = getCurrentEpoch(Number(evt.timestamp ?? 0));
      if (eventEpoch <= data.weekRange.endWeek) continue;

      const existing = map.get(evt.applicationId) ?? {
        applicationId: evt.applicationId,
        farmId,
        userSteps: 0,
      };
      existing.userSteps += evt.stepsPurchased ?? 0;
      map.set(evt.applicationId, existing);
    }

    return map;
  }, [data, recentPendingMiningFarmIds, splitsActivity]);

  const { applications: pendingMiningCenterListings = [] } = useMiningCenter({
    filters: { paymentCurrency: "USDC", includeFilled: true },
    enabled:
      Boolean(walletAddress) && pendingMiningPurchasesByApplication.size > 0,
  });

  const pendingMiningCenterListingById = React.useMemo(() => {
    const map = new Map<string, (typeof pendingMiningCenterListings)[number]>();
    for (const app of pendingMiningCenterListings) {
      map.set(app.id, app);
    }
    return map;
  }, [pendingMiningCenterListings]);

  const pendingMiningAppsForScores = React.useMemo(() => {
    return Array.from(pendingMiningPurchasesByApplication.values())
      .map((entry) => pendingMiningCenterListingById.get(entry.applicationId))
      .filter((app): app is (typeof pendingMiningCenterListings)[number] =>
        Boolean(app)
      );
  }, [pendingMiningCenterListingById, pendingMiningPurchasesByApplication]);

  const { miningScoreMap } = useMiningScore({
    applications: pendingMiningAppsForScores,
    enabled: pendingMiningAppsForScores.length > 0,
  });

  const pendingMiningWeeklyGlwByFarmId = React.useMemo(() => {
    const map = new Map<string, number>();
    const rewardedMiningFarmIds = new Set(
      (data?.farmDetails ?? [])
        .filter((detail) => detail.type === "mining-center")
        .map((detail) => detail.farmId),
    );

    for (const entry of pendingMiningPurchasesByApplication.values()) {
      const farmMetadata = purchasedFarms.find((f) => f.farmId === entry.farmId);
      const canUseCurrentMinerRewardEstimate =
        !rewardedMiningFarmIds.has(entry.farmId) &&
        Boolean(farmMetadata?.userWeeklyRewards?.glwInflationRewardsFromMiner);
      const estimatedWeeklyGlw = canUseCurrentMinerRewardEstimate
        ? Number(
            formatUnits(
              BigInt(
                farmMetadata?.userWeeklyRewards?.glwInflationRewardsFromMiner ??
                  "0",
              ),
              DECIMALS_BY_TOKEN["GLW"],
            ),
          )
        : estimateMiningCenterWeeklyGlw({
            miningScore: miningScoreMap.get(entry.applicationId),
            userSteps: entry.userSteps,
          });
      if (estimatedWeeklyGlw <= 0) continue;

      map.set(
        entry.farmId,
        (map.get(entry.farmId) ?? 0) + estimatedWeeklyGlw
      );
    }

    return map;
  }, [data?.farmDetails, miningScoreMap, pendingMiningPurchasesByApplication, purchasedFarms]);

  const formatGlwEstimate = React.useCallback((value: number) => {
    if (!Number.isFinite(value) || value <= 0) return "0.00";
    if (value >= 1000) {
      return value.toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      });
    }
    return value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }, []);

  const recentPurchases = data?.recentPurchasesWithoutRewards || [];
  const pendingFarms = recentPurchases
    .map((purchase) => {
      const farmMetadata = purchasedFarms.find(
        (f) => f.farmId === purchase.farmId,
      );
      if (!farmMetadata) return null;
      return {
        ...purchase,
        farmMetadata,
      };
    })
    .filter((f) => f !== null);

  const pendingEstimatedWeeklyGlwTotal = React.useMemo(() => {
    return pendingFarms.reduce((sum, pending) => {
      const rewards = pending.farmMetadata.userWeeklyRewards;
      if (!rewards) return sum;

      const isMinerOnlyPending =
        pending.types.length === 1 && pending.types[0] === "mining-center";
      if (isMinerOnlyPending) {
        return sum + (pendingMiningWeeklyGlwByFarmId.get(pending.farmId) ?? 0);
      }

      const inflationGlw = Number(rewards.glwInflationRewards || 0);
      const pdGlw = Number(rewards.protocolDepositRewards || 0);
      const total = Number.isFinite(inflationGlw + pdGlw)
        ? inflationGlw + pdGlw
        : 0;

      return sum + total;
    }, 0);
  }, [pendingFarms, pendingMiningWeeklyGlwByFarmId]);

  if (isLoading) {
    return (
      <Card className="mb-8">
        <CardHeader className="pb-4">
          <CardTitle className="text-2xl font-bold">
            Miners & Delegations
          </CardTitle>
          <CardDescription className="text-base mt-2">
            Loading your rewards data...
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardContent className="p-6">
                  <Skeleton className="h-4 w-32 mb-3" />
                  <Skeleton className="h-8 w-40 mb-2" />
                  <Skeleton className="h-4 w-48" />
                </CardContent>
              </Card>
              <Card className="bg-muted/30">
                <CardContent className="p-6">
                  <Skeleton className="h-4 w-24 mb-1" />
                  <Skeleton className="h-10 w-48" />
                </CardContent>
              </Card>
            </div>
            <div>
              <Skeleton className="h-6 w-32 mb-4" />
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <Card key={i} className="overflow-hidden">
                    <CardContent className="p-0">
                      <Skeleton className="w-full h-40" />
                      <div className="p-5 space-y-4">
                        <Skeleton className="h-5 w-32" />
                        <div className="space-y-2.5">
                          <Skeleton className="h-4 w-full" />
                          <Skeleton className="h-4 w-full" />
                          <Skeleton className="h-4 w-full" />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return null;
  }

  const delegations = data.farmDetails.filter((f) => f.type === "launchpad");
  const miners = data.farmDetails.filter((f) => f.type === "mining-center");
  const otherFarms = data.otherFarmsWithRewards?.farms || [];

  const formatPDRewards = (value: string, asset: string | null): string => {
    try {
      const decimals = asset === "USDG" || asset === "GCTL" ? 1e6 : 1e18;
      const num = Number(value) / decimals;
      return num.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    } catch {
      return "0.00";
    }
  };

  const totalEarnings =
    Number(data.rewards.delegator.allWeeks) +
    Number(data.rewards.miner.allWeeks);
  const formattedTotalEarnings = formatGLW(totalEarnings.toString());

  const totalEarningsInDollars =
    spotPrice !== null
      ? Number(formatUnits(BigInt(totalEarnings), DECIMALS_BY_TOKEN["GLW"])) *
        spotPrice
      : null;

  const delegatedGLW = formatGLW(
    (
      Number(data.totals.totalGlwDelegated) +
      Number(data.delegatedAfterWeekRange.totalGlwDelegatedAfter)
    ).toString(),
  );
  const spentUSDC = formatUSDC(data.totals.totalUsdcSpentByMiners);

  const pendingDelegatedGLW = formatGLW(
    data.delegatedAfterWeekRange.totalGlwDelegatedAfter,
  );
  const pendingSpentUSDC = formatUSDC(
    data.delegatedAfterWeekRange.totalUsdcSpentAfter,
  );
  const hasPendingDelegations =
    Number(data.delegatedAfterWeekRange.totalGlwDelegatedAfter) > 0;
  const hasPendingMining =
    Number(data.delegatedAfterWeekRange.totalUsdcSpentAfter) > 0;

  const hasDelegations = delegations.length > 0 || hasPendingDelegations;
  const hasMiners = miners.length > 0 || hasPendingMining;

  const lastWeekTotal =
    Number(data.rewards.delegator.lastWeek) +
    Number(data.rewards.miner.lastWeek);
  const formattedLastWeek = formatGLW(lastWeekTotal.toString());

  const weeksWithRewards = data.weekRange.weeksWithRewards;

  const calculatePaybackFromAPY = (apyPercent: string): string => {
    const apy = Number(apyPercent);
    if (apy === 0 || !isFinite(apy)) return "∞";
    const paybackWeeks = (100 / apy) * 52;
    return paybackWeeks.toFixed(1);
  };

  const minerPaybackWeeks = calculatePaybackFromAPY(data.apy.minerApyPercent);

  const calculateTotalPayback = (): string => {
    if (lastWeekTotal === 0) return "∞";
    const totalInvestedInGLW = Number(data.totals.totalGlwDelegated);
    const avgWeeklyEarnings = totalEarnings / weeksWithRewards;
    if (avgWeeklyEarnings === 0) return "∞";
    const weeksToPayback = totalInvestedInGLW / avgWeeklyEarnings;
    if (weeksToPayback < 0 || !isFinite(weeksToPayback)) return "∞";
    return weeksToPayback.toFixed(1);
  };

  const totalPaybackWeeks = hasDelegations
    ? calculateTotalPayback()
    : minerPaybackWeeks;

  const getPaybackColor = (weeks: string): string => {
    if (weeks === "∞") return "text-muted-foreground";
    const weeksNum = Number(weeks);
    if (weeksNum <= 52) return "text-green-600 dark:text-green-400";
    if (weeksNum <= 104) return "text-orange-500 dark:text-orange-400";
    return "text-red-600 dark:text-red-400";
  };

  const getDescription = () => {
    if (hasDelegations && hasMiners) {
      return rb.delegationsAndMinersDesc;
    }
    if (hasDelegations) {
      return rb.delegationsDesc;
    }
    if (hasMiners) {
      return rb.minersDesc;
    }
    return rb.rewardsDesc;
  };

  const getFarmMetadata = (farmId: string) => {
    return purchasedFarms.find((f) => f.farmId === farmId);
  };

  const getRegionName = (farmId: string) => {
    const farm = getFarmMetadata(farmId);
    if (!farm) return null;
    const region = regions.find((r) => r.id === farm.regionId);
    return region?.name || `Region ${farm.regionId}`;
  };

  const selectedFarmDetails = selectedFarmForDetails
    ? selectedFarmForDetails.type === "other"
      ? data?.otherFarmsWithRewards.farms.find(
          (f) => f.farmId === selectedFarmForDetails.farmId,
        )
      : data?.farmDetails.find(
          (f) =>
            f.farmId === selectedFarmForDetails.farmId &&
            f.type === selectedFarmForDetails.type,
        )
    : null;

  return (
    <>
      {/* Weekly Breakdown Dialog */}
      <Dialog
        open={selectedFarmForDetails !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedFarmForDetails(null);
        }}
      >
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedFarmForDetails?.farmName}</DialogTitle>
            <DialogDescription>
              {rb.weeklyFor(
                selectedFarmForDetails?.type === "launchpad"
                  ? rb.delegationNoun
                  : selectedFarmForDetails?.type === "mining-center"
                    ? rb.minerNoun
                    : rb.farmNoun,
              )}
            </DialogDescription>
          </DialogHeader>

          {selectedFarmDetails?.weeklyBreakdown && (
            <div className="space-y-4">
              <div className="rounded-lg border">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="text-left p-3 font-medium">{rb.week}</th>
                        <th className="text-right p-3 font-medium">
                          {rb.emissions}
                        </th>
                        <th className="text-right p-3 font-medium">
                          {rb.protocolDeposit}
                        </th>
                        <th className="text-right p-3 font-medium">{rb.total}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedFarmDetails.weeklyBreakdown
                        .slice()
                        .reverse()
                        .map(
                          (week: {
                            weekNumber: number;
                            inflationRewards: string;
                            protocolDepositRewards: string;
                            totalRewards: string;
                          }) => {
                            const isOtherFarm =
                              selectedFarmForDetails?.type === "other";
                            const asset = isOtherFarm
                              ? (selectedFarmDetails as any)?.asset
                              : null;
                            const pdAsset =
                              !asset || asset === "GLW" ? "GLW" : asset;

                            return (
                              <tr
                                key={week.weekNumber}
                                className="border-b last:border-0"
                              >
                                <td className="p-3 font-medium">
                                  {week.weekNumber}
                                </td>
                                <td className="p-3 text-right">
                                  {formatGLW(week.inflationRewards)} GLW
                                </td>
                                <td className="p-3 text-right">
                                  {!asset || asset === "GLW"
                                    ? formatGLW(week.protocolDepositRewards)
                                    : formatPDRewards(
                                        week.protocolDepositRewards,
                                        asset,
                                      )}{" "}
                                  {pdAsset}
                                </td>
                                <td className="p-3 text-right font-semibold">
                                  {formatGLW(week.inflationRewards)}{" "}
                                  {Number(week.protocolDepositRewards) > 0 &&
                                    (!asset || asset === "GLW") && (
                                      <>
                                        +{" "}
                                        {formatGLW(week.protocolDepositRewards)}
                                      </>
                                    )}{" "}
                                  GLW
                                  {Number(week.protocolDepositRewards) > 0 &&
                                    asset &&
                                    asset !== "GLW" && (
                                      <span className="text-xs text-muted-foreground ml-1">
                                        +{" "}
                                        {formatPDRewards(
                                          week.protocolDepositRewards,
                                          asset,
                                        )}{" "}
                                        {asset}
                                      </span>
                                    )}
                                </td>
                              </tr>
                            );
                          },
                        )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-muted/50 font-semibold">
                        <td className="p-3">{rb.total}</td>
                        <td className="p-3 text-right">
                          {formatGLW(selectedFarmDetails.totalInflationRewards)}{" "}
                          GLW
                        </td>
                        <td className="p-3 text-right">
                          {(() => {
                            const isOtherFarm =
                              selectedFarmForDetails?.type === "other";
                            const asset = isOtherFarm
                              ? (selectedFarmDetails as any)?.asset
                              : null;
                            const pdAsset =
                              !asset || asset === "GLW" ? "GLW" : asset;

                            return (
                              <>
                                {!asset || asset === "GLW"
                                  ? formatGLW(
                                      selectedFarmDetails.totalProtocolDepositRewards,
                                    )
                                  : formatPDRewards(
                                      selectedFarmDetails.totalProtocolDepositRewards,
                                      asset,
                                    )}{" "}
                                {pdAsset}
                              </>
                            );
                          })()}
                        </td>
                        <td className="p-3 text-right">
                          {(() => {
                            const isOtherFarm =
                              selectedFarmForDetails?.type === "other";
                            const asset = isOtherFarm
                              ? (selectedFarmDetails as any)?.asset
                              : null;

                            if (!asset || asset === "GLW") {
                              return (
                                <>
                                  {formatGLW(
                                    (
                                      Number(
                                        selectedFarmDetails.totalInflationRewards,
                                      ) +
                                      Number(
                                        selectedFarmDetails.totalProtocolDepositRewards,
                                      )
                                    ).toString(),
                                  )}{" "}
                                  GLW
                                </>
                              );
                            }

                            return (
                              <>
                                {formatGLW(
                                  selectedFarmDetails.totalInflationRewards,
                                )}{" "}
                                GLW
                                {Number(
                                  selectedFarmDetails.totalProtocolDepositRewards,
                                ) > 0 && (
                                  <span className="text-xs text-muted-foreground ml-1">
                                    +{" "}
                                    {formatPDRewards(
                                      selectedFarmDetails.totalProtocolDepositRewards,
                                      asset,
                                    )}{" "}
                                    {asset}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Card className="mb-8">
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex-1">
              <CardTitle className="text-2xl font-bold">
                Miners & Delegations
              </CardTitle>
              <CardDescription className="text-base mt-2">
                {getDescription()}
              </CardDescription>
            </div>
            <Button
              variant="default"
              size="default"
              onClick={() => {
                const claimsPanel = document.getElementById("claims-panel");
                if (claimsPanel) {
                  claimsPanel.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                }
              }}
              className="w-full sm:w-auto"
            >
              <Gift className="w-4 h-4 mr-2" />
              {rb.claimRewards}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-8">
            {/* Overview and Total */}
            <div className={`grid gap-4 grid-cols-1 md:grid-cols-2`}>
              {hasDelegations && (
                <Card>
                  <CardContent className="p-6 py-2">
                    <div className="text-sm text-muted-foreground mb-3">
                      {rb.delegated}
                    </div>
                    <div className="text-4xl font-bold mb-3">
                      {delegatedGLW} GLW
                    </div>
                    <div className="text-sm text-muted-foreground mb-3">
                      across {delegations.length}{" "}
                      {delegations.length === 1 ? "farm" : "farms"}
                    </div>
                  </CardContent>
                </Card>
              )}

              <Card className="bg-muted/30">
                <CardContent className="p-6 py-2">
                  {totalEarnings === 0 && pendingEstimatedWeeklyGlwTotal > 0 ? (
                    <>
                      <div className="text-sm text-muted-foreground mb-3">
                        {rb.estWeeklyRewards}
                      </div>
                      <div className="text-4xl font-bold mb-3">
                        ~
                        {formatGlwEstimate(pendingEstimatedWeeklyGlwTotal)} GLW
                        <span className="text-xl text-muted-foreground ml-2">
                          / wk
                        </span>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        Your purchases are confirmed. Rewards start after the
                        week closes and auditors post the next batch.
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-sm text-muted-foreground mb-3">
                        Total Earned from Miners and Delegations
                      </div>
                      <div className="text-4xl font-bold mb-3">
                        {formattedTotalEarnings} GLW
                        {totalEarningsInDollars !== null && (
                          <span className="text-xl text-muted-foreground ml-2">
                            ≈ $
                            {totalEarningsInDollars.toLocaleString("en-US", {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 0,
                            })}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-baseline gap-2 text-sm">
                          <span className="font-medium">
                            {formattedLastWeek} GLW
                          </span>
                          <span className="text-muted-foreground text-xs">
                            last week
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          over {weeksWithRewards}{" "}
                          {weeksWithRewards === 1 ? "week" : "weeks"}
                        </div>
                      </div>
                    </>
                  )}

                  {totalEarnings > 0 && (hasDelegations || hasMiners) && (
                    <div className="mt-3 pt-3 border-t space-y-2">
                      <div className="flex h-2 w-full rounded-full overflow-hidden bg-muted">
                        {hasDelegations && (
                          <div
                            className="bg-accent"
                            style={{
                              width: `${
                                (Number(data.rewards.delegator.allWeeks) /
                                  totalEarnings) *
                                100
                              }%`,
                            }}
                          />
                        )}
                        {hasMiners && (
                          <div
                            className="bg-[#fcd0aa]"
                            style={{
                              width: `${
                                (Number(data.rewards.miner.allWeeks) /
                                  totalEarnings) *
                                100
                              }%`,
                            }}
                          />
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        {hasDelegations && (
                          <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-accent" />
                            <span className="text-muted-foreground">
                              Delegations:{" "}
                              <span className="font-medium text-foreground">
                                {(
                                  (Number(data.rewards.delegator.allWeeks) /
                                    totalEarnings) *
                                  100
                                ).toFixed(1)}
                                %
                              </span>
                            </span>
                          </div>
                        )}
                        {hasMiners && (
                          <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-[#fcd0aa]" />
                            <span className="text-muted-foreground">
                              Mining:{" "}
                              <span className="font-medium text-foreground">
                                {(
                                  (Number(data.rewards.miner.allWeeks) /
                                    totalEarnings) *
                                  100
                                ).toFixed(1)}
                                %
                              </span>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Delegations */}
            {delegations.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold">{rb.delegations}</h3>
                  <span className="text-sm text-muted-foreground">
                    Total Earned:{" "}
                    <span className="font-semibold text-foreground">
                      {formatGLW(data.rewards.delegator.allWeeks)} GLW
                    </span>
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                  {delegations.map((farm, idx) => {
                    const farmMetadata = getFarmMetadata(farm.farmId);
                    const regionName = getRegionName(farm.farmId);
                    const farmName =
                      farmMetadata?.name ||
                      `Farm ${farm.farmId.substring(0, 8)}`;
                    const mainImg =
                      farmMetadata?.afterInstallPictures?.[0]?.url ||
                      "/images/sections/residential.jpg";

                    return (
                      <Card key={farm.farmId} className="overflow-hidden">
                        <CardContent className="p-0">
                          <FallbackImage
                            src={mainImg}
                            widthForProxy={800}
                            quality={70}
                            alt={`${farmName} main`}
                            className="w-full h-40 object-cover"
                            loading={idx < 3 ? "eager" : "lazy"}
                            decoding="async"
                            fetchPriority={idx < 3 ? "high" : "auto"}
                          />

                          <div className="p-5 space-y-4">
                            <div>
                              <h3 className="font-semibold text-base mb-1">
                                {farmName}
                              </h3>
                              {regionName && (
                                <p className="text-sm text-muted-foreground">
                                  {regionName}
                                </p>
                              )}
                            </div>

                            <div className="space-y-3 text-sm">
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-muted-foreground">
                                  {rb.delegated}
                                </span>
                                <span className="font-semibold">
                                  {formatGLW(farm.amountInvested)} GLW
                                </span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-muted-foreground">
                                  {rb.weeksRemaining}
                                </span>
                                <span className="font-semibold">
                                  {farm.weeksLeft ??
                                    Math.max(0, 100 - farm.totalWeeksEarned)}
                                </span>
                              </div>
                              <div className="flex justify-between items-center pb-2 border-b">
                                <span className="text-xs text-muted-foreground">
                                  {rb.lastWeek}
                                </span>
                                <span className="font-medium">
                                  {formatGLW(farm.lastWeekRewards)} GLW
                                </span>
                              </div>
                              <div className="space-y-2">
                                <div className="flex h-8 w-full rounded-md overflow-hidden bg-muted">
                                  <div
                                    className="bg-accent flex items-center justify-center"
                                    style={{
                                      width: `${
                                        Number(farm.totalEarnedSoFar) > 0
                                          ? (Number(
                                              farm.totalInflationRewards,
                                            ) /
                                              Number(farm.totalEarnedSoFar)) *
                                            100
                                          : 50
                                      }%`,
                                    }}
                                  />
                                  <div
                                    className="bg-[#fcd0aa] flex items-center justify-center"
                                    style={{
                                      width: `${
                                        Number(farm.totalEarnedSoFar) > 0
                                          ? (Number(
                                              farm.totalProtocolDepositRewards,
                                            ) /
                                              Number(farm.totalEarnedSoFar)) *
                                            100
                                          : 50
                                      }%`,
                                    }}
                                  />
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-accent" />
                                    <span className="text-muted-foreground">
                                      Emissions:{" "}
                                      <span className="font-medium text-foreground">
                                        {formatGLW(farm.totalInflationRewards)}{" "}
                                        GLW
                                      </span>
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-[#fcd0aa]" />
                                    <span className="text-muted-foreground">
                                      PD:{" "}
                                      <span className="font-medium text-foreground">
                                        {formatGLW(
                                          farm.totalProtocolDepositRewards,
                                        )}{" "}
                                        GLW
                                      </span>
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-muted-foreground">
                                  {rb.totalEarned}
                                </span>
                                <span className="font-semibold">
                                  {formatGLW(farm.totalEarnedSoFar)} GLW
                                </span>
                              </div>
                            </div>

                            <div className="flex gap-2 mt-4">
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1"
                                onClick={() => {
                                  setSelectedFarmForDetails({
                                    farmId: farm.farmId,
                                    farmName,
                                    type: "launchpad",
                                  });
                                }}
                              >
                                {rb.seeDetails}
                                <ChevronRight className="w-4 h-4 ml-2" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1"
                                onClick={() => {
                                  window.open(
                                    `https://glow.org/audits/${farm.farmId}`,
                                    "_blank",
                                  );
                                }}
                              >
                                {rb.seeAudit}
                                <ExternalLink className="w-4 h-4 ml-2" />
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Mining */}
            {miners.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold">{rb.mining}</h3>
                  <span className="text-sm text-muted-foreground">
                    Total Earned:{" "}
                    <span className="font-semibold text-foreground">
                      {formatGLW(data.rewards.miner.allWeeks)} GLW
                    </span>
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                  {miners.map((farm, idx) => {
                    const farmMetadata = getFarmMetadata(farm.farmId);
                    const regionName = getRegionName(farm.farmId);
                    const farmName =
                      farmMetadata?.name ||
                      `Farm ${farm.farmId.substring(0, 8)}`;
                    const mainImg =
                      farmMetadata?.afterInstallPictures?.[0]?.url ||
                      "/images/sections/residential.jpg";

                    return (
                      <Card key={farm.farmId} className="overflow-hidden">
                        <CardContent className="p-0">
                          <FallbackImage
                            src={mainImg}
                            widthForProxy={800}
                            quality={70}
                            alt={`${farmName} main`}
                            className="w-full h-40 object-cover"
                            loading={idx < 3 ? "eager" : "lazy"}
                            decoding="async"
                            fetchPriority={idx < 3 ? "high" : "auto"}
                          />

                          <div className="p-5 space-y-4">
                            <div>
                              <h3 className="font-semibold text-base mb-1">
                                {farmName}
                              </h3>
                              {regionName && (
                                <p className="text-sm text-muted-foreground">
                                  {regionName}
                                </p>
                              )}
                            </div>

                            <div className="space-y-3 text-sm">
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-muted-foreground">
                                  {rb.weeksRemaining}
                                </span>
                                <span className="font-semibold">
                                  {farm.weeksLeft ??
                                    Math.max(0, 99 - farm.totalWeeksEarned)}
                                </span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-muted-foreground">
                                  {rb.lastWeek}
                                </span>
                                <span className="font-medium">
                                  {formatGLW(farm.lastWeekRewards)} GLW
                                </span>
                              </div>
                              <div className="flex justify-between items-center pt-2 border-t">
                                <span className="text-xs text-muted-foreground">
                                  {rb.totalEarned}
                                </span>
                                <span className="font-semibold">
                                  {formatGLW(farm.totalEarnedSoFar)} GLW
                                </span>
                              </div>
                            </div>

                            <div className="flex gap-2 mt-4">
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1"
                                onClick={() => {
                                  setSelectedFarmForDetails({
                                    farmId: farm.farmId,
                                    farmName,
                                    type: "mining-center",
                                  });
                                }}
                              >
                                {rb.seeDetails}
                                <ChevronRight className="w-4 h-4 ml-2" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1"
                                onClick={() => {
                                  window.open(
                                    `https://glow.org/audits/${farm.farmId}`,
                                    "_blank",
                                  );
                                }}
                              >
                                {rb.seeAudit}
                                <ExternalLink className="w-4 h-4 ml-2" />
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Other Farms with Rewards */}
            {otherFarms.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-semibold">{rb.otherRewards}</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Farms where you have reward splits (e.g., farm owner
                      rewards)
                    </p>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <span>Total Earned:</span>
                      <div className="flex flex-col items-end">
                        <span className="font-semibold text-foreground">
                          {formatGLW(
                            otherFarms
                              .reduce(
                                (sum, farm) =>
                                  sum + Number(farm.totalInflationRewards),
                                0,
                              )
                              .toString(),
                          )}{" "}
                          GLW
                        </span>
                        {otherFarms.some(
                          (f) => Number(f.totalProtocolDepositRewards) > 0,
                        ) && (
                          <span className="text-xs">
                            + PD in various assets
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                  {otherFarms.map((farm, idx) => {
                    const farmMetadata = getFarmMetadata(farm.farmId);
                    const regionName = getRegionName(farm.farmId);
                    const farmName =
                      farm.farmName ||
                      farmMetadata?.name ||
                      `Farm ${farm.farmId.substring(0, 8)}`;
                    const mainImg =
                      farmMetadata?.afterInstallPictures?.[0]?.url ||
                      "/images/sections/residential.jpg";

                    return (
                      <Card key={farm.farmId} className="overflow-hidden">
                        <CardContent className="p-0">
                          <FallbackImage
                            src={mainImg}
                            widthForProxy={800}
                            quality={70}
                            alt={`${farmName} main`}
                            className="w-full h-40 object-cover"
                            loading={idx < 3 ? "eager" : "lazy"}
                            decoding="async"
                            fetchPriority={idx < 3 ? "high" : "auto"}
                          />

                          <div className="p-5 space-y-4">
                            <div>
                              <h3 className="font-semibold text-base mb-1">
                                {farmName}
                              </h3>
                              {regionName && (
                                <p className="text-sm text-muted-foreground">
                                  {regionName}
                                </p>
                              )}
                            </div>

                            <div className="space-y-3 text-sm">
                              {farm.weeksLeft !== null && (
                                <div className="flex justify-between items-center">
                                  <span className="text-xs text-muted-foreground">
                                    {rb.weeksRemaining}
                                  </span>
                                  <span className="font-semibold">
                                    {farm.weeksLeft}
                                  </span>
                                </div>
                              )}
                              {farm.asset && (
                                <div className="flex justify-between items-center">
                                  <span className="text-xs text-muted-foreground">
                                    {rb.pdAsset}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className="font-medium"
                                  >
                                    {farm.asset}
                                  </Badge>
                                </div>
                              )}
                              <div className="flex justify-between items-center pb-2 border-b">
                                <span className="text-xs text-muted-foreground">
                                  {rb.lastWeek}
                                </span>
                                <span className="font-medium">
                                  {formatGLW(farm.lastWeekRewards)} GLW
                                </span>
                              </div>
                              <div className="space-y-2">
                                <div className="flex h-8 w-full rounded-md overflow-hidden bg-muted">
                                  {(() => {
                                    const inflationGLW =
                                      Number(farm.totalInflationRewards) / 1e18;
                                    const pdDecimals =
                                      farm.asset === "USDG" ||
                                      farm.asset === "GCTL"
                                        ? 1e6
                                        : 1e18;
                                    const pdAmount =
                                      Number(farm.totalProtocolDepositRewards) /
                                      pdDecimals;
                                    const total = inflationGLW + pdAmount;
                                    const inflationPercent =
                                      total > 0
                                        ? (inflationGLW / total) * 100
                                        : 50;
                                    const pdPercent =
                                      total > 0 ? (pdAmount / total) * 100 : 50;

                                    return (
                                      <>
                                        <div
                                          className="bg-accent flex items-center justify-center"
                                          style={{
                                            width: `${inflationPercent}%`,
                                          }}
                                        />
                                        <div
                                          className="bg-[#fcd0aa] flex items-center justify-center"
                                          style={{
                                            width: `${pdPercent}%`,
                                          }}
                                        />
                                      </>
                                    );
                                  })()}
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-accent" />
                                    <span className="text-muted-foreground">
                                      Emissions:{" "}
                                      <span className="font-medium text-foreground">
                                        {formatGLW(farm.totalInflationRewards)}{" "}
                                        GLW
                                      </span>
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-[#fcd0aa]" />
                                    <span className="text-muted-foreground">
                                      PD:{" "}
                                      <span className="font-medium text-foreground">
                                        {formatPDRewards(
                                          farm.totalProtocolDepositRewards,
                                          farm.asset,
                                        )}{" "}
                                        {farm.asset || "GLW"}
                                      </span>
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex justify-between items-center pt-2 border-t">
                                <span className="text-xs text-muted-foreground">
                                  {rb.totalEarned} on V2
                                </span>
                                <div className="flex flex-col items-end gap-1">
                                  {!farm.asset || farm.asset === "GLW" ? (
                                    <span className="font-semibold">
                                      {formatGLW(
                                        (
                                          Number(farm.totalInflationRewards) +
                                          Number(
                                            farm.totalProtocolDepositRewards,
                                          )
                                        ).toString(),
                                      )}{" "}
                                      GLW
                                    </span>
                                  ) : (
                                    <>
                                      <span className="font-semibold">
                                        {formatGLW(farm.totalInflationRewards)}{" "}
                                        GLW
                                      </span>
                                      {Number(
                                        farm.totalProtocolDepositRewards,
                                      ) > 0 && (
                                        <span className="text-xs font-medium text-muted-foreground">
                                          +{" "}
                                          {formatPDRewards(
                                            farm.totalProtocolDepositRewards,
                                            farm.asset,
                                          )}{" "}
                                          {farm.asset}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex gap-2 mt-4">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => {
                                setSelectedFarmForDetails({
                                  farmId: farm.farmId,
                                  farmName:
                                    farm.farmName ||
                                    `Farm ${farm.farmId.substring(0, 8)}`,
                                  type: "other",
                                });
                              }}
                            >
                              {rb.seeDetails}
                              <ChevronRight className="w-4 h-4 ml-2" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => {
                                window.open(
                                  `https://glow.org/audits/${farm.farmId}`,
                                  "_blank",
                                );
                              }}
                            >
                              {rb.seeAudit}
                              <ExternalLink className="w-4 h-4 ml-2" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Pending Rewards */}
            {pendingFarms.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-semibold">{rb.pendingRewards}</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Recent purchases that will start earning rewards in
                      upcoming weeks
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                  {pendingFarms.map((pending, idx) => {
                    const regionName = getRegionName(pending.farmId);
                    const farmName =
                      pending.farmMetadata.name ||
                      `Farm ${pending.farmId.substring(0, 8)}`;
                    const mainImg =
                      pending.farmMetadata.afterInstallPictures?.[0]?.url ||
                      "/images/sections/residential.jpg";

                    const estimatedWeeklyReward =
                      pending.farmMetadata.userWeeklyRewards
                        ?.glwInflationRewards || "0";
                    const estimatedWeeklyPD =
                      pending.farmMetadata.userWeeklyRewards
                        ?.protocolDepositRewards || "0";
                    const isMinerOnlyPending =
                      pending.types.length === 1 &&
                      pending.types[0] === "mining-center";
                    const incrementalPendingMiningWeeklyGlw =
                      isMinerOnlyPending
                        ? pendingMiningWeeklyGlwByFarmId.get(pending.farmId) ?? 0
                        : 0;
                    const weeklyRewardFormatted =
                      incrementalPendingMiningWeeklyGlw > 0
                        ? formatGlwEstimate(incrementalPendingMiningWeeklyGlw)
                        : formatGLW(estimatedWeeklyReward);
                    const weeklyPDFormatted = formatGLW(estimatedWeeklyPD);
                    const totalWeeklyFormatted =
                      incrementalPendingMiningWeeklyGlw > 0
                        ? formatGlwEstimate(incrementalPendingMiningWeeklyGlw)
                        : formatGLW(
                            (
                              Number(estimatedWeeklyReward) +
                              Number(estimatedWeeklyPD)
                            ).toString(),
                          );

                    return (
                      <Card
                        key={`${pending.farmId}-${pending.types.join("-")}`}
                        className="overflow-hidden"
                      >
                        <CardContent className="p-0">
                          <FallbackImage
                            src={mainImg}
                            widthForProxy={800}
                            quality={70}
                            alt={`${farmName} main`}
                            className="w-full h-40 object-cover"
                            loading={idx < 3 ? "eager" : "lazy"}
                            decoding="async"
                            fetchPriority={idx < 3 ? "high" : "auto"}
                          />

                          <div className="p-5 space-y-4">
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <h3 className="font-semibold text-base">
                                  {farmName}
                                </h3>
                                <Badge variant="secondary" className="text-xs">
                                  {rb.pending}
                                </Badge>
                              </div>
                              {regionName && (
                                <p className="text-sm text-muted-foreground">
                                  {regionName}
                                </p>
                              )}
                            </div>

                            <div className="space-y-3 text-sm">
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-muted-foreground">
                                  {rb.type}
                                </span>
                                <div className="flex gap-1">
                                  {pending.types.map((type) => (
                                    <Badge
                                      key={type}
                                      variant="outline"
                                      className="text-xs"
                                    >
                                      {type === "launchpad"
                                        ? "Delegation"
                                        : "Mining"}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                              <div className="space-y-2 pt-2 border-t">
                                <div className="flex justify-between items-center">
                                  <span className="text-xs text-muted-foreground">
                                    Est. Weekly Emissions
                                  </span>
                                  <span className="font-medium">
                                    {weeklyRewardFormatted} GLW
                                  </span>
                                </div>
                                {Number(estimatedWeeklyPD) > 0 && (
                                  <div className="flex justify-between items-center">
                                    <span className="text-xs text-muted-foreground">
                                      Est. Weekly PD
                                    </span>
                                    <span className="font-medium">
                                      {weeklyPDFormatted} GLW
                                    </span>
                                  </div>
                                )}
                                <div className="flex justify-between items-center pt-2 border-t">
                                  <span className="text-xs text-muted-foreground font-semibold">
                                    Est. Total Weekly
                                  </span>
                                  <span className="font-semibold">
                                    {totalWeeklyFormatted} GLW
                                  </span>
                                </div>
                              </div>
                              <div className="rounded-lg bg-muted/50 p-3 mt-3">
                                <p className="text-xs text-muted-foreground text-center">
                                  Will start earning in the next completed week
                                </p>
                              </div>
                            </div>

                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full mt-4"
                              onClick={() => {
                                window.open(
                                  `https://glow.org/audits/${pending.farmId}`,
                                  "_blank",
                                );
                              }}
                            >
                              {rb.seeAudit}
                              <ExternalLink className="w-4 h-4 ml-2" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
