import "server-only";
import type { Payment } from "@/modules/finance/types";
import { igpReceiptPayment, hasIgpAccountingDates } from "@/modules/igp/rules";
import type { IgpReceipt } from "@/modules/igp/types";
import { listAll } from "@/server/db";

type IgpReceiptRow = { id: string; customer: { id: string } | null; details: { receipts?: IgpReceipt[] } | null };

/**
 * Approved IGP receipts in the shared payment shape, for figures that total collections (month close).
 * Only an approved receipt with stored approval and counted dates counts; a waiting, rejected or inconsistent
 * receipt is left out, never guessed from its receipt date.
 */
export async function loadVerifiedIgpPayments(): Promise<Payment[]> {
  const rows = await listAll<IgpReceiptRow>("igpSales", "id customer { id } details");
  return rows.flatMap((row) => {
    const receipts = row.details?.receipts ?? [];
    const sale = { id: row.id, customerId: row.customer?.id ?? "" };
    return receipts.flatMap((receipt) => receipt.status === "verified" && hasIgpAccountingDates(receipt)
      ? [igpReceiptPayment(sale, receipt, receipt.countedDate)]
      : []);
  });
}
