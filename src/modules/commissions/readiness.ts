import type { Designation } from "@/modules/organization/types";
import { ratePeriodFor } from "./rate-schedule";
import type { CommissionRatePeriod, CommissionRateSetting } from "./types";

export type MissingCommissionRate = { role: "DSC" | "DRI"; memberId: string; memberName: string | null };

/**
 * The VIP rates still unavailable before a deal can be approved and its number issued
 * (doc 08 §9.1; doc 05 item 30). A seller-specific override or a schedule period covering
 * `asOfDate` satisfies the requirement; a missing position keeps the rate missing.
 */
export function missingCommissionRatesFor(input: {
  contract: { vipNumber?: string | null; status: string };
  sale: { sellerMemberId: string | null; referrerMemberId: string | null } | null | undefined;
  sellerId: string | null;
  overrides: readonly CommissionRateSetting[];
  periods: readonly CommissionRatePeriod[];
  designations: ReadonlyMap<string, Designation>;
  asOfDate: string;
  memberNames?: ReadonlyMap<string, string>;
}): MissingCommissionRate[] {
  const missing: MissingCommissionRate[] = [];
  if (input.contract.vipNumber || input.contract.status === "cancelled") return missing;
  const memberNames = input.memberNames ?? new Map<string, string>();
  const recipients = [
    ["DSC", input.sale?.sellerMemberId ?? input.sellerId] as const,
    ["DRI", input.sale?.referrerMemberId ?? null] as const,
  ];
  for (const [role, memberId] of recipients) {
    if (!memberId) continue;
    const hasOverride = input.overrides.some((item) => item.memberId === memberId && item.product === "VIP" && item.role === role);
    if (hasOverride) continue;
    const designation = input.designations.get(memberId);
    const covered = designation ? Boolean(ratePeriodFor(input.periods, { product: "VIP", designation, role }, input.asOfDate)) : false;
    if (!covered) missing.push({ role, memberId, memberName: memberNames.get(memberId) ?? null });
  }
  return missing;
}

export function missingRateMessage(missing: MissingCommissionRate): string {
  const who = missing.memberName ?? (missing.role === "DSC" ? "the closing seller" : "the referrer");
  return `Add a VIP ${missing.role} rate period or record an approved seller-specific rate for ${who} before approving the deal.`;
}
