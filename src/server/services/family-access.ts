import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import { APP_CODE_HOURS, appAccessState, appCodeProblem, normalizeCode, normalizeVipNumber, pinProblem, PORTAL_MAX_TRIES, type AppAccessFacts } from "@/modules/customer-portal/access";
import type { AppAccessState, AppCodeResult } from "@/modules/customer-portal/types";
import type { SupplementaryHolder } from "@/modules/customers/types";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import type { Membership } from "@/modules/membership/types";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { FAMILY_CARD_FIELDS, familyAppOn, familyPersonOf, familyPersonOn, type FamilyCardRow } from "@/server/auth/family-session";
import { PORTAL_MAX_AGE_SECONDS } from "@/server/auth/session-constants";
import { dbRead, dbWrite, listAll, uniqueViolation } from "@/server/db";
import { loadContract, loadCustomer, loadMembership, toMembership } from "@/server/repositories/records";
import { appCodeHash, dummyPinCheck, newAppCode, newSalt, newSessionToken, pinHash, PORTAL_KEY_VERSION, sameHash, sessionTokenHash } from "@/server/security/portal-secret";
import { newQrCode } from "@/server/services/card-service";
import { conflict, invalid, newId, notFound, nowIso, today, transact, versionedUpdate, type AuditSpec } from "@/server/services/common";
import { afterAnswer, assertPinFormat, canGiveAppCode, codeFailed, iso, memberAudit, safely, signInFailed, weakPin } from "@/server/services/portal-access";

// The app of the second cardholder of a Gold card, view only. It has its own tables, cookie, PIN and try counters, and follows the same
// rules as the main cardholder's access in portal-access.ts. Nothing here reads or writes the main cardholder's rows.

const WHO = "Second cardholder";
const notOn = () => conflict("family_app_off", "This is not switched on yet.");
/** Ends a code, a PIN and, through the version, every session. */
const CLOSED = "codeHash: null, codeExpiresAt: null, codeUsedAt: null, codeAttempts: 0, pinHash: null, pinSalt: null, failedAttempts: 0, version_update: { inc: 1 }";

// ---------------------------------------------------------------- staff

type FamilyFacts = AppAccessFacts & { customerId: string; holderKey: string };

/** The second cardholder's access of every card in one read, by membership id. */
export async function loadFamilyAccess(): Promise<Map<string, FamilyFacts>> {
  type Row = Omit<FamilyFacts, "hasCode" | "hasPin" | "customerId"> & { membership: { id: string }; customer: { id: string }; codeHash: string | null; pinHash: string | null };
  const rows = await listAll<Row>("portalFamilyAccesses", "membership { id } customer { id } holderKey codeHash codeExpiresAt codeUsedAt codeAttempts pinHash failedAttempts openedAt");
  return new Map(rows.map(({ membership, customer, codeHash, pinHash: pin, ...row }) => [membership.id, { ...row, customerId: customer.id, hasCode: Boolean(codeHash), hasPin: Boolean(pin) }]));
}

/** What staff see of the second cardholder of one card. Access made for another person or another card issue counts as none. */
export function familyAccessOf(
  membership: Membership, contract: Contract, extra: SupplementaryHolder | null | undefined, facts: FamilyFacts | undefined, nowMs = Date.now(),
): { familyName: string | null; familyAccess: AppAccessState | null } {
  const person = familyPersonOf(membership, contract, extra);
  if (!person) return { familyName: null, familyAccess: null };
  const own = facts && facts.customerId === membership.customerId && facts.holderKey === person.holderKey;
  return { familyName: person.holder.displayName, familyAccess: appAccessState(own ? facts : null, nowMs) };
}

