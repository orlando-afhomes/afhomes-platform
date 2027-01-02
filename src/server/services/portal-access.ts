import "server-only";
import { after } from "next/server";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { APP_CODE_HOURS, appAccessState, appCodeProblem, hasPortalAccess, normalizeCode, normalizeVipNumber, pinProblem, PORTAL_MAX_TRIES, type AppAccessFacts } from "@/modules/customer-portal/access";
import type { AppAccessState, AppCodeResult } from "@/modules/customer-portal/types";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import type { MembershipStatus } from "@/modules/membership/types";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { familyAppOn } from "@/server/auth/family-session";
import { hasActiveRole } from "@/server/auth/guards";
import { PORTAL_MAX_AGE_SECONDS } from "@/server/auth/session-constants";
import { dbRead, dbWrite, listAll, uniqueViolation } from "@/server/db";
import { loadContract, loadMembership } from "@/server/repositories/records";
import { appCodeHash, dummyPinCheck, newAppCode, newSalt, newSessionToken, pinHash, PORTAL_KEY_VERSION, sameHash, sessionTokenHash } from "@/server/security/portal-secret";
import { conflict, newId, notFound, today, transact, type AuditSpec } from "@/server/services/common";

export const iso = (ms: number) => new Date(ms).toISOString();

/** One answer for an unknown number, a wrong or used code, a locked card and a card with no app access, so nobody can test VIP Numbers. */
export const codeFailed = () => new ApiError(401, "code_failed", "The VIP Number or code is not correct, or the code can no longer be used. Ask the office for a new code.");
export const signInFailed = () => new ApiError(401, "sign_in_failed", "The VIP Number or PIN is not correct. If you cannot sign in, ask the office for a new code.");
export const weakPin = (message: string) => new ApiError(422, "weak_pin", message, { pin: message });

/** A database error can repeat the values it was given. Hashes, tokens and salts must not reach the server log. */
export async function safely<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Error && !(error instanceof ApiError)) error.message = error.message.replace(/[0-9a-f]{32,}/gi, "[removed]");
    throw error;
  }
}

// ---------------------------------------------------------------- staff

/** The operation alone can be given to other roles, so the role itself is checked too (member portal design, access rule 1). */
export function canGiveAppCode(actor: Actor): boolean {
  return hasOperationPermission(actor.identity, "membership.app-code")
    && (hasActiveRole(actor, "finance") || hasActiveRole(actor, "admin") || hasActiveRole(actor, "super_admin"));
}

/** The app access of every card in one read, by membership id. */
export async function loadAppAccess(): Promise<Map<string, AppAccessFacts & { customerId: string }>> {
  type Row = Omit<AppAccessFacts, "hasCode" | "hasPin"> & { membership: { id: string }; customer: { id: string }; codeHash: string | null; pinHash: string | null };
  const rows = await listAll<Row>("portalAccesses", "membership { id } customer { id } codeHash codeExpiresAt codeUsedAt codeAttempts pinHash failedAttempts openedAt");
  return new Map(rows.map(({ membership, customer, codeHash, pinHash: pin, ...row }) => [membership.id, { ...row, customerId: customer.id, hasCode: Boolean(codeHash), hasPin: Boolean(pin) }]));
}

/** What staff see of one card. Access given to a former holder, or to a card that ended, counts as none. */
export function appAccessOf(membership: { customerId: string; status: MembershipStatus }, facts: (AppAccessFacts & { customerId: string }) | undefined, nowMs = Date.now()): AppAccessState {
  return appAccessState(facts && facts.customerId === membership.customerId && hasPortalAccess(membership.status) ? facts : null, nowMs);
}

type GivenRow = { id: string; version: number; customer: { id: string } };

/**
 * Gives the holder a new one-time code. It replaces the previous code, turns the PIN off and ends every open session in the same
 * transaction. The caller must never store the answer: the code exists only in this one response.
 */
