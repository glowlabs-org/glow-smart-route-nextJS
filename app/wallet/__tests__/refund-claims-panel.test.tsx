import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withoutClaimedRefunds } from "@/lib/claimed-refunds";
import type { RefundableFractionsResponse } from "@/hooks/hub-fractions";

const mocks = vi.hoisted(() => ({
  claimRefund: vi.fn(),
  hubGet: vi.fn(),
  toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock("@glowlabs-org/utils/browser", () => ({
  useOffchainFractions: () => ({
    claimRefund: mocks.claimRefund,
    isProcessing: false,
  }),
}));
vi.mock("@/lib/api/hub-client", () => ({ hubGet: mocks.hubGet }));
vi.mock("@/hooks", async () => await import("@/hooks/hub-fractions"));
vi.mock("@/web3/web3/clients/publicClient", () => ({ publicClient: {} }));
vi.mock("wagmi", () => ({ useWalletClient: () => ({ data: {} }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/i18n", async () => {
  const { dialogsTranslations } = await import(
    "@/lib/i18n/namespaces/dialogs"
  );
  return { useLang: () => ({ t: { dialogs: dialogsTranslations.en } }) };
});

import { RefundClaimsPanel } from "../refund-claims-panel";

function listing(
  walletAddress: string,
  ids: string[]
): RefundableFractionsResponse {
  return {
    walletAddress,
    refundableFractions: ids.map((id) => ({
      fraction: { id, status: "expired" },
      userPurchaseData: { totalStepsPurchased: 1 },
      refundDetails: {
        user: walletAddress,
        creator: "0xcreator",
        fractionId: id,
        estimatedRefundAmount: "2000000000000000000",
      },
    })) as unknown as RefundableFractionsResponse["refundableFractions"],
    summary: {
      totalRefundableFractions: ids.length,
      totalRefundableAmount: (BigInt(ids.length) * BigInt(2e18)).toString(),
      totalStepsPurchased: ids.length,
      byStatus: { expired: ids.length, cancelled: 0 },
    },
  };
}

function openPanel(walletAddress: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RefundClaimsPanel walletAddress={walletAddress} />
    </QueryClientProvider>
  );
}

const claimButtons = () => screen.queryAllByRole("button", { name: "Claim" });

describe("RefundClaimsPanel", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("does not offer a settled refund again, even after a reload", async () => {
    // The backend still lists both refunds on every request.
    mocks.hubGet.mockImplementation(async () => listing("0xaaa", ["0x1", "0x2"]));
    mocks.claimRefund.mockResolvedValue("0xhash");
    const page = openPanel("0xAAA");

    await waitFor(() => expect(claimButtons()).toHaveLength(2));
    fireEvent.click(claimButtons()[0]);
    await waitFor(() => expect(claimButtons()).toHaveLength(1));
    expect(mocks.toast.success).toHaveBeenCalledTimes(1);
    expect((claimButtons()[0] as HTMLButtonElement).disabled).toBe(false);

    page.unmount();
    openPanel("0xAAA");
    await waitFor(() => expect(claimButtons()).toHaveLength(1));
    expect(mocks.hubGet).toHaveBeenCalledTimes(2);
  });

  it("explains a refund that has nothing left on-chain", async () => {
    mocks.hubGet.mockImplementation(async () => listing("0xbbb", ["0x1"]));
    mocks.claimRefund.mockRejectedValue(
      new Error("No steps purchased for this fraction")
    );
    openPanel("0xbbb");

    await waitFor(() => expect(claimButtons()).toHaveLength(1));
    fireEvent.click(claimButtons()[0]);
    await waitFor(() => expect(claimButtons()).toHaveLength(0));
    expect(mocks.toast.info).toHaveBeenCalledWith(
      "Nothing left to refund",
      expect.anything()
    );
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  it("keeps the refund claimable when the claim fails", async () => {
    mocks.hubGet.mockImplementation(async () => listing("0xccc", ["0x1"]));
    mocks.claimRefund.mockRejectedValue(new Error("User rejected the request"));
    openPanel("0xccc");

    await waitFor(() => expect(claimButtons()).toHaveLength(1));
    fireEvent.click(claimButtons()[0]);
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect((claimButtons()[0] as HTMLButtonElement).disabled).toBe(false)
    );
  });
});

describe("withoutClaimedRefunds", () => {
  it("recomputes totals and leaves other wallets alone", async () => {
    const { rememberClaimedRefund } = await import("@/lib/claimed-refunds");
    rememberClaimedRefund("0xDDD", "0x1");

    expect(withoutClaimedRefunds(listing("0xddd", ["0x1", "0x2"])).summary).toEqual(
      listing("0xddd", ["0x2"]).summary
    );
    const other = listing("0xeee", ["0x1"]);
    expect(withoutClaimedRefunds(other)).toBe(other);
  });
});
