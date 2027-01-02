import type { Commission, CommissionClawback, CommissionPayoutList } from "./types";

type Payable = Pick<Commission, "id" | "recipientMemberId" | "recipientName" | "amountCentavos" | "status" | "payout">;
export type SellerPayout = { memberId: string; name: string; grossCentavos: number; paybackCentavos: number; netCentavos: number };

export const OFFSET_PREFIX = "PAYOUT-OFFSET:";
export const OFFSET_REVERSED_PREFIX = "PAYOUT-OFFSET-REVERSED:";

export const approvedIds = (list: CommissionPayoutList) => list.approvedCommissionIds ?? list.entries.map(({ commissionId }) => commissionId);

/** Still paid by its approved list: approved, paid, or held after its payout was already recorded (doc 08 section 11.6). */
export const stillPayable = (item: Pick<Commission, "status" | "payout">) =>
  item.status === "approved" || item.status === "paid" || (item.status === "on_hold" && Boolean(item.payout));

/** What one list has taken out of this payback now: its offset less any part that opened again (doc 08 section 14.5). */
export function offsetTaken(clawback: CommissionClawback, listId: string): number {
  const references = [OFFSET_PREFIX, OFFSET_REVERSED_PREFIX].map((prefix) => `${prefix}${listId}:${clawback.id}`);
  return clawback.recoveries.reduce((sum, item) => sum + (references.includes(item.reference) ? item.amountCentavos : 0), 0);
}

/**
 * True while a payback was planned out of a payout that has not reached the seller: nothing was taken from them yet, so that part
 * cannot be given back.
 */
export function paybackStillPlanned(clawback: CommissionClawback, lists: readonly CommissionPayoutList[], commissions: readonly Commission[], clawbacks: readonly CommissionClawback[]): boolean {
  const own = (item: { recipientMemberId: string }) => item.recipientMemberId === clawback.recipientMemberId;
  return lists.some((list) => {
    if (offsetTaken(clawback, list.id) <= 0) return false;
    const listed = new Set(approvedIds(list));
    const sent = totalOf(commissions.filter((item) => own(item) && listed.has(item.id) && item.payout));
    return sent < clawbacks.filter(own).reduce((sum, item) => sum + offsetTaken(item, list.id), 0);
  });
}

const totalOf = (items: readonly { amountCentavos: number }[]) => items.reduce((sum, item) => sum + item.amountCentavos, 0);

function toRow(memberId: string, name: string, grossCentavos: number, taken: number): SellerPayout {
  const paybackCentavos = Math.min(grossCentavos, Math.max(0, taken));
  return { memberId, name, grossCentavos, paybackCentavos, netCentavos: grossCentavos - paybackCentavos };
}

/** Gross, payback and net per seller on one payout list; held and cancelled commissions are left out. */
export function listPayouts(list: CommissionPayoutList, commissions: readonly Payable[]): SellerPayout[] {
  const byId = new Map(commissions.map((item) => [item.id, item]));
  const approved = new Set(approvedIds(list));
  const payable = list.entries.filter((entry) => {
    const item = byId.get(entry.commissionId);
    return list.approvedAt ? approved.has(entry.commissionId) && (!item || stillPayable(item)) : !item || item.status === "released";
  });
  return [...new Set(payable.map((entry) => entry.recipientMemberId))].map((memberId) => {
    const entries = payable.filter((entry) => entry.recipientMemberId === memberId);
    const name = byId.get(entries[0].commissionId)?.recipientName ?? entries[0].recipientName ?? memberId;
    return toRow(memberId, name, totalOf(entries), totalOf((list.offsets ?? []).filter((item) => item.recipientMemberId === memberId)));
  });
}

/**
 * Gross, payback and net per seller for commissions about to be paid. A seller's payback on a list comes out of whichever
 * commission is paid first, so what earlier payouts from the same list already carried is not taken out again.
 */
export function selectedPayouts(selected: readonly Payable[], commissions: readonly Payable[], lists: readonly CommissionPayoutList[]): SellerPayout[] {
  const picked = new Set(selected.map(({ id }) => id));
  return [...new Set(selected.map((item) => item.recipientMemberId))].map((memberId) => {
    const own = selected.filter((item) => item.recipientMemberId === memberId);
    const taken = lists.filter((list) => list.approvedAt).reduce((sum, list) => {
      const ids = new Set(approvedIds(list));
      const carried = totalOf(commissions.filter((item) => item.recipientMemberId === memberId && item.payout && !picked.has(item.id) && ids.has(item.id)));
      const left = totalOf((list.offsets ?? []).filter((item) => item.recipientMemberId === memberId)) - carried;
      return sum + Math.min(totalOf(own.filter((item) => ids.has(item.id))), Math.max(0, left));
    }, 0);
    return toRow(memberId, own[0].recipientName, totalOf(own), taken);
  });
}

/**
 * True when a payout of one of these sellers was voided on a list that also takes a payback out. How much of the payback each
 * payout carried is not stored, so the net amount cannot be proven and Finance must check it by hand.
 */
export function paybackNeedsCheck(selected: readonly Payable[], commissions: readonly (Payable & Pick<Commission, "previousPayouts">)[], lists: readonly CommissionPayoutList[]): boolean {
  const sellers = new Set(selected.map((item) => item.recipientMemberId));
  return lists.some((list) => {
    if (!list.approvedAt) return false;
    const ids = new Set(approvedIds(list));
    const owing = new Set((list.offsets ?? []).map((item) => item.recipientMemberId).filter((id) => sellers.has(id)));
    return commissions.some((item) => ids.has(item.id) && owing.has(item.recipientMemberId) && Boolean(item.previousPayouts?.length));
  });
}
