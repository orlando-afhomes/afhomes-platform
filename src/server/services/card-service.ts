import "server-only";
import { endPortalFields } from "@/server/services/portal-access";
import type { CardAction, CardCondition, CardInfo, CardLookup, PosListFile, PosListStatus } from "@/data/contracts/card-service";
import type { CardHolder } from "@/data/contracts/member-qr";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import type { CardState, Membership } from "@/modules/membership/types";
import { composeCustomerName } from "@/modules/customers/rules";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { companionNow } from "@/modules/vip-work/rules";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll } from "@/server/db";
import { loadProducts } from "@/server/repositories/catalog";
import { loadContract, loadCustomers, loadMembership, loadMemberships } from "@/server/repositories/records";
import { withDeemedClaim } from "@/server/services/card-claim";
import { assertSecondPerson, conflict, invalid, newId, notFound, today, transact, versionedUpdate, type AuditSpec, nowIso } from "@/server/services/common";

type Payload = { membershipId: string; condition: CardCondition; feeReceipt: string | null };
type RequestRow = { id: string; contract: { id: string } | null; kind: string; status: string; payload: Payload; reason: string; proofReference: string; requestedByUser: string };
const REQUEST_FIELDS = "id contract { id } kind status payload reason proofReference requestedByUser";

/** The POS list stays off on the live site until it is tested on the real POS. */
const posListEnabled = () => process.env.AFHOMES_POS_LIST_LIVE === "true" || Boolean(process.env.DATA_CONNECT_EMULATOR_HOST);

export const newQrCode = () => `AFVIP-${newId()}`;

/** A new card issue: same VIP Number, next issue number, new codes, so the old QR no longer works. */
export const nextIssue = (state: CardState | null | undefined): CardState => ({
  issueNumber: (state?.issueNumber ?? 1) + 1,
  qr: { primary: newQrCode(), supplementary: newQrCode() },
  ...(state?.companion ? { companion: state.companion } : {}),
  ...(state?.extensions ? { extensions: state.extensions } : {}),
});

const hasSupplementary = (contract: Contract) => (contract.benefits?.supplementaryHolders ?? 0) > 0;

async function visible(actor: Actor, membershipId: string) {
  const membership = await loadMembership(membershipId);
  if (!membership) throw notFound("Membership");
  const found = await loadContract(membership.contractId);
  if (!found || !canSeeContractRecord(actor.identity, found.contract)) throw notFound("Membership");
  return { membership, contract: found.contract };
}

const saveState = (actor: Actor, membership: Membership, state: CardState, audit: AuditSpec[]) => transact(actor, {
  variableDefinitions: "$id: UUID!, $v: Int!, $state: Any!",
  fields: versionedUpdate("membership", "row", "id", "v", "cardState: $state"),
  variables: { id: membership.id, v: membership.version ?? 0, state },
  audit,
});

/** Gives a card its random codes the first time they are needed. */
async function withQrCodes(actor: Actor, membership: Membership): Promise<Membership> {
  if (membership.cardState?.qr) return membership;
  const state: CardState = { issueNumber: 1, ...membership.cardState, qr: { primary: newQrCode(), supplementary: newQrCode() } };
  try {
    await saveState(actor, membership, state, [{ action: BUSINESS_AUDIT_ACTIONS.CARD_QR_ISSUED, entityType: "membership", entityId: membership.id, details: { module: "membership", displayReference: membership.cardId } }]);
  } catch (error) {
    // Another request wrote them first.
    if ((error as { code?: string }).code !== "retry") throw error;
    return (await loadMembership(membership.id)) ?? membership;
  }
  return { ...membership, cardState: state, version: (membership.version ?? 0) + 1 };
}

type Holder = { holder: CardHolder; holderName: string; code: string };

async function holdersOf(membership: Membership, contract: Contract): Promise<Holder[]> {
  const customer = (await loadCustomers()).find((item) => item.id === membership.customerId);
  const qr = membership.cardState?.qr;
  if (!qr) return [];
  const holders: Holder[] = [{ holder: "primary", holderName: customer?.displayName ?? "Unknown customer", code: qr.primary }];
  const extra = customer?.supplementaryHolder;
  if (hasSupplementary(contract) && extra && qr.supplementary) holders.push({ holder: "supplementary", holderName: composeCustomerName(extra), code: qr.supplementary });
  return holders;
}

async function pendingReplacement(contractId: string, membershipId: string): Promise<RequestRow | null> {
  const rows = await listAll<RequestRow>("vipServiceRequests", REQUEST_FIELDS, { where: '{ contract: { id: { eq: $c } }, kind: { eq: "card_replacement" }, status: { eq: "pending" } }', variableDefinitions: "$c: UUID!", variables: { c: contractId } });
  return rows.find((row) => row.payload.membershipId === membershipId) ?? null;
}

