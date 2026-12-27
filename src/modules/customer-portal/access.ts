import type { Membership } from "@/modules/membership/types";
import type { AppAccessState, PortalNotice } from "./types";

/** Wrong PINs, or wrong tries on one code, before staff must give a new code. */
export const PORTAL_MAX_TRIES = 5;
/** Real hours from the moment staff made the code. */
export const APP_CODE_HOURS = 72;

const SEPARATORS = /[\s\u2010-\u2015\u2212-]/g;

/** The VIP Number as stored, from what a person typed: lower case, spaces and dashes are fine. Null when it cannot be one. */
export function normalizeVipNumber(text: string): string | null {
  const value = text.replace(SEPARATORS, "").toUpperCase();
  return /^\d{11}[A-Z][0-9](C01|T\d{2})[SN]$/.test(value) ? value : null;
}

/** The 8 digits of a one-time code, or null. */
export function normalizeCode(text: string): string | null {
  const value = text.replace(SEPARATORS, "");
  return /^\d{8}$/.test(value) ? value : null;
}

/** The 6-digit PINs people choose most, apart from repeated digits and runs. */
const COMMON_PINS = new Set(["112233", "121212", "123123", "123321", "654654", "696969", "131313", "101010", "102030", "111222", "010203", "123654", "456456", "789456", "147258", "159753", "147852", "789789", "789987", "112211", "100000", "200000", "520520", "200020"]);

/** Why a new PIN is refused: not 6 digits, easy to guess (111111, 123456, 654321, 112233), or the member's birth date. */
export function pinProblem(pin: string, birthDate?: string | null): "format" | "simple" | "birthday" | null {
  if (!/^\d{6}$/.test(pin)) return "format";
  const steps = new Set([...pin].slice(1).map((digit, index) => (Number(digit) - Number(pin[index]) + 10) % 10));
  if (COMMON_PINS.has(pin) || (steps.size === 1 && [0, 1, 9].some((step) => steps.has(step)))) return "simple";
  const birth = /^\d{2}(\d{2})-(\d{2})-(\d{2})/.exec(birthDate ?? "");
  if (birth) {
    const [, yy, mm, dd] = birth;
    if ([mm + dd + yy, dd + mm + yy, yy + mm + dd].includes(pin)) return "birthday";
  }
  return null;
}

type CardState = Pick<Membership, "status" | "financialHold" | "validityEndDate">;

/** On the validity end date the card is already expired, as in the points engine. */
const isExpired = (card: CardState, today: string) => card.status === "expired" || Boolean(card.validityEndDate && today >= card.validityEndDate);

/** The states that may still sign in and look. A pending or cancelled card has no app access. */
export function hasPortalAccess(status: Membership["status"]): boolean {
  return status === "active" || status === "suspended" || status === "expired";
}

/** Why the card cannot be used today. Expiry comes first, because lifting a hold would not make an expired card work. */
export function portalNotice(card: CardState, today: string): PortalNotice {
  if (isExpired(card, today)) return "expired";
  if (card.financialHold) return "hold";
  return card.status === "suspended" ? "suspended" : null;
}

export type AppCodeFacts = CardState & Pick<Membership, "cardId" | "cardClaimDate"> & {
  /** A new card took the place of this one. */
  replaced?: boolean;
};

/** Why staff may not give an app code for this card now, or null when they may. */
export function appCodeProblem(card: AppCodeFacts, today: string): string | null {
  if (card.replaced) return "A new card replaced this one. Give the code for the new card.";
  if (isExpired(card, today)) return "This card has expired.";
  if (card.status !== "active") return card.status === "pending" ? "The membership is not active yet." : `The membership is ${card.status}.`;
  if (!card.cardId) return "This membership has no VIP Number yet.";
  if (!card.cardClaimDate) return "Record the card pickup first.";
  if (!card.validityEndDate) return "This membership has no Valid Until date.";
  if (card.financialHold) return "This card is on Financial Hold.";
  return null;
}

/** One access row without its secrets. */
export type AppAccessFacts = {
  hasCode: boolean; codeExpiresAt: string | null; codeUsedAt: string | null; codeAttempts: number;
  hasPin: boolean; failedAttempts: number; openedAt: string | null;
};

/** What staff see of a card's app access. A code used up by wrong tries is locked too: only a new code helps. */
export function appAccessState(facts: AppAccessFacts | null, nowMs: number): AppAccessState {
  if (!facts) return { state: "none", codeExpiresAt: null, openedAt: null };
  const { openedAt } = facts;
  if (facts.hasPin) return { state: facts.failedAttempts >= PORTAL_MAX_TRIES ? "locked" : "open", codeExpiresAt: null, openedAt };
  if (!facts.hasCode || facts.codeUsedAt || !facts.codeExpiresAt) return { state: "none", codeExpiresAt: null, openedAt };
  if (Date.parse(facts.codeExpiresAt) <= nowMs) return { state: "code_expired", codeExpiresAt: facts.codeExpiresAt, openedAt };
  return { state: facts.codeAttempts >= PORTAL_MAX_TRIES ? "locked" : "code_given", codeExpiresAt: facts.codeExpiresAt, openedAt };
}
