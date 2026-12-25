import { describe, expect, it } from "vitest";

import {
  ambassadorMessage,
  isFreshAmbassadorMessage,
} from "@/lib/ambassador-message";

const WALLET = "0x00000000000000000000000000000000000000Aa";
const NOW = 1_766_700_000_000;
const HOUR = 60 * 60 * 1000;

describe("isFreshAmbassadorMessage", () => {
  it("accepts our own text from the last 24 hours, in any letter case", () => {
    const message = ambassadorMessage(WALLET, NOW - 23 * HOUR);
    expect(isFreshAmbassadorMessage(message, WALLET, NOW)).toBe(true);
    expect(isFreshAmbassadorMessage(message, WALLET.toLowerCase(), NOW)).toBe(
      true
    );
  });

  it("rejects old, future, foreign, and other wallets' texts", () => {
    for (const message of [
      ambassadorMessage(WALLET, NOW - 25 * HOUR),
      ambassadorMessage(WALLET, NOW + HOUR),
      ambassadorMessage(`0x${"1".repeat(40)}`, NOW),
      `Sign in to another site\nTimestamp: ${NOW}`,
      "gm",
    ]) {
      expect(isFreshAmbassadorMessage(message, WALLET, NOW)).toBe(false);
    }
  });
});
