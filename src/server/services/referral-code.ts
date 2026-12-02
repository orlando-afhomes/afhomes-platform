import "server-only";
import { randomBytes } from "node:crypto";

/** Crockford base32: no I, L, O or U, so a code read aloud cannot be mistaken. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A seller who can sponsor a public OST application (doc 02 section 4.2; owner decision 2026-12-02). */
export function eligibleForReferralCode(designation: string): boolean {
  return designation === "SVD" || designation === "SSM" || designation === "SM";
}

/**
 * One opaque referral code. The Member.referralCode unique index is the final guarantee;
 * this pre-check only avoids the common failure path.
 */
export function newReferralCode(existing: readonly (string | null | undefined)[] = []): string {
  const taken = new Set(existing.filter((code): code is string => Boolean(code)).map((code) => code.toUpperCase()));
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const bytes = randomBytes(8);
    let code = "REF-";
    for (const byte of bytes) code += ALPHABET[byte % ALPHABET.length];
    if (!taken.has(code)) return code;
  }
  throw new Error("Could not allocate a referral code.");
}
