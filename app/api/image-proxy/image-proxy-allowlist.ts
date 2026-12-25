/**
 * Only our own buckets and two providers that re-encode their images. Anyone
 * can open a public r2.dev or mypinata.cloud address, so never allow a wildcard.
 * Keep this list in step with `images.remotePatterns` in next.config.js.
 */
const ALLOWED_HOSTS = new Set([
  "images.unsplash.com",
  "lh3.googleusercontent.com",
  "silver-managerial-rook-988.mypinata.cloud",
  "pub-e71c2d06062242109db2bdd6b0bb5ee0.r2.dev",
  "pub-65d7379333b140c5a7e4d6e74d173542.r2.dev",
  "pub-311748c72106476cbeabe0a22a59217d.r2.dev",
  "pub-7e0365747f054c9e85051df5f20fa815.r2.dev",
]);

export function isAllowedRemoteImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === "https:" &&
      parsed.port === "" &&
      ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}