/** The card, for staff who may give and stop app codes. */
async function staffCard(actor: Actor, id: string): Promise<{ membership: Membership; contract: Contract }> {
  requireOperation(actor, "membership.app-code");
  if (!canGiveAppCode(actor)) throw new ApiError(403, "forbidden", "Only Finance, an Administrator or a Super Administrator can give or stop an app code.");
  requireModuleAction(actor, "membership", "edit");
  if (!familyAppOn()) throw notOn();
  const membership = await loadMembership(id);
  const contract = membership ? (await loadContract(membership.contractId))?.contract : null;
  if (!membership || !contract || !canSeeContractRecord(actor.identity, contract)) throw notFound("Membership");
  return { membership, contract };
}

type GivenRow = { id: string; version: number; codeHash: string | null; pinHash: string | null };

const rowOf = async (membershipId: string): Promise<GivenRow | undefined> => (await dbRead<{ portalFamilyAccesses: GivenRow[] }>(
  "query($m: UUID!) { portalFamilyAccesses(where: { membership: { id: { eq: $m } } }, limit: 1) { id version codeHash pinHash } }", { m: membershipId })).portalFamilyAccesses[0];

const staffAudit = (membership: Membership, action: string, reason: string, newValue?: string): AuditSpec => ({
  action, entityType: "membership", entityId: membership.id, details: { module: "membership", displayReference: membership.cardId, ...(newValue ? { newValue } : {}), reason: `${WHO}. ${reason}` },
});

/**
 * Gives the second cardholder a new one-time code. It replaces their previous code, turns their PIN off and ends their sessions. The
 * main cardholder is not affected. The caller must never store the answer: the code exists only in this one response.
 */
export async function issueFamilyCode(actor: Actor, id: string, nowMs = Date.now()): Promise<AppCodeResult> {
  const { membership, contract } = await staffCard(actor, id);
  const problem = appCodeProblem({ ...membership, replaced: Boolean(contract.replacedByContractId) }, today());
  if (problem) throw conflict("app_code_not_allowed", problem);
  if (!contract.benefits?.supplementaryHolders) throw conflict("app_code_not_allowed", "This card has no second cardholder.");
  const person = familyPersonOf(membership, contract, (await loadCustomer(membership.customerId))?.supplementaryHolder);
  if (!person) throw conflict("app_code_not_allowed", "Record the second cardholder on the customer page first.");

  const existing = await rowOf(id);
  const accessId = existing?.id ?? newId();
  const code = newAppCode();
  const expiresAt = iso(nowMs + APP_CODE_HOURS * 3_600_000);
  const given = { customerId: membership.customerId, holderKey: person.holderKey, codeHash: appCodeHash(accessId, code), codeExpiresAt: expiresAt, codeIssuedAt: iso(nowMs), codeIssuedById: actor.userId, keyVersion: PORTAL_KEY_VERSION };
  const audit = [staffAudit(membership, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_CODE_GIVEN, "Valid ID checked in person", `Valid until ${expiresAt}`)];
  try {
    await safely(() => (existing
      ? transact(actor, {
        variableDefinitions: "$id: UUID!, $v: Int!, $customer: UUID!, $holder: String!, $code: String!, $expires: Timestamp!, $now: Timestamp!, $by: String!, $key: Int!",
        fields: `row: portalFamilyAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v } }, data: { customerId: $customer, holderKey: $holder, codeHash: $code, codeExpiresAt: $expires, codeUsedAt: null, codeAttempts: 0, codeIssuedAt: $now, codeIssuedById: $by, pinHash: null, pinSalt: null, keyVersion: $key, failedAttempts: 0, openedAt: null, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")
          sessions: portalFamilySession_updateMany(where: { access: { id: { eq: $id } }, revokedAt: { isNull: true } }, data: { revokedAt: $now })`,
        variables: { id: accessId, v: existing.version, customer: given.customerId, holder: given.holderKey, code: given.codeHash, expires: expiresAt, now: given.codeIssuedAt, by: given.codeIssuedById, key: given.keyVersion },
        audit,
      })
      : transact(actor, { variableDefinitions: "$d: PortalFamilyAccess_Data!", fields: "access: portalFamilyAccess_insert(data: $d)", variables: { d: { id: accessId, membershipId: id, ...given } }, audit })));
  } catch (error) {
    // Two people gave the first code at the same moment. Only the saved one works.
    if (uniqueViolation(error)) throw conflict("retry", "Another code was made at the same moment. Try again.");
    throw error;
  }
  return { code, expiresAt };
}

