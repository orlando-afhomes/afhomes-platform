import { composeCustomerName } from "@/modules/customers/rules";
import type { SupplementaryHolder } from "@/modules/customers/types";
import type { FamilyOverview, PortalOverview } from "./types";

export type FamilyHolder = { displayName: string; firstName: string; birthDate: string | null };

/** The second cardholder on the customer record, or null when the contract allows none or nobody is recorded. */
export function secondHolder(extra: SupplementaryHolder | null | undefined, holdersAllowed: number | undefined): FamilyHolder | null {
  if (!extra || !holdersAllowed || holdersAllowed < 1) return null;
  const firstName = extra.firstName?.trim();
  if (!firstName || !extra.lastName?.trim()) return null;
  return { displayName: composeCustomerName(extra), firstName, birthDate: extra.dateOfBirth?.trim() || null };
}

/**
 * Copies only the allowed fields, one by one, so a field added to the main cardholder's screens later never reaches this person.
 * That a bill is being checked and that a payment is late are the main cardholder's own matters, so both are shown in neutral words.
 */
export function familyView({ member, notice, points, gifts, currentYear }: PortalOverview, printedCode: string | null): FamilyOverview {
  return {
    member: {
      firstName: member.firstName, displayName: member.displayName, vipNumber: member.vipNumber, tier: member.tier, tierName: member.tierName,
      validUntil: member.validUntil, discountPercent: member.discountPercent,
    },
    notice: notice === "hold" ? "suspended" : notice,
    points: { state: points.state, weekday: points.weekday, weekend: points.weekend, total: points.total },
    gifts: gifts.map(({ year, from, to, arrivesOn, estimated, status, weekdayPoints, weekendPoints }) => ({ year, from, to, arrivesOn, estimated, status: status === "checking" ? (year === currentYear ? "current" : "not_received") : status, weekdayPoints, weekendPoints })),
    currentYear,
    qr: notice ? null : printedCode,
  };
}
