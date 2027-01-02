import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { SLIP_WAITING_DAYS, waitingCustomers } from "@/modules/finance/waiting-slips";
import { hasOperationPermission } from "@/modules/identity/permissions";
import type { IgpReceipt } from "@/modules/igp/types";
import type { Actor } from "@/server/auth/actor";
import { listAll } from "@/server/db";

export type PropertyReceipts = { customer: { id: string } | null; details: { receipts?: Pick<IgpReceipt, "submittedAt">[] } | null };
export const propertyEntries = (row: PropertyReceipts) => (row.details?.receipts ?? []).flatMap(({ submittedAt }) => (row.customer && submittedAt ? [{ customerId: row.customer.id, at: submittedAt }] : []));

/**
 * Customers whose payment slip waits to be entered, for the Clerk's list. It reads the record of each upload: no screen deletes a slip, and
 * deleting a customer removes that customer from every list this is used with.
 */
export async function customersWithWaitingSlips(): Promise<Set<string>> {
  const since = new Date(Date.now() - SLIP_WAITING_DAYS * 86_400_000).toISOString();
  const where = { variableDefinitions: "$s: Timestamp!", variables: { s: since } };
  const slips = await listAll<{ entityId: string; occurredAt: string }>("auditEvents", "id entityId occurredAt", { ...where, where: `{ action: { eq: "${BUSINESS_AUDIT_ACTIONS.PAYMENT_EVIDENCE_UPLOADED}" }, entityType: { eq: "customer" }, occurredAt: { ge: $s } }` });
  if (!slips.length) return new Set();
  const [payments, property] = await Promise.all([
    listAll<{ submittedAt: string; contract: { customer: { id: string } | null } | null }>("payments", "id submittedAt contract { customer { id } }", { ...where, where: "{ submittedAt: { ge: $s } }" }),
    listAll<PropertyReceipts>("igpSales", "id customer { id } details"),
  ]);
  return waitingCustomers(
    slips.map((row) => ({ customerId: row.entityId, at: row.occurredAt })),
    [...payments.flatMap((row) => (row.contract?.customer ? [{ customerId: row.contract.customer.id, at: row.submittedAt }] : [])), ...property.flatMap(propertyEntries)],
  );
}
/** Slips are the work of whoever sees every customer and enters receipts. */
export const seesWaitingSlips = ({ identity }: Actor) => hasOperationPermission(identity, "customers.viewAll") && hasOperationPermission(identity, "payments.submit");
