import "server-only";
import type { Payment } from "@/modules/finance/types";
import { igpReceiptPayment, igpRefundedPayments, hasIgpAccountingDates } from "@/modules/igp/rules";
import type { IgpReceipt, IgpSale } from "@/modules/igp/types";
import { customerCollections, adjustmentTotalCentavos, paymentCountedDate } from "@/modules/finance/rules";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { listAll } from "@/server/db";
import type { PropertyPaymentsReport } from "@/data/contracts/report-repository";

type IgpReceiptRow = { id: string; customer: { id: string } | null; details: { receipts?: IgpReceipt[]; refund?: IgpSale["refund"] } | null };

/**
 * Approved IGP receipts in the shared payment shape, for figures that total collections (month close).
 * Only an approved receipt with stored approval and counted dates counts; a waiting, rejected or inconsistent
 * receipt is left out, never guessed from its receipt date. The refund of a cancelled sale counts on its own date.
 */
export async function loadVerifiedIgpPayments(): Promise<Payment[]> {
  return paymentsOf(await listAll<IgpReceiptRow>("igpSales", "id customer { id } details"));
}

/** Property receipts of a period, in their own table: Payments Received itself stays VIP only. */
export async function propertyPaymentsReport(actor: Actor, range: { from: string; to: string }): Promise<PropertyPaymentsReport> {
  requireModuleAction(actor, "reports", "view");
  requireOperation(actor, "finance.reports.view");
  const sales = await listAll<IgpReceiptRow & { seriesNumber: string; customer: { id: string; displayName: string } | null; details: { project?: string; unit?: string } | null }>("igpSales", "id seriesNumber customer { id displayName } details");
  const byId = new Map(sales.map((sale) => [sale.id, sale]));
  const payments = paymentsOf(sales);
  const inRange = (date: string | null | undefined) => Boolean(date && date >= range.from && date <= range.to);
  return {
    ...customerCollections(payments, range.from, range.to),
    undated: sales.reduce((sum, sale) => sum + (sale.details?.receipts ?? []).filter((receipt) => receipt.status === "verified" && !hasIgpAccountingDates(receipt)).length, 0),
    rows: payments.flatMap((payment) => {
      const refundedCentavos = adjustmentTotalCentavos(payment.adjustments.filter((item) => inRange(item.date)));
      const counted = inRange(paymentCountedDate(payment));
      if (!(counted && payment.amountCentavos) && !refundedCentavos) return [];
      const sale = byId.get(payment.contractId);
      return [{
        id: payment.id, countedDate: paymentCountedDate(payment), paidDate: payment.paidDate, customerName: sale?.customer?.displayName ?? "", property: [sale?.details?.project, sale?.details?.unit].filter(Boolean).join(", "),
        seriesNumber: sale?.seriesNumber ?? "", purpose: payment.purpose, method: payment.method, referenceNo: payment.referenceNo, amountCentavos: counted ? payment.amountCentavos : 0, refundedCentavos,
      }];
    }).sort((a, b) => (b.countedDate ?? "").localeCompare(a.countedDate ?? "") || a.id.localeCompare(b.id)),
  };
}

function paymentsOf(rows: readonly IgpReceiptRow[]): Payment[] {
  return rows.flatMap((row) => {
    const receipts = row.details?.receipts ?? [];
    const sale = { id: row.id, customerId: row.customer?.id ?? "" };
    return igpRefundedPayments(receipts.flatMap((receipt) => receipt.status === "verified" && hasIgpAccountingDates(receipt)
      ? [igpReceiptPayment(sale, receipt, receipt.countedDate)]
      : []), row.details?.refund);
  });
}
