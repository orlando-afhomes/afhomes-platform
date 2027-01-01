import "server-only";
import { hasPortalAccess, portalNotice } from "@/modules/customer-portal/access";
import { looksLikePrintedCode, parseCardCode, PRINTED_CARD } from "@/modules/customer-portal/card-code";
import type { CardScanResult } from "@/modules/customer-portal/types";
import type { Membership } from "@/modules/membership/types";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { dbRead } from "@/server/db";
import { MEMBERSHIP_FIELDS, loadMembershipRecord, toMembership, type MembershipRow } from "@/server/repositories/records";
import { cardCheck, sameHash } from "@/server/security/portal-secret";
import { conflict, invalid, today } from "@/server/services/common";
import { computeLedger } from "@/server/services/stay-ledger";

export type ScannedCard = { membership: Membership; customer: { displayName: string; customerNumber: string | null } };

/** One answer for every code that no longer works: replaced, a former holder's, a cancelled card's or a made-up one. */
const oldCode = () => conflict("card_code_old", "This QR code no longer works. Ask the member to open the card in the app again, or search by name.");

/** The card behind a QR code, checked against the present holder, card number and app access on every use. */
export async function resolveCardCode(code: string): Promise<ScannedCard> {
  const parsed = parseCardCode(code);
  if (!parsed) throw invalid(looksLikePrintedCode(code) ? PRINTED_CARD : "This is not an AFhomes card QR code.");
  const { portalAccess } = await dbRead<{ portalAccess: { id: string; version: number; customer: { id: string; displayName: string; customerNumber: string | null }; membership: MembershipRow } | null }>(
    `query($id: UUID!) { portalAccess(id: $id) { id version customer { id displayName customerNumber } membership { ${MEMBERSHIP_FIELDS} } } }`, { id: parsed.accessId });
  if (!portalAccess) throw oldCode();
  const membership = toMembership(portalAccess.membership);
  const { customer } = portalAccess;
  if (!membership.cardId || membership.customerId !== customer.id || !hasPortalAccess(membership.status) || membership.cardState?.stopped) throw oldCode();
  if (!sameHash(parsed.check, cardCheck({ id: portalAccess.id, version: portalAccess.version, customerId: customer.id, cardId: membership.cardId }))) throw oldCode();
  return { membership, customer };
}

/** Staff scan the card at the counter. It only finds the record; the ID check and every bill rule stay the same (doc 10). */
export async function scanCard(actor: Actor, code: string): Promise<CardScanResult> {
  requireOperation(actor, "customers.lookup");
  const { membership, customer } = await resolveCardCode(code);
  const record = await loadMembershipRecord(membership.id, membership.productCode);
  // Computed without saving, like the member's own screen.
  const balances = record.contract ? computeLedger(membership, record.contract, record, today())?.balances : undefined;
  const weekdayPoints = balances?.spendableWeekday ?? 0;
  const weekendPoints = balances?.spendableWeekend ?? 0;
  return {
    membershipId: membership.id, customerName: customer.displayName, customerNumber: customer.customerNumber, productCode: membership.productCode,
    vipNumber: membership.cardId, validUntil: membership.validityEndDate, weekdayPoints, weekendPoints, totalPoints: weekdayPoints + weekendPoints,
    notice: portalNotice(membership, today()), discountPercent: record.contract?.benefits?.vipDiscountPercent ?? null,
  };
}