export async function issueAppCode(actor: Actor, id: string, nowMs = Date.now()): Promise<AppCodeResult> {
  requireOperation(actor, "membership.app-code");
  if (!canGiveAppCode(actor)) throw new ApiError(403, "forbidden", "Only Finance, an Administrator or a Super Administrator can give an app code.");
  requireModuleAction(actor, "membership", "edit");
  const membership = await loadMembership(id);
  if (!membership) throw notFound("Membership");
  const contract = (await loadContract(membership.contractId))?.contract;
  if (!contract || !canSeeContractRecord(actor.identity, contract)) throw notFound("Membership");
  const problem = appCodeProblem({ ...membership, replaced: Boolean(contract.replacedByContractId) }, today());
  if (problem) throw conflict("app_code_not_allowed", problem);

  const { portalAccesses } = await dbRead<{ portalAccesses: GivenRow[] }>(`query($m: UUID!) { portalAccesses(where: { membership: { id: { eq: $m } } }, limit: 1) { id version customer { id } } }`, { m: id });
  const existing = portalAccesses[0];
  const accessId = existing?.id ?? newId();
  const code = newAppCode();
  const expiresAt = iso(nowMs + APP_CODE_HOURS * 3_600_000);
  const given = { customerId: membership.customerId, codeHash: appCodeHash(accessId, code), codeExpiresAt: expiresAt, codeIssuedAt: iso(nowMs), codeIssuedById: actor.userId, keyVersion: PORTAL_KEY_VERSION };
  const newHolder = Boolean(existing && existing.customer.id !== membership.customerId);
  const audit: AuditSpec[] = [{ action: BUSINESS_AUDIT_ACTIONS.MEMBER_APP_CODE_GIVEN, entityType: "membership", entityId: id, details: { module: "membership", displayReference: membership.cardId, newValue: `Valid until ${expiresAt}`, reason: "Valid ID checked in person" } }];
  try {
    await safely(() => (existing
      ? transact(actor, {
        variableDefinitions: "$id: UUID!, $v: Int!, $customer: UUID!, $code: String!, $expires: Timestamp!, $now: Timestamp!, $by: String!, $key: Int!",
        fields: `row: portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v } }, data: { customerId: $customer, codeHash: $code, codeExpiresAt: $expires, codeUsedAt: null, codeAttempts: 0, codeIssuedAt: $now, codeIssuedById: $by, pinHash: null, pinSalt: null, keyVersion: $key, failedAttempts: 0, ${newHolder ? NEW_HOLDER : ""}version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")
          sessions: portalSession_updateMany(where: { access: { id: { eq: $id } }, revokedAt: { isNull: true } }, data: { revokedAt: $now })`,
        variables: { id: accessId, v: existing.version, customer: given.customerId, code: given.codeHash, expires: expiresAt, now: given.codeIssuedAt, by: given.codeIssuedById, key: given.keyVersion },
        audit,
      })
      : transact(actor, { variableDefinitions: "$d: PortalAccess_Data!", fields: "access: portalAccess_insert(data: $d)", variables: { d: { id: accessId, membershipId: id, ...given } }, audit })));
  } catch (error) {
    // Two people gave the first code at the same moment. Only the saved one works.
    if (uniqueViolation(error)) throw conflict("retry", "Another code was made at the same moment. Try again.");
    throw error;
  }
  if (newHolder) await removePhotos(accessId);
  return { code, expiresAt };
}

/** What the former holder left behind on the access row. */
const NEW_HOLDER = "photoFileId: null, photoPath: null, openedAt: null, claimedGifts: null, seenMessages: null, autoClaim: false, ";

async function removePhotos(accessId: string) {
  // Loaded only here, so sign-in never loads the storage client.
  await (await import("@/server/storage")).deletePortalFolder(accessId);
}

/**
 * Card servicing ends the app access inside its own transaction. Needs `$id` (the membership) and `$portalNow` in the caller's
 * definitions. A new holder starts with nothing; a replaced card keeps the member's own picture. The second cardholder's access ends
 * too, but only while that app is on: until then its tables may not be in the database.
 */
