import "server-only";
import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/server/api/errors";

/** Stored beside each hash, so a later secret can be told apart from this one. */
export const PORTAL_KEY_VERSION = 1;

// 16 MiB for each hash: production has one CPU and 1 GiB, so a larger cost would let a few sign-ins use all of it.
const SCRYPT = { N: 2 ** 14, r: 8, p: 1 } as const;
/** Hashing an unknown number against this takes as long as a real check. */
const DUMMY_SALT = "00".repeat(16);

/** Its own secret: rotating the search quota secret must never make every member PIN useless. */
function secret(): string {
  const value = process.env.MEMBER_PORTAL_SECRET?.trim() || (process.env.NODE_ENV === "production" ? "" : "local-development-member-portal-secret");
  if (!value) throw new ApiError(503, "portal_unavailable", "The member app is not available right now. Try again later.");
  return value;
}

const keyed = (value: string) => createHmac("sha256", secret()).update(value).digest();

export const newAppCode = (): string => String(randomInt(0, 100_000_000)).padStart(8, "0");
export const newSalt = (): string => randomBytes(16).toString("hex");
export const newSessionToken = (): string => randomBytes(32).toString("base64url");

/** The only form of a session token that is stored. */
export const sessionTokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");

/** Bound to its access row, so a hash copied to another card matches nothing. */
export const appCodeHash = (accessId: string, code: string): string => keyed(`code:${accessId}:${code}`).toString("hex");

/** Six digits alone are quick to guess from a leaked database, so the PIN is keyed with the server secret before scrypt. */
export async function pinHash(pin: string, salt: string): Promise<string> {
  const key = keyed(`pin:${pin}`);
  return (await new Promise<Buffer>((resolve, reject) => {
    scrypt(key, Buffer.from(salt, "hex"), 32, SCRYPT, (error, hash) => (error ? reject(error) : resolve(hash)));
  })).toString("hex");
}

/**
 * The check inside a card QR code. It is made again from the present record each time and never stored, so a code stops working by
 * itself when staff give a new app code, when the card goes to another holder and when the card number changes.
 */
export const cardCheck = (access: { id: string; version: number; customerId: string; cardId: string }): string =>
  keyed(`card:${access.id}:${access.version}:${access.customerId}:${access.cardId}`).toString("hex").slice(0, 32);

/**
 * Ties the second cardholder's app access to one person on one issue of one card. It is made again from the present record at every
 * request, so a changed name or birth date, another holder and a replaced card each end the access by themselves.
 */
export const familyKey = (card: { membershipId: string; customerId: string; issueNumber: number }, person: { displayName: string; birthDate: string | null }): string =>
  keyed(`family:${JSON.stringify([card.membershipId, card.customerId, card.issueNumber, person.displayName.trim().toLowerCase().replace(/\s+/g, " "), person.birthDate])}`).toString("hex");

/** Does the same work as checking a real PIN, then refuses. */
export async function dummyPinCheck(pin: string): Promise<false> {
  await pinHash(pin, DUMMY_SALT);
  return false;
}

export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}
