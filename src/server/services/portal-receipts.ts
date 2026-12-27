import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { portalNotice } from "@/modules/customer-portal/access";
import { cleanReceiptNumber, receiptDates, receiptKey, receiptProblem, RECEIPT_MAX_WAITING, type ReceiptDeclineReason } from "@/modules/customer-portal/receipts";
import type { MemberReceipt } from "@/modules/customer-portal/types";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import type { PortalSession } from "@/server/auth/portal-session";
import { dbRead, failedCheck, listAll, uniqueViolation } from "@/server/db";
import { centavosToInt64, int64ToCentavos } from "@/server/money";
import { loadContract } from "@/server/repositories/records";
import { quotaKey } from "@/server/security/client-identity";
import { conflict, invalid, newId, notFound, nowIso, today, transact } from "@/server/services/common";
import { paperNumberTaken } from "@/server/services/payments";
import { consumeMemberQuota } from "@/server/services/verify-quota";

// ---------------------------------------------------------------- member

export type ReceiptInput = { venueId: string; date: string; grossCentavos: number; receiptNumber: string };

const tooMany = () => new ApiError(429, "too_many_receipts", "Staff are still checking the receipts you sent. Try again later.");
const alreadyHere = () => conflict("receipt_exists", "We already have this receipt.");

/** The places a receipt can come from. */
export async function receiptPlaces(): Promise<Array<{ id: string; name: string }>> {
  const outlets = await listAll<{ id: string; name: string; status: string }>("outlets", "id name status");
  return outlets.filter((outlet) => outlet.status === "active").map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** A member tells staff about a bill that is missing. It counts for nothing until staff save and approve it. */
export async function sendReceipt(session: PortalSession, input: ReceiptInput): Promise<{ id: string }> {
  const { membership } = session;
  const asOf = today();
  if (portalNotice(membership, asOf)) throw conflict("card_stopped", "The card cannot be used right now. Call AFhomes.");
  const problem = receiptProblem(input, receiptDates(membership, asOf));
  if (problem) throw invalid("Check the receipt.", { [problem]: "Check this." });
  const number = cleanReceiptNumber(input.receiptNumber)!;
  const key = receiptKey(number);
  await consumeMemberQuota("member-receipt", quotaKey("d", session.accessId, "member-receipt:"), null);
  const { membership: found, outlets } = await dbRead<{ membership: { bills: Array<{ verificationRef: string | null }>; waiting: Array<{ id: string }> } | null; outlets: Array<{ id: string }> }>(
    `query($m: UUID!, $venue: UUID!, $customer: UUID!) {
      membership(id: $m) {
        bills: resortSpends_on_membership(where: { status: { ne: "voided" } }, limit: 1000) { verificationRef }
        waiting: portalReceipts_on_membership(where: { customer: { id: { eq: $customer } }, status: { eq: "sent" } }, limit: ${RECEIPT_MAX_WAITING}) { id }
      }
      outlets(where: { id: { eq: $venue }, status: { eq: "active" } }, limit: 1) { id }
    }`,
    { m: membership.id, venue: input.venueId, customer: session.customerId },
  );
  if (!outlets[0]) throw invalid("Choose the place.", { venueId: "Choose the place." });
  if (found?.bills.some((bill) => bill.verificationRef && receiptKey(bill.verificationRef) === key)) throw alreadyHere();
  if ((found?.waiting.length ?? 0) >= RECEIPT_MAX_WAITING) throw tooMany();
  const id = newId();
  try {
    await transact(null, {
      variableDefinitions: "$d: PortalReceipt_Data!, $access: UUID!, $v: Int!, $customer: UUID!, $m: UUID!",
      // Writing the unchanged version holds the access row until the end. So a transfer at the same moment leaves nothing on the
      // new holder's card, and receipts sent together are counted one after the other.
      fields: `access: portalAccess_updateMany(where: { id: { eq: $access }, version: { eq: $v }, customer: { id: { eq: $customer } } }, data: { version: $v }) @check(expr: "this == 1", message: "ACCESS_CHANGED")
        query @redact { waiting: portalReceipts(where: { membership: { id: { eq: $m } }, customer: { id: { eq: $customer } }, status: { eq: "sent" } }, limit: ${RECEIPT_MAX_WAITING}) @check(expr: "size(this) < ${RECEIPT_MAX_WAITING}", message: "TOO_MANY_WAITING") { id } }
        receipt: portalReceipt_insert(data: $d)`,
      variables: { access: session.accessId, v: session.accessVersion, customer: session.customerId, m: membership.id, d: { id, membershipId: membership.id, customerId: session.customerId, venueId: input.venueId, date: input.date, grossCentavos: centavosToInt64(input.grossCentavos), receiptNumber: number, openKey: `${membership.id}:${key}`, status: "sent" } },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.MEMBER_RECEIPT_SENT, actorClass: "customer", entityType: "member-receipt", entityId: id, details: { module: "stay-points", displayReference: number, newValue: "sent", relatedRecordIds: [membership.id] } }],
    });
  } catch (error) {
    // Sent twice, for example by a second tap: the database keeps only the first.
    // Read this first: a duplicate makes the database report every check above as failed too.
    if (uniqueViolation(error)) throw alreadyHere();
    if (failedCheck(error, "ACCESS_CHANGED")) throw conflict("retry", "Your app access changed at the same moment. Try again.");
    if (failedCheck(error, "TOO_MANY_WAITING")) throw tooMany();
    throw error;
  }
  return { id };
}