async function infoOf(actor: Actor, membershipId: string): Promise<CardInfo> {
  const found = await visible(actor, membershipId);
  const contract = found.contract;
  let membership = found.membership;
  if (!membership.cardId || membership.status !== "active") throw conflict("not_active", "An active VIP card is required.");
  if (!membership.cardState?.stopped) membership = await withQrCodes(actor, membership);
  const request = await pendingReplacement(contract.id, membership.id);
  return {
    membershipId: membership.id, vipNumber: membership.cardId!, issueNumber: membership.cardState?.issueNumber ?? 1,
    stopped: Boolean(membership.cardState?.stopped),
    codes: membership.cardState?.stopped ? [] : await holdersOf(membership, contract),
    pending: request ? { id: request.id, condition: request.payload.condition, reason: request.reason, idCheck: request.proofReference, feeReceipt: request.payload.feeReceipt, requestedBy: request.requestedByUser } : null,
  };
}

function requireCardAccess(actor: Actor) {
  requireModuleAction(actor, "membership", "view");
  if (!hasOperationPermission(actor.identity, "vip.card.approve")) requireOperation(actor, "vip.card.request");
}

export async function cardInfo(actor: Actor, membershipId: string): Promise<CardInfo> {
  requireCardAccess(actor);
  return infoOf(actor, membershipId);
}

/** Lost, stolen or damaged: the card stops at once; a second person approves the new issue (doc 06, 2026-12-27). */
async function report(actor: Actor, membershipId: string, input: Extract<CardAction, { action: "report" }>) {
  requireOperation(actor, "vip.card.request");
  const { membership, contract } = await visible(actor, membershipId);
  if (membership.status !== "active" || !membership.cardId) throw conflict("not_active", "An active VIP card is required.");
  if (membership.cardState?.stopped) throw conflict("card_stopped", "This card is already stopped and waiting for a replacement.");
  const reason = input.reason.trim();
  const idCheck = input.idCheck.trim();
  if (!reason) throw invalid("Write what happened to the card.", { reason: "Write what happened." });
  if (!idCheck) throw invalid("Record the ID that was checked.", { idCheck: "Record the ID checked." });
  const id = newId();
  const state: CardState = { issueNumber: 1, ...membership.cardState, stopped: { date: today(), condition: input.condition, actorId: actor.userId } };
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $v: Int!, $state: Any!, $d: VipServiceRequest_Data!",
    fields: `${versionedUpdate("membership", "row", "id", "v", "cardState: $state")}\nrequest: vipServiceRequest_insert(data: $d)`,
    variables: {
      id: membership.id, v: membership.version ?? 0, state,
      d: { id, contractId: contract.id, kind: "card_replacement", status: "pending", payload: { membershipId: membership.id, condition: input.condition, feeReceipt: input.feeReceipt.trim() || null }, reason, proofReference: idCheck, requestedByUser: actor.userId },
    },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.CARD_STOPPED, entityType: "membership", entityId: membership.id, details: { module: "membership", displayReference: membership.cardId, newValue: input.condition, reason: `${reason} ID: ${idCheck}`, relatedRecordIds: [id] } }],
  });
}

async function decide(actor: Actor, membershipId: string, input: Extract<CardAction, { action: "decide" }>) {
  requireOperation(actor, "vip.card.approve");
  const { membership } = await visible(actor, membershipId);
  const request = (await dbRead<{ vipServiceRequest: RequestRow | null }>(`query($id: UUID!) { vipServiceRequest(id: $id) { ${REQUEST_FIELDS} } }`, { id: input.requestId })).vipServiceRequest;
  if (!request || request.status !== "pending" || request.kind !== "card_replacement" || request.payload.membershipId !== membership.id) throw conflict("not_pending", "Choose a replacement that is waiting for approval.");
  if (membership.status !== "active" && input.approved) throw conflict("not_active", "An active VIP card is required.");
  const note = input.note.trim();
  assertSecondPerson(actor, request.requestedByUser, note);
  if (!input.approved && !note) throw invalid("Enter why the replacement is rejected.", { note: "Enter a reason." });
  // Rejected means the old card was found or the request was wrong: it works again with the same codes.
  const resumed: CardState = { ...membership.cardState, issueNumber: membership.cardState?.issueNumber ?? 1, stopped: null };
  const state = input.approved ? nextIssue(membership.cardState) : resumed;
  await transact(actor, {
    // The former card may be in someone else's hands, so its member app sessions, code and PIN end with it.
    variableDefinitions: `$id: UUID!, $v: Int!, $state: Any!, $fix: UUID!, $status: String!, $decision: Any!${input.approved ? ", $portalNow: Timestamp!" : ""}`,
    fields: `${versionedUpdate("membership", "row", "id", "v", "cardState: $state")}\n${input.approved ? `${endPortalFields(false)}\n` : ""}request: vipServiceRequest_updateMany(where: { id: { eq: $fix }, status: { eq: "pending" } }, data: { status: $status, decision: $decision }) @check(expr: "this == 1", message: "ALREADY_DECIDED")`,
    variables: { id: membership.id, v: membership.version ?? 0, state, fix: request.id, status: input.approved ? "approved" : "rejected", decision: { actorId: actor.userId, date: today(), note }, ...(input.approved ? { portalNow: nowIso() } : {}) },
    audit: [{ action: input.approved ? BUSINESS_AUDIT_ACTIONS.CARD_REPLACED : BUSINESS_AUDIT_ACTIONS.CARD_REPLACEMENT_REJECTED, entityType: "membership", entityId: membership.id, details: { module: "membership", displayReference: membership.cardId, newValue: `issue ${state.issueNumber}`, reason: note || request.reason, relatedRecordIds: [request.id] } }],
    markers: { ALREADY_DECIDED: conflict("already_decided", "This replacement was decided by someone else.") },
  });
}