const closeRow = (actor: Actor, row: { id: string; version: number }, audit: AuditSpec, card?: Membership) => safely(() => transact(actor, {
  variableDefinitions: `$id: UUID!, $v: Int!, $now: Timestamp!${card ? ", $card: UUID!, $cardVersion: Int!, $state: Any!" : ""}`,
  fields: `row: portalFamilyAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v } }, data: { ${CLOSED} }) @check(expr: "this == 1", message: "STALE_ROW")
    sessions: portalFamilySession_updateMany(where: { access: { id: { eq: $id } }, revokedAt: { isNull: true } }, data: { revokedAt: $now })
    ${card ? versionedUpdate("membership", "card", "card", "cardVersion", "cardState: $state") : ""}`,
  variables: { id: row.id, v: row.version, now: nowIso(), ...(card ? { card: card.id, cardVersion: card.version ?? 0, state: { ...card.cardState, qr: { ...card.cardState!.qr!, supplementary: newQrCode() } } } : {}) },
  audit: [audit],
}));

/** Signs the second cardholder out on every phone. They need a new code to come back. It works for every state of the card. */
export async function stopFamilyAccess(actor: Actor, id: string, reason: string): Promise<void> {
  const { membership } = await staffCard(actor, id);
  const text = reason.trim();
  if (!text) throw invalid("Write why the access is stopped.", { reason: "Write a reason." });
  const row = await rowOf(id);
  if (!row || (!row.codeHash && !row.pinHash)) throw conflict("nothing_to_stop", "The second cardholder has no app access.");
  await closeRow(actor, row, staffAudit(membership, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_STOPPED, text));
}

/**
 * After a customer correction: ends the access of a second cardholder who was changed or removed. The check at every request already
 * refuses them; this also keeps the old PIN from working again when the same person is added back later. Their app showed the printed
 * QR code, so the card gets a new one for the next person. A failure is only logged,
 * because the correction itself is already saved.
 */
export async function endFormerFamily(actor: Actor, customerId: string): Promise<void> {
  if (!familyAppOn()) return;
  try {
    const { portalFamilyAccesses } = await dbRead<{ portalFamilyAccesses: Array<GivenRow & { holderKey: string; membership: FamilyCardRow }> }>(
      `query($c: UUID!) { portalFamilyAccesses(where: { customer: { id: { eq: $c } } }, limit: 100) { id version codeHash pinHash holderKey membership { ${FAMILY_CARD_FIELDS} } } }`, { c: customerId });
    for (const row of portalFamilyAccesses) {
      const card = toMembership(row.membership);
      if ((!row.codeHash && !row.pinHash) || familyPersonOn(row.membership)?.holderKey === row.holderKey) continue;
      await closeRow(actor, row, {
        action: BUSINESS_AUDIT_ACTIONS.MEMBER_APP_STOPPED, entityType: "membership", entityId: row.membership.id,
        details: { module: "membership", displayReference: row.membership.cardId, reason: `${WHO}. The second cardholder on the customer record changed` },
      }, card.cardState?.qr ? card : undefined);
    }
  } catch (error) {
    console.error("[portal] the former second cardholder's access was not ended, customer", customerId, error instanceof Error ? error.message : "unknown error");
  }
}

// ---------------------------------------------------------------- second cardholder

type AccessRow = { id: string; version: number; holderKey: string; codeHash: string | null; codeExpiresAt: string | null; codeUsedAt: string | null; pinHash: string | null; pinSalt: string | null; customer: { id: string } };
export type FamilyCard = { membershipId: string; cardId: string; customerId: string; birthDate: string | null; access: AccessRow };

