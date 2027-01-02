/** A slip older than this is no longer counted as waiting. */
export const SLIP_WAITING_DAYS = 90;

/** A payment slip waits until a receipt is entered for that customer after it was sent. */
export const slipWaits = (sentAt: string, lastReceiptAt: string | null | undefined): boolean => Date.parse(sentAt) > (Date.parse(lastReceiptAt ?? "") || 0);

/** Customers with a slip still waiting, over every receipt entry (VIP and property). */
export function waitingCustomers(slips: readonly { customerId: string; at: string }[], receipts: readonly { customerId: string; at: string }[]): Set<string> {
  const last = new Map<string, string>();
  for (const { customerId, at } of receipts) if (Date.parse(at) > (Date.parse(last.get(customerId) ?? "") || 0)) last.set(customerId, at);
  return new Set(slips.filter((slip) => slipWaits(slip.at, last.get(slip.customerId))).map((slip) => slip.customerId));
}