export async function cardAction(actor: Actor, membershipId: string, input: CardAction): Promise<CardInfo> {
  requireModuleAction(actor, "membership", "view");
  if (input.action === "report") await report(actor, membershipId, input);
  else await decide(actor, membershipId, input);
  return infoOf(actor, membershipId);
}

type PosCard = { membership: Membership; contract: Contract };

/** Cards the POS may give a discount to today: claimed, unexpired, not stopped, not on financial hold, not replaced. */
async function usableCards(actor: Actor): Promise<PosCard[]> {
  const cards: PosCard[] = [];
  for (const row of await loadMemberships()) {
    if (row.status !== "active" || !row.cardId) continue;
    const found = await loadContract(row.contractId);
    if (!found || found.contract.replacedByContractId) continue;
    const membership = await withDeemedClaim(actor, row);
    if (membership.cardState?.stopped || membership.financialHold || !membership.validityEndDate || membership.validityEndDate < today()) continue;
    cards.push({ membership, contract: found.contract });
  }
  return cards;
}

const cardKey = (membership: Membership) => `${membership.cardId}#${membership.cardState?.issueNumber ?? 1}`;

async function lastExport(): Promise<{ occurredAt: string; cards: string[] } | null> {
  const rows = await listAll<{ id: string; occurredAt: string; details: { cards?: string[] } | null }>("auditEvents", "id occurredAt details", { where: "{ action: { eq: $a } }", orderBy: "[{ occurredAt: DESC }, { id: ASC }]", variableDefinitions: "$a: String!", variables: { a: BUSINESS_AUDIT_ACTIONS.POS_CARD_LIST_EXPORTED } });
  return rows[0] ? { occurredAt: rows[0].occurredAt, cards: rows[0].details?.cards ?? [] } : null;
}

export async function posStatus(actor: Actor): Promise<PosListStatus> {
  requireOperation(actor, "vip.pos.export");
  const last = await lastExport();
  const current = new Set(last ? (await usableCards(actor)).map((card) => cardKey(card.membership)) : []);
  return { enabled: posListEnabled(), lastExportAt: last?.occurredAt ?? null, stale: (last?.cards ?? []).filter((key) => !current.has(key)).map((key) => key.split("#")[0]) };
}

/** A leading =, +, - or @ would run as a formula in a spreadsheet. */
const csvCell = (value: string | number) => {
  const text = String(value);
  return `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};

export async function exportPosList(actor: Actor): Promise<PosListFile> {
  requireOperation(actor, "vip.pos.export");
  if (!posListEnabled()) throw conflict("pos_list_off", "The POS card list is not switched on yet.");
  const products = await loadProducts();
  const lines = [["qr_code", "vip_number", "level", "discount_percent", "holder_name", "holder", "companion_status", "valid_until"].join(",")];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const card of await usableCards(actor)) {
    const membership = await withQrCodes(actor, card.membership);
    const holders = await holdersOf(membership, card.contract);
    for (const value of [membership.cardId!, ...holders.map((item) => item.code)]) {
      if (seen.has(value)) throw conflict("duplicate_card", `Two cards share a number or QR code (${membership.cardId}). Fix it before exporting.`);
      seen.add(value);
    }
    const level = products.find((item) => item.code === membership.productCode)?.name ?? membership.productCode;
    for (const holder of holders) {
      lines.push([holder.code, membership.cardId!, level, card.contract.benefits?.vipDiscountPercent ?? 0, holder.holderName, holder.holder, companionNow(membership.cardState?.companion, today()), membership.validityEndDate!].map(csvCell).join(","));
    }
    keys.push(cardKey(membership));
  }
  await transact(actor, {
    variableDefinitions: "", fields: "", variables: {},
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.POS_CARD_LIST_EXPORTED, entityType: "membership", entityId: newId(), details: { module: "membership", newValue: `${keys.length} cards`, cards: keys } }],
  });
  return { fileName: `pos-cards-${today()}.csv`, csv: lines.join("\r\n"), cards: keys.length };
}

/** Finds the holder of a scanned card QR. A replaced or stopped card's code no longer resolves. */
export async function resolveCard(actor: Actor, code: string): Promise<CardLookup> {
  requireOperation(actor, "customers.lookup");
  // shortcut: reads every membership; add an indexed code column when counter scanning gets busy (phase 9).
  for (const { membership, contract } of await usableCards(actor)) {
    const holder = (await holdersOf(membership, contract)).find((item) => item.code === code.trim());
    if (holder) return { membershipId: membership.id, holder: holder.holder, holderName: holder.holderName, vipNumber: membership.cardId!, companionStatus: companionNow(membership.cardState?.companion, today()), validUntil: membership.validityEndDate };
  }
  throw notFound("Card");
}