// ---------------------------------------------------------------- staff

type ReceiptRow = {
  id: string; date: string; grossCentavos: string; receiptNumber: string; status: MemberReceipt["status"]; declineReason: ReceiptDeclineReason | null; createdAt: string;
  customer: { displayName: string }; venue: { id: string; name: string } | null; membership: { id: string; cardId: string | null; contract: { id: string } };
};
const RECEIPT_FIELDS = "id date grossCentavos receiptNumber status declineReason createdAt customer { displayName } venue { id name } membership { id cardId contract { id } }";

/** The receipts members sent, newest first. Only people who enter bills see them, and only for contracts they may see. */
export async function listMemberReceipts(actor: Actor): Promise<MemberReceipt[]> {
  requireOperation(actor, "stay-points.enter");
  requireModuleAction(actor, "stay-points", "view");
  const rows = await listAll<ReceiptRow>("portalReceipts", RECEIPT_FIELDS);
  const contracts = new Map(await Promise.all([...new Set(rows.map((row) => row.membership.contract.id))].map(async (id) => [id, (await loadContract(id))?.contract ?? null] as const)));
  const visible = rows.filter((row) => {
    const contract = contracts.get(row.membership.contract.id);
    return contract && canSeeContractRecord(actor.identity, contract);
  });
  const waiting = visible.filter((row) => row.status === "sent");
  // Bills of these cards, and bills of any card on the same days: friends can share one paper receipt.
  const bills = (waiting.length ? await listAll<{ membership: { id: string }; venue: { id: string } | null; date: string; grossCentavos: string; verificationRef: string | null; status: string }>(
    "resortSpends", "membership { id } venue { id } date grossCentavos verificationRef status",
    {
      where: "{ _or: [ { membership: { id: { in: $ids } } }, { date: { in: $dates } } ] }", variableDefinitions: "$ids: [UUID!]!, $dates: [Date!]!",
      variables: { ids: [...new Set(waiting.map((row) => row.membership.id))], dates: [...new Set(waiting.map((row) => row.date))] },
    },
  ) : []).filter((bill) => bill.status !== "voided");
  const sameNumber = (bill: (typeof bills)[number], row: ReceiptRow) => Boolean(bill.verificationRef) && receiptKey(bill.verificationRef!) === receiptKey(row.receiptNumber);
  const onCard = (row: ReceiptRow) => bills.some((bill) => bill.membership.id === row.membership.id && sameNumber(bill, row));
  /** Only a warning. The amount may differ, because members often type what they paid after the discount, and two places can use the same digits. */
  const similarTo = (row: ReceiptRow): MemberReceipt["similarBill"] => {
    const sameVisit = bills.filter((bill) => bill.membership.id === row.membership.id && bill.venue?.id === row.venue?.id && bill.date === row.date);
    const bill = sameVisit.find((item) => item.grossCentavos === row.grossCentavos) ?? sameVisit[0] ?? bills.find((item) => item.membership.id !== row.membership.id && item.date === row.date && sameNumber(item, row));
    return bill ? { number: bill.verificationRef, grossCentavos: int64ToCentavos(bill.grossCentavos), otherCard: bill.membership.id !== row.membership.id } : null;
  };
  const used = new Set((await Promise.all(waiting.map(async (row) => (onCard(row) || (await paperNumberTaken(row.receiptNumber)) ? row.id : null)))).filter(Boolean));
  return visible.map((row): MemberReceipt => {
    return {
      id: row.id, membershipId: row.membership.id, customerName: row.customer.displayName, vipNumber: row.membership.cardId,
      venueId: row.venue?.id ?? null, venueName: row.venue?.name ?? null, date: row.date, grossCentavos: int64ToCentavos(row.grossCentavos),
      receiptNumber: row.receiptNumber, sentAt: row.createdAt, status: row.status, declineReason: row.declineReason,
      numberUsed: used.has(row.id), similarBill: row.status === "sent" ? similarTo(row) : null,
    };
  }).sort((a, b) => Number(b.status === "sent") - Number(a.status === "sent") || b.sentAt.localeCompare(a.sentAt));
}

