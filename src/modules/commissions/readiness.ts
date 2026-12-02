import type { CommissionRateSetting } from "./types";

export type MissingCommissionRate = { role: "DSC" | "DRI"; memberId: string; memberName: string | null };

/**
 * The approved VIP rates still missing before a deal can be approved and its number issued
 * (doc 08 section 9.1; doc 05 item 30). Only a seller-record rate counts: a position standard
 * must first be applied to the seller by an authorized administrator.
 */
export function missingCommissionRatesFor(
  contract: { vipNumber?: string | null; status: string },
  sale: { sellerMemberId: string | null; referrerMemberId: string | null } | null | undefined,
  sellerId: string | null,
  rateSettings: readonly CommissionRateSetting[],
  memberNames: ReadonlyMap<string, string> = new Map(),
): MissingCommissionRate[] {
  const missing: MissingCommissionRate[] = [];
  if (contract.vipNumber || contract.status === "cancelled") return missing;
  const recipients = [
    ["DSC", sale?.sellerMemberId ?? sellerId] as const,
    ["DRI", sale?.referrerMemberId ?? null] as const,
  ];
  for (const [role, memberId] of recipients) {
    if (memberId && !rateSettings.some((item) => item.memberId === memberId && item.product === "VIP" && item.role === role)) {
      missing.push({ role, memberId, memberName: memberNames.get(memberId) ?? null });
    }
  }
  return missing;
}

export function missingRateMessage(missing: MissingCommissionRate): string {
  const who = missing.memberName ?? (missing.role === "DSC" ? "the closing seller" : "the referrer");
  return `Record the approved ${missing.role} rate for ${who} before approving the deal.`;
}
