import type { Commission, CommissionPayoutList } from "./types";
import { approvedIds, listPayouts, paybackNeedsCheck, selectedPayouts, type SellerPayout } from "./payout-net";

type Row = Pick<Commission, "id" | "recipientMemberId" | "recipientName" | "amountCentavos" | "status" | "payout" | "previousPayouts">;
export type PayoutFileRow = SellerPayout & { aaNumber: string | null; leftCentavos: number; check: boolean };

/** What is left to send for an approved list: only commissions with no payout recorded yet. */
export function leftToPay(list: CommissionPayoutList, commissions: readonly Row[]): SellerPayout[] {
  if (!list.approvedAt) return [];
  const ids = new Set(approvedIds(list));
  return selectedPayouts(commissions.filter((item) => ids.has(item.id) && item.status === "approved" && !item.payout), commissions, [list]);
}

/** One line per seller of a payout list, with the same amounts the list's details show. */
export function payoutFileRows(list: CommissionPayoutList, commissions: readonly Row[]): PayoutFileRow[] {
  const left = new Map(leftToPay(list, commissions).map((row) => [row.memberId, row.netCentavos]));
  return listPayouts(list, commissions).map((row) => ({
    ...row, aaNumber: list.entries.find((entry) => entry.recipientMemberId === row.memberId)?.recipientAaNumber ?? null, leftCentavos: left.get(row.memberId) ?? 0,
    check: paybackNeedsCheck(commissions.filter((item) => item.recipientMemberId === row.memberId), commissions, [list]),
  }));
}