/** One receipt that still waits, for the staff action that decides it. */
export async function loadWaitingReceipt(id: string): Promise<{ id: string; membershipId: string; receiptNumber: string }> {
  const { portalReceipt } = await dbRead<{ portalReceipt: { id: string; status: string; receiptNumber: string; membership: { id: string } } | null }>(
    "query($id: UUID!) { portalReceipt(id: $id) { id status receiptNumber membership { id } } }", { id });
  if (!portalReceipt) throw notFound("Receipt");
  if (portalReceipt.status !== "sent") throw receiptDecided();
  return { id, membershipId: portalReceipt.membership.id, receiptNumber: portalReceipt.receiptNumber };
}

export const receiptDecided = () => conflict("already_decided", "This receipt was already decided.");

/** Marks the receipt as saved inside the transaction that writes its bill, so one receipt never makes two bills. */
export function saveReceiptFields(receiptId: string, billId: string, actor: Actor) {
  return {
    definitions: "$receipt: UUID!, $receiptBill: String!, $receiptBy: String!, $receiptAt: Timestamp!",
    fields: 'receipt: portalReceipt_updateMany(where: { id: { eq: $receipt }, status: { eq: "sent" } }, data: { status: "saved", billId: $receiptBill, decidedById: $receiptBy, decidedAt: $receiptAt }) @check(expr: "this == 1", message: "RECEIPT_DECIDED")',
    variables: { receipt: receiptId, receiptBill: billId, receiptBy: actor.userId, receiptAt: nowIso() },
    markers: { RECEIPT_DECIDED: receiptDecided() },
  };
}

export async function declineReceipt(actor: Actor, receipt: { id: string; membershipId: string; receiptNumber: string }, reason: ReceiptDeclineReason): Promise<void> {
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $reason: String!, $by: String!, $at: Timestamp!",
    // The key is emptied, so the member can send a corrected receipt with the same number.
    fields: 'row: portalReceipt_updateMany(where: { id: { eq: $id }, status: { eq: "sent" } }, data: { status: "declined", declineReason: $reason, openKey: null, decidedById: $by, decidedAt: $at }) @check(expr: "this == 1", message: "RECEIPT_DECIDED")',
    variables: { id: receipt.id, reason, by: actor.userId, at: nowIso() },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.MEMBER_RECEIPT_DECLINED, entityType: "member-receipt", entityId: receipt.id, details: { module: "stay-points", displayReference: receipt.receiptNumber, previousValue: "sent", newValue: "declined", reason, relatedRecordIds: [receipt.membershipId] } }],
    markers: { RECEIPT_DECIDED: receiptDecided() },
  });
}