/** The card a person typed, only while its second cardholder has access to it. Every other card gives null, like an unknown number. */
export async function findFamilyCard(typedVipNumber: string): Promise<FamilyCard | null> {
  const vipNumber = normalizeVipNumber(typedVipNumber);
  if (!vipNumber || !familyAppOn()) return null;
  const { memberships } = await dbRead<{ memberships: Array<FamilyCardRow & { access: AccessRow | null }> }>(
    `query($c: String!) { memberships(where: { cardId: { eq: $c } }, limit: 1) { ${FAMILY_CARD_FIELDS}
      access: portalFamilyAccess_on_membership { id version holderKey codeHash codeExpiresAt codeUsedAt pinHash pinSalt customer { id } } } }`,
    { c: vipNumber },
  );
  const row = memberships[0];
  const person = row ? familyPersonOn(row) : null;
  if (!person || !row.access || row.access.customer.id !== row.customer.id || row.access.holderKey !== person.holderKey) return null;
  return { membershipId: row.id, cardId: vipNumber, customerId: row.customer.id, birthDate: person.holder.birthDate, access: row.access };
}

type Counter = "failedAttempts" | "codeAttempts";

/** Takes one of the five tries BEFORE anything is compared. An unknown card runs the same write on a row that does not exist. */
async function reserveTry(counter: Counter, access: AccessRow | null): Promise<boolean> {
  const { row } = await dbWrite<{ row: number }>(
    `mutation($id: UUID!, $v: Int!) { row: portalFamilyAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, ${counter}: { lt: ${PORTAL_MAX_TRIES} } }, data: { ${counter}_update: { inc: 1 } }) }`,
    { id: access?.id ?? newId(), v: access?.version ?? 0 },
  );
  return row === 1;
}

/** After every refusal: records the lock when this was the fifth try. The read runs for unknown cards too, so the time does not tell. */
async function noteLock(counter: Counter, card: FamilyCard | null, reserved: boolean, reason: string): Promise<void> {
  const { row } = await dbRead<{ row: Record<Counter, number> | null }>(`query($id: UUID!) { row: portalFamilyAccess(id: $id) { ${counter} } }`, { id: card?.access.id ?? newId() });
  if (!card || !reserved || (row?.[counter] ?? 0) < PORTAL_MAX_TRIES) return;
  await afterAnswer(() => transact(null, { variableDefinitions: "", fields: "", variables: {}, audit: [memberAudit(card, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_LOCKED, `${WHO}. ${reason}`)] }));
}

function newSession(accessId: string, accessVersion: number, nowMs: number) {
  const token = newSessionToken();
  return {
    token,
    definitions: "$session: PortalFamilySession_Data!, $now: Timestamp!",
    fields: "old: portalFamilySession_deleteMany(where: { access: { id: { eq: $id } }, expiresAt: { lt: $now } })\nsession: portalFamilySession_insert(data: $session)",
    variables: { session: { id: newId(), accessId, accessVersion, tokenHash: sessionTokenHash(token), expiresAt: iso(nowMs + PORTAL_MAX_AGE_SECONDS * 1000) }, now: iso(nowMs) },
  };
}

