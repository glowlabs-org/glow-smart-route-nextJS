import type { RefundableFractionsResponse } from "@/hooks/hub-fractions";

/**
 * The backend keeps listing a refund for up to a minute after it settles
 * on-chain. This remembers settled refunds on the device, so the listing never
 * offers one again, including after a page reload.
 */
const STORAGE_KEY = "glow_claimed_refunds";
const RETENTION_MS = 24 * 60 * 60 * 1000;

type ClaimedRefunds = Record<string, number>;

// Covers browsers that block or clear localStorage while the page is open.
let inMemory: ClaimedRefunds = {};

function refundKey(walletAddress: string, fractionId: string): string {
  return `${walletAddress.toLowerCase()}:${fractionId.toLowerCase()}`;
}

function readClaimedRefunds(): ClaimedRefunds {
  let stored: ClaimedRefunds = {};
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "{}"
    );
    if (parsed && typeof parsed === "object") stored = parsed as ClaimedRefunds;
  } catch {
    // Fall back to the in-memory copy.
  }

  const cutoff = Date.now() - RETENTION_MS;
  return Object.fromEntries(
    Object.entries({ ...stored, ...inMemory }).filter(
      ([, claimedAt]) => typeof claimedAt === "number" && claimedAt > cutoff
    )
  );
}

export function rememberClaimedRefund(
  walletAddress: string,
  fractionId: string
): void {
  inMemory = {
    ...readClaimedRefunds(),
    [refundKey(walletAddress, fractionId)]: Date.now(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(inMemory));
  } catch {
    // The in-memory copy still covers this page session.
  }
}

/** Drops refunds this device already claimed and recomputes the totals. */
export function withoutClaimedRefunds(
  response: RefundableFractionsResponse
): RefundableFractionsResponse {
  const claimed = readClaimedRefunds();
  const remaining = response.refundableFractions.filter(
    ({ fraction }) => !(refundKey(response.walletAddress, fraction.id) in claimed)
  );
  if (remaining.length === response.refundableFractions.length) return response;

  const countStatus = (status: string) =>
    remaining.filter(({ fraction }) => fraction.status === status).length;

  return {
    ...response,
    refundableFractions: remaining,
    summary: {
      totalRefundableFractions: remaining.length,
      totalRefundableAmount: remaining
        .reduce(
          (total, { refundDetails }) =>
            total + BigInt(refundDetails.estimatedRefundAmount),
          BigInt(0)
        )
        .toString(),
      totalStepsPurchased: remaining.reduce(
        (total, { userPurchaseData }) =>
          total + userPurchaseData.totalStepsPurchased,
        0
      ),
      byStatus: {
        expired: countStatus("expired"),
        cancelled: countStatus("cancelled"),
      },
    },
  };
}