export function endPortalFields(newHolder: boolean): string {
  return `portal: portalAccess_updateMany(where: { membership: { id: { eq: $id } } }, data: { codeHash: null, codeExpiresAt: null, codeUsedAt: null, codeAttempts: 0, pinHash: null, pinSalt: null, failedAttempts: 0, ${newHolder ? NEW_HOLDER : ""}version_update: { inc: 1 } })
    portalSessions: portalSession_updateMany(where: { access: { membership: { id: { eq: $id } } }, revokedAt: { isNull: true } }, data: { revokedAt: $portalNow })${familyAppOn() ? END_FAMILY : ""}`;
}

const END_FAMILY = `
    family: portalFamilyAccess_updateMany(where: { membership: { id: { eq: $id } } }, data: { codeHash: null, codeExpiresAt: null, codeUsedAt: null, codeAttempts: 0, pinHash: null, pinSalt: null, failedAttempts: 0, openedAt: null, version_update: { inc: 1 } })
    familySessions: portalFamilySession_updateMany(where: { access: { membership: { id: { eq: $id } } }, revokedAt: { isNull: true } }, data: { revokedAt: $portalNow })`;

/**
 * Deletes the former holder's pictures. Call it after the transfer commits: from then on a picture still being uploaded is refused,
 * so none can stay behind. The transfer is already done, so a failure is only logged.
 */
export async function removeFormerPhotos(membershipId: string): Promise<void> {
  try {
    const { portalAccesses } = await dbRead<{ portalAccesses: Array<{ id: string }> }>(`query($m: UUID!) { portalAccesses(where: { membership: { id: { eq: $m } } }, limit: 1) { id } }`, { m: membershipId });
    if (portalAccesses[0]) await removePhotos(portalAccesses[0].id);
  } catch (error) {
    console.error("[portal] the former holder's pictures were not deleted, membership", membershipId, error instanceof Error ? error.message : "unknown error");
  }
}

// ---------------------------------------------------------------- member

type AccessRow = {
  id: string; version: number; codeHash: string | null; codeExpiresAt: string | null; codeUsedAt: string | null; pinHash: string | null; pinSalt: string | null;
  customer: { id: string; dateOfBirth: string | null; profile: Record<string, unknown> | null };
};
export type PortalCard = { membershipId: string; cardId: string; customerId: string; status: MembershipStatus; access: AccessRow | null };

/** The card a person typed, with its app access; null when no card has this number. */
export async function findPortalCard(typedVipNumber: string): Promise<PortalCard | null> {
  const vipNumber = normalizeVipNumber(typedVipNumber);
  if (!vipNumber) return null;
  const { memberships } = await dbRead<{ memberships: Array<{ id: string; status: MembershipStatus; customer: { id: string }; access: AccessRow | null }> }>(
    `query($c: String!) { memberships(where: { cardId: { eq: $c } }, limit: 1) { id status customer { id }
      access: portalAccess_on_membership { id version codeHash codeExpiresAt codeUsedAt pinHash pinSalt customer { id dateOfBirth profile } } } }`,
    { c: vipNumber },
  );
  const row = memberships[0];
  return row ? { membershipId: row.id, cardId: vipNumber, customerId: row.customer.id, status: row.status, access: row.access } : null;
}

/** The access row, only while it belongs to the present holder of a card that may sign in. */
function usableAccess(card: PortalCard | null): AccessRow | null {
  return card?.access && card.access.customer.id === card.customerId && hasPortalAccess(card.status) ? card.access : null;
}

type Counter = "failedAttempts" | "codeAttempts";

/**
 * Takes one of the five tries BEFORE anything is compared, so parallel guesses cannot all read the same count. False when none is
 * left or staff gave a new code meanwhile. An unknown card runs the same write on a row that does not exist, so it takes as long.
 */