/** Opens the app with the code from staff and the second cardholder's own new PIN. Returns the session token. */
export async function activateFamily(card: FamilyCard | null, typedCode: string, pin: string, nowMs = Date.now()): Promise<string> {
  assertPinFormat(pin);
  if (!familyAppOn()) throw codeFailed();
  const code = normalizeCode(typedCode);
  // Something that cannot be a code is refused without using up a try.
  const access = code ? card?.access ?? null : null;
  const reserved = await safely(() => reserveTry("codeAttempts", access));
  const matches = sameHash(appCodeHash(access?.id ?? "none", code ?? "none"), access?.codeHash ?? "0".repeat(64));
  const open = access?.codeHash && !access.codeUsedAt && access.codeExpiresAt && Date.parse(access.codeExpiresAt) > nowMs;
  if (!card || !access || !reserved || !matches || !open) {
    await noteLock("codeAttempts", card, reserved && Boolean(open), "Five wrong tries on the code");
    throw codeFailed();
  }
  if (pinProblem(pin, card.birthDate)) {
    // The code was right, so this try is given back.
    await safely(() => dbWrite("mutation($id: UUID!, $v: Int!) { portalFamilyAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, codeAttempts: { gt: 0 } }, data: { codeAttempts_update: { dec: 1 } }) }", { id: access.id, v: access.version }));
    throw weakPin("Do not use your birth date. Choose another PIN.");
  }
  const salt = newSalt();
  const hash = await pinHash(pin, salt);
  const session = newSession(access.id, access.version + 1, nowMs);
  // Checked again in the one transaction that uses the code: a second use, a newer code, another person, a transfer or a cancellation all stop it.
  await safely(() => transact(null, {
    variableDefinitions: `$id: UUID!, $v: Int!, $code: String!, $holder: String!, $customer: UUID!, $pin: String!, $salt: String!, $key: Int!, ${session.definitions}`,
    fields: `row: portalFamilyAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, codeHash: { eq: $code }, holderKey: { eq: $holder }, codeUsedAt: { isNull: true }, codeExpiresAt: { gt: $now }, customer: { id: { eq: $customer } }, membership: { customer: { id: { eq: $customer } }, status: { in: ["active", "suspended", "expired"] } } }, data: { codeUsedAt: $now, codeHash: null, pinHash: $pin, pinSalt: $salt, keyVersion: $key, failedAttempts: 0, openedAt: $now, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "CODE_GONE")
      ${session.fields}`,
    variables: { id: access.id, v: access.version, code: access.codeHash, holder: access.holderKey, customer: card.customerId, pin: hash, salt, key: PORTAL_KEY_VERSION, ...session.variables },
    audit: [memberAudit(card, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_OPENED, WHO)],
    markers: { CODE_GONE: codeFailed() },
  }));
  return session.token;
}

/** Signs the second cardholder in with the VIP Number and their own PIN. Returns the session token. */
export async function signInFamily(card: FamilyCard | null, pin: string, nowMs = Date.now()): Promise<string> {
  if (!familyAppOn()) throw signInFailed();
  // Something that cannot be a PIN is refused without using up a try.
  const access = card?.access.pinHash && card.access.pinSalt && /^\d{6}$/.test(pin) ? card.access : null;
  const reserved = await safely(() => reserveTry("failedAttempts", access));
  // The stored PIN is compared only when a try was left; otherwise the same work is done for nothing.
  const right = access && reserved ? sameHash(await pinHash(pin, access.pinSalt!), access.pinHash!) : await dummyPinCheck(pin);
  if (!card || !access || !right) {
    await noteLock("failedAttempts", card, reserved, "Five wrong PINs in a row");
    throw signInFailed();
  }
  const session = newSession(access.id, access.version, nowMs);
  // The version check keeps a sign-in from undoing a new code or a stop that staff gave while the PIN was being checked.
  await safely(() => transact(null, {
    variableDefinitions: `$id: UUID!, $v: Int!, ${session.definitions}`,
    fields: `row: portalFamilyAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v } }, data: { failedAttempts: 0 }) @check(expr: "this == 1", message: "ACCESS_CHANGED")
      ${session.fields}`,
    variables: { id: access.id, v: access.version, ...session.variables },
    audit: [memberAudit(card, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_SIGN_IN, WHO)],
    markers: { ACCESS_CHANGED: signInFailed() },
  }));
  return session.token;
}

/** Ends only this device's session. An unknown token changes nothing. */
export async function signOutFamily(token: string | undefined): Promise<void> {
  if (!token || !familyAppOn()) return;
  await safely(() => dbWrite("mutation($token: String!, $now: Timestamp!) { portalFamilySession_updateMany(where: { tokenHash: { eq: $token }, revokedAt: { isNull: true } }, data: { revokedAt: $now }) }", { token: sessionTokenHash(token), now: nowIso() }));
}
