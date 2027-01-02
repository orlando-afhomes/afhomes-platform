import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Customer } from "@/modules/customers/types";
import { getGrantedModuleIds, hasModuleAction, hasOperationPermission } from "@/modules/identity/permissions";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { dbRead } from "@/server/db";
import { slipWaits } from "@/modules/finance/waiting-slips";
import { propertyEntries, type PropertyReceipts } from "./waiting-slips";
import { loadCustomer } from "@/server/repositories/records";
import { deletePaymentSlip, listPaymentSlips, readPaymentSlip, savePaymentSlip, type PaymentSlipFile } from "@/server/storage";
import { conflict, notFound, transact } from "./common";
import { getCustomerView } from "./views";

/** Slips sent after the customer's latest entered receipt. Enough for a busy day, too few to fill the storage. */
export const MAX_WAITING_SLIPS = 10;
export type PaymentSlipView = Pick<PaymentSlipFile, "slipId" | "fileName" | "size" | "contentType" | "uploadedAt"> & { url: string };

const isOwner = ({ identity }: Actor, customer: Customer) =>
  Boolean(customer.ownerMemberId) && customer.ownerMemberId === identity.memberId && hasOperationPermission(identity, "customers.viewOwn");
/** The same office people who may open every receipt's proof. */
const isOffice = ({ identity }: Actor) => {
  const modules = getGrantedModuleIds(identity);
  return hasOperationPermission(identity, "sales.viewAll") && (modules.has("finance") || modules.has("sales"));
};
const mayAdd = (actor: Actor, customer: Customer) =>
  isOwner(actor, customer) || (hasOperationPermission(actor.identity, "customers.manage") && hasModuleAction(actor.identity, "customers", "edit"));
const mayRead = (actor: Actor, customer: Customer, slip: PaymentSlipFile) => isOwner(actor, customer) || isOffice(actor) || slip.uploaderId === actor.userId;

/** A customer this person may not open is reported as not found, before anything about slips is said. */
async function customerFor(actor: Actor, id: string): Promise<Customer> {
  await getCustomerView(actor, id);
  const customer = await loadCustomer(id);
  if (!customer) throw notFound("Customer");
  return customer;
}

const viewOf = (customerId: string, { slipId, fileName, size, contentType, uploadedAt }: PaymentSlipFile): PaymentSlipView =>
  ({ slipId, fileName, size, contentType, uploadedAt, url: `/api/v1/customers/${customerId}/payment-slips/${slipId}` });

export async function paymentSlipsOf(actor: Actor, id: string): Promise<{ items: PaymentSlipView[]; canAdd: boolean }> {
  const customer = await customerFor(actor, id);
  const items = (await listPaymentSlips(customer.id)).filter((slip) => mayRead(actor, customer, slip)).map((slip) => viewOf(customer.id, slip));
  return { items, canAdd: mayAdd(actor, customer) && customer.status !== "rejected" };
}

export async function downloadPaymentSlip(actor: Actor, id: string, slipId: string): Promise<{ bytes: Buffer; meta: PaymentSlipFile }> {
  const customer = await customerFor(actor, id);
  const meta = (await listPaymentSlips(customer.id)).find((slip) => slip.slipId === slipId);
  if (!meta || !mayRead(actor, customer, meta)) throw notFound("Payment slip");
  return { bytes: await readPaymentSlip(customer.id, slipId), meta };
}

/** Proof only (doc 07 section 5.1): it changes no receipt, balance, sale or commission. */
export async function uploadPaymentSlip(actor: Actor, id: string, bytes: Buffer, originalName: string | null): Promise<PaymentSlipView> {
  const customer = await customerFor(actor, id);
  if (!mayAdd(actor, customer)) throw new ApiError(403, "forbidden", "Only the office or the customer's own seller can add a payment slip. Send the slip to the Clerk.");
  if (customer.status === "rejected") throw conflict("customer_rejected", "This application was rejected, so a payment slip cannot be added. Ask the Clerk what to do next.");
  const latest = await dbRead<{ payments: { submittedAt: string }[]; igpSales: PropertyReceipts[] }>(
    "query($c: UUID!) { payments(where: { contract: { customer: { id: { eq: $c } } } }, orderBy: [{ submittedAt: DESC }], limit: 1) { submittedAt } igpSales(where: { customer: { id: { eq: $c } } }) { customer { id } details } }", { c: customer.id });
  const lastReceipt = [...latest.payments.map((row) => row.submittedAt), ...latest.igpSales.flatMap(propertyEntries).map((row) => row.at)].sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
  if ((await listPaymentSlips(customer.id)).filter((slip) => slipWaits(slip.uploadedAt, lastReceipt)).length >= MAX_WAITING_SLIPS) {
    throw conflict("too_many_slips", `${MAX_WAITING_SLIPS} payment slips are already waiting. Ask the Clerk to enter the receipt first, then add more.`);
  }
  const meta = await savePaymentSlip(actor, customer.id, bytes, originalName);
  try {
    await transact(actor, {
      variableDefinitions: "$id: UUID!",
      fields: 'query @redact { customer(id: $id) @check(expr: "this != null", message: "STALE_ROW") { id } }',
      variables: { id: customer.id },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.PAYMENT_EVIDENCE_UPLOADED, entityType: "customer", entityId: customer.id, details: { module: "customers", newValue: meta.contentType } }],
    });
  } catch (error) {
    await deletePaymentSlip(customer.id, meta.slipId);
    throw error;
  }
  return viewOf(customer.id, meta);
}