async function reserveTry(counter: Counter, access: { id: string; version: number } | null): Promise<boolean> {
  const { row } = await dbWrite<{ row: number }>(
    `mutation($id: UUID!, $v: Int!) { row: portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, ${counter}: { lt: ${PORTAL_MAX_TRIES} } }, data: { ${counter}_update: { inc: 1 } }) }`,
    { id: access?.id ?? newId(), v: access?.version ?? 0 },
  );
  return row === 1;
}

export const memberAudit = (card: Pick<PortalCard, "membershipId" | "cardId">, action: string, reason?: string): AuditSpec => ({ action, actorClass: "customer", entityType: "membership", entityId: card.membershipId, details: { module: "membership", displayReference: card.cardId, ...(reason ? { reason } : {}) } });

/** Runs `work` once the answer is sent, so its time never shows in the answer. Outside a Next request (tests, scripts) it runs at once. */
export async function afterAnswer(work: () => Promise<void>): Promise<void> {
  const logged = () => safely(work).catch((error: unknown) => console.error("[portal] the lock was not written to the audit history:", error instanceof Error ? error.message : "unknown error"));
  try {
    after(logged);
  } catch {
    await logged();
  }
}

/** After every refusal: records the lock when this was the fifth try. The read runs for unknown cards too, so the time does not tell. */
async function noteLock(counter: Counter, card: PortalCard | null, access: AccessRow | null, reserved: boolean, reason: string): Promise<void> {
  // Its own read: a query inside the counting mutation still sees the count from before it.
  const result = await dbRead<{ portalAccess: Record<Counter, number> | null }>(`query($id: UUID!) { portalAccess(id: $id) { ${counter} } }`, { id: access?.id ?? newId() });
  if (!card || !reserved || (result.portalAccess?.[counter] ?? 0) < PORTAL_MAX_TRIES) return;
  await afterAnswer(() => transact(null, { variableDefinitions: "", fields: "", variables: {}, audit: [memberAudit(card, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_LOCKED, reason)] }));
}

/** A new token for every sign-in; the database keeps only its hash. Old rows of the same card are dropped on the way. */
function newSession(accessId: string, accessVersion: number, nowMs: number) {
  const token = newSessionToken();
  return {
    token,
    definitions: "$session: PortalSession_Data!, $now: Timestamp!",
    fields: "old: portalSession_deleteMany(where: { access: { id: { eq: $id } }, expiresAt: { lt: $now } })\nsession: portalSession_insert(data: $session)",
    variables: { session: { id: newId(), accessId, accessVersion, tokenHash: sessionTokenHash(token), expiresAt: iso(nowMs + PORTAL_MAX_AGE_SECONDS * 1000) }, now: iso(nowMs) },
  };
}

/** Refuses a PIN that is weak on its own. The birth date is checked only after the code proved who is asking. */
export function assertPinFormat(pin: string): void {
  const problem = pinProblem(pin);
  if (problem === "format") throw weakPin("Choose a PIN of 6 digits.");
  if (problem) throw weakPin("This PIN is too easy to guess. Choose another one.");
}

