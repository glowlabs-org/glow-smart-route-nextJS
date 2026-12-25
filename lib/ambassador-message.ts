const MESSAGE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** The text an ambassador signs to open the payout page. */
export function ambassadorMessage(wallet: string, timestampMs: number): string {
  return `Authenticate as Ambassador for Glow Dashboard\n\nWallet: ${wallet}\nTimestamp: ${timestampMs}`;
}

/**
 * True only for our own text, for this wallet, signed in the last 24 hours.
 * Without this check, any text the ambassador ever signed on any site works.
 */
export function isFreshAmbassadorMessage(
  message: string,
  wallet: string,
  nowMs = Date.now()
): boolean {
  const timestampMs = Number(/\nTimestamp: (\d{13})$/.exec(message)?.[1]);
  if (!Number.isFinite(timestampMs)) return false;
  const ageMs = nowMs - timestampMs;
  return (
    ageMs >= -CLOCK_SKEW_MS &&
    ageMs <= MESSAGE_LIFETIME_MS &&
    message.toLowerCase() ===
      ambassadorMessage(wallet, timestampMs).toLowerCase()
  );
}