/** Opens the app with the code from staff and the member's new PIN. Returns the session token. */
export async function activatePortal(card: PortalCard | null, typedCode: string, pin: string, nowMs = Date.now()): Promise<string> {
  assertPinFormat(pin);
  const code = normalizeCode(typedCode);
  // Something that cannot be a code is refused without using up a try.
  const access = code ? usableAccess(card) : null;
  const reserved = await safely(() => reserveTry("codeAttempts", access));
  const matches = sameHash(appCodeHash(access?.id ?? "none", code ?? "none"), access?.codeHash ?? "0".repeat(64));
  const open = access?.codeHash && !access.codeUsedAt && access.codeExpiresAt && Date.parse(access.codeExpiresAt) > nowMs;
  if (!card || !access || !reserved || !code || !matches || !open) {
    await noteLock("codeAttempts", card, access, reserved && Boolean(open), "Five wrong tries on the code");
    throw codeFailed();
  }
  const birthDate = access.customer.dateOfBirth ?? access.customer.profile?.dateOfBirth;
  if (pinProblem(pin, typeof birthDate === "string" ? birthDate : null)) {
    // The code was right, so this try is given back.
    await safely(() => dbWrite("mutation($id: UUID!, $v: Int!) { portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, codeAttempts: { gt: 0 } }, data: { codeAttempts_update: { dec: 1 } }) }", { id: access.id, v: access.version }));
    throw weakPin("Do not use your birth date. Choose another PIN.");
  }
  const salt = newSalt();
  const hash = await pinHash(pin, salt);
  const session = newSession(access.id, access.version + 1, nowMs);
  // Everything is checked again here, in the one transaction that uses the code: a second use, a newer code, a transfer or a cancellation all stop it.
  await safely(() => transact(null, {
    variableDefinitions: `$id: UUID!, $v: Int!, $code: String!, $customer: UUID!, $pin: String!, $salt: String!, $key: Int!, ${session.definitions}`,
    fields: `row: portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, codeHash: { eq: $code }, codeUsedAt: { isNull: true }, codeExpiresAt: { gt: $now }, customer: { id: { eq: $customer } }, membership: { customer: { id: { eq: $customer } }, status: { in: ["active", "suspended", "expired"] } } }, data: { codeUsedAt: $now, codeHash: null, pinHash: $pin, pinSalt: $salt, keyVersion: $key, failedAttempts: 0, openedAt: $now, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "CODE_GONE")
      ${session.fields}`,
    variables: { id: access.id, v: access.version, code: access.codeHash, customer: card.customerId, pin: hash, salt, key: PORTAL_KEY_VERSION, ...session.variables },
    audit: [memberAudit(card, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_OPENED)],
    markers: { CODE_GONE: codeFailed() },
  }));
  return session.token;
}

/** Signs a member in with the VIP Number and PIN. Returns the session token. */
export async function signInPortal(card: PortalCard | null, pin: string, nowMs = Date.now()): Promise<string> {
  const usable = usableAccess(card);
  // Something that cannot be a PIN is refused without using up a try.
  const access = usable?.pinHash && usable.pinSalt && /^\d{6}$/.test(pin) ? usable : null;
  const reserved = await safely(() => reserveTry("failedAttempts", access));
  // The stored PIN is compared only when a try was left; otherwise the same work is done for nothing.
  const right = access && reserved ? sameHash(await pinHash(pin, access.pinSalt!), access.pinHash!) : await dummyPinCheck(pin);
  if (!card || !access || !right) {
    await noteLock("failedAttempts", card, access, reserved, "Five wrong PINs in a row");
    throw signInFailed();
  }
  const session = newSession(access.id, access.version, nowMs);
  // The version check keeps a sign-in from undoing a new code that staff gave while the PIN was being checked.
  await safely(() => transact(null, {
    variableDefinitions: `$id: UUID!, $v: Int!, ${session.definitions}`,
    fields: `row: portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v } }, data: { failedAttempts: 0 }) @check(expr: "this == 1", message: "ACCESS_CHANGED")
      ${session.fields}`,
    variables: { id: access.id, v: access.version, ...session.variables },
    audit: [memberAudit(card, BUSINESS_AUDIT_ACTIONS.MEMBER_APP_SIGN_IN)],
    markers: { ACCESS_CHANGED: signInFailed() },
  }));
  return session.token;
}

/** Ends only this device's session. An unknown token changes nothing. */
export async function signOutPortal(token: string | undefined): Promise<void> {
  if (!token) return;
  await safely(() => dbWrite("mutation($token: String!, $now: Timestamp!) { portalSession_updateMany(where: { tokenHash: { eq: $token }, revokedAt: { isNull: true } }, data: { revokedAt: $now }) }", { token: sessionTokenHash(token), now: iso(Date.now()) }));
}
