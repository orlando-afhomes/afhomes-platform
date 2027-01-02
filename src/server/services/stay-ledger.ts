import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { movementOf as bookingMovement } from "@/modules/booking/rules";
import type { MovementRow } from "@/modules/booking/types";
import type { Contract } from "@/modules/contracts/types";
import type { Membership } from "@/modules/membership/types";
import { computePointsLedger, isGiftRelease, isPointsCredit, trancheAvailable } from "@/modules/stay-points/engine";
import { addMovements } from "@/modules/stay-points/movement";
import type { GiftLedgerEntry, PointsLedger, PointsMovement, PointsTerms, ResortSpend, SpendRefund, StayPointsState, WaiverRequest } from "@/modules/stay-points/types";
import { addYearsToDate } from "@/shared/lib/dates";
import type { Actor } from "@/server/auth/actor";
import { uniqueViolation } from "@/server/db";
import { loadContract, loadLedgerEntries, loadMembershipSpends, loadMovements, loadWaiversOfMembership } from "@/server/repositories/records";
import { withDeemedClaim } from "@/server/services/card-claim";
import { today, transact, type AuditSpec } from "@/server/services/common";
import { withLateHold } from "@/server/services/late-hold";
import { movementWith, vipWorkMovement, type EndedDesk } from "@/server/services/vip-work/movement";

export function termsOf(membership: Membership, contract: Contract): PointsTerms | null {
  if (!membership.cardId || !membership.cardClaimDate || !membership.validityEndDate || !membership.fullSettlementDate) return null;
  if (!contract.benefits?.earningCycles) return null;
  const review = membership.lateReview;
  // Gifts that came due during the hold are given from the date it was cleared.
  const restored = [membership.restoredFromHoldOn, review?.status === "cleared" ? review.date : null].filter((date): date is string => Boolean(date)).sort().at(-1);
  return {
    membershipId: membership.id, vipNumber: membership.cardId,
    fullSettlementDate: membership.fullSettlementDate, claimDate: membership.cardClaimDate,
    validityEndDate: membership.validityEndDate, financialHold: membership.financialHold,
    ...(restored ? { restoredFromHoldOn: restored } : {}),
    ...(review?.status === "held" || review?.status === "lost" ? { lateHold: review.status } : {}),
    mayRelease: membership.status === "active",
    benefits: {
      earningCycles: contract.benefits.earningCycles,
      minSpendPerCycleCentavos: contract.benefits.minSpendPerCycleCentavos,
      weekdayPointsPerCycle: contract.benefits.weekdayPointsPerCycle,
      weekendPointsPerCycle: contract.benefits.weekendPointsPerCycle,
    },
  };
}

/** `movements` are the member's own bookings; `movement` is what hotel stays and counter slips use. Both are always counted. */
export type LedgerFacts = { persisted: readonly GiftLedgerEntry[]; movements: readonly MovementRow[]; movement: PointsMovement; spends: readonly ResortSpend[]; refunds: SpendRefund[]; waivers: WaiverRequest[] };

/**
 * The ledger from records already loaded. It writes nothing; staff and member numbers both come from here.
 * `firstStayOn` is the check-in day of the first stay with points, which sets the Points Activation Date (doc 10 section 11).
 */
export function computeLedger(membership: Membership, contract: Contract, facts: LedgerFacts, asOf: string, firstStayOn?: string): PointsLedger | null {
  const terms = termsOf(membership, contract);
  if (!terms) return null;
  // The engine adds to these lists while it computes, so it gets its own copies.
  const state: StayPointsState = {
    ledger: [...facts.persisted], refunds: facts.refunds, waivers: facts.waivers,
    deemedPads: membership.deemedPadDate ? { [membership.id]: membership.deemedPadDate } : {},
    transferDates: membership.transferDate ? { [membership.id]: membership.transferDate } : {},
  };
  return computePointsLedger(terms, facts.spends, state, asOf, firstStayOn, addMovements(bookingMovement(facts.movements, asOf), facts.movement));
}

/**
 * The Annual Welcome Gift ledger: the insert-only entries already written plus the entries the
 * computation surfaces now. New releases, waiver releases, transfer closures and expiry forfeits
 * are persisted once (the composite key makes a parallel write idempotent), and the deemed Points
 * Activation Date is recorded the first time it occurs (doc 09 §8.5, §15.2).
 * `releasedBefore` records only gifts of an earlier date; the others are left for the next read.
 */
export async function ledgerOf(actor: Actor | null, membership: Membership, contract: Contract, asOf = today(), releasedBefore?: string): Promise<PointsLedger | null> {
  membership = await withLateHold(actor, await withDeemedClaim(actor, membership), contract);
  if (!termsOf(membership, contract)) return null;
  const [persisted, movements, movement, { spends, refunds }, waivers] = await Promise.all([
    loadLedgerEntries(membership.id), loadMovements(membership.id), vipWorkMovement(membership.id), loadMembershipSpends(membership.id), loadWaiversOfMembership(membership.id),
  ]);
  const ledger = computeLedger(membership, contract, { persisted, movements, movement, spends, refunds, waivers }, asOf);
  if (ledger) await persistEntries(actor, membership, ledger, persisted, releasedBefore);
  return ledger;
}

/** The entries the computation surfaced that the database does not hold yet, one per gift year, bucket and type. */
export function unsavedEntries(ledger: PointsLedger, persisted: readonly GiftLedgerEntry[]): GiftLedgerEntry[] {
  const known = new Set(persisted.map((entry) => `${entry.tranche}:${entry.bucket}:${entry.type}`));
  return ledger.entries.filter((entry) => !known.has(`${entry.tranche}:${entry.bucket}:${entry.type}`));
}

/** The database writes and audit rows that save these entries. */
export function entryWrites(membership: Membership, entries: readonly GiftLedgerEntry[]) {
  const definitions: string[] = [];
  const fields: string[] = [];
  const variables: Record<string, unknown> = {};
  const audits: AuditSpec[] = [];
  entries.forEach((entry, index) => {
    const alias = `le${index}`;
    definitions.push(`$${alias}: StayPointsLedgerEntry_Data!`);
    variables[alias] = {
      membershipId: membership.id, tranche: entry.tranche, bucket: entry.bucket, type: entry.type,
      points: entry.points, date: entry.date, reference: entry.reference ?? null,
      actorId: entry.actorId === "system" ? undefined : entry.actorId,
    };
    fields.push(`${alias}: stayPointsLedgerEntry_insert(data: $${alias})`);
    audits.push({
      action: entry.type === "expiry" ? BUSINESS_AUDIT_ACTIONS.STAY_POINTS_EXPIRED
        : entry.type === "transfer" ? BUSINESS_AUDIT_ACTIONS.STAY_POINTS_TRANSFERRED
          : BUSINESS_AUDIT_ACTIONS.STAY_POINTS_RELEASED,
      entityType: "membership", entityId: membership.id,
      details: { module: "stay-points", displayReference: membership.cardId, newValue: JSON.stringify({ tranche: entry.tranche, bucket: entry.bucket, points: entry.points, businessDate: entry.date }) },
    });
  });
  return { definitions, fields, variables, audits };
}

async function persistEntries(actor: Actor | null, membership: Membership, ledger: PointsLedger, persisted: GiftLedgerEntry[], releasedBefore?: string): Promise<void> {
  const fresh = unsavedEntries(ledger, persisted).filter((entry) => !(releasedBefore && isGiftRelease(entry) && entry.date >= releasedBefore));
  const deemed = membership.cardClaimDate ? addYearsToDate(membership.cardClaimDate, 2) : null;
  const recordPad = Boolean(ledger.padDate && !membership.deemedPadDate && deemed && ledger.padDate === deemed);
  if (!fresh.length && !recordPad) return;
  const { definitions, fields, variables, audits } = entryWrites(membership, fresh);
  if (recordPad && ledger.padDate) {
    definitions.push("$padId: UUID!", "$pad: Date!");
    variables["padId"] = membership.id;
    variables["pad"] = ledger.padDate;
    fields.push("pad: membership_updateMany(where: { id: { eq: $padId }, deemedPadDate: { isNull: true } }, data: { deemedPadDate: $pad })");
    audits.push({ action: BUSINESS_AUDIT_ACTIONS.POINTS_ACTIVATION_DEEMED, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: ledger.padDate } });
  }
  try {
    await transact(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: audits });
  } catch (error) {
    // A parallel read persisted the same entry first; the composite key keeps the ledger single-entry.
    if (!uniqueViolation(error)) throw error;
  }
}

/**
/**
 * Holds every unused point of a card that is being upgraded (doc 09, 2026-12-27). Returns the transaction
 * parts so they commit with the change that replaces the card. `bookings` are the card's booking movements as they
 * will be once that change is saved, when it also ends bookings.
 */
export async function upgradeHoldFx(actor: Actor, membership: Membership, contract: Contract, date: string, reference: string, bookings?: readonly MovementRow[], endedDesk?: EndedDesk) {
  const ledger = membership.cardId ? await ledgerOf(actor, membership, contract, date) : null;
  const entries = ledger ? transferClosure(ledger, membership, date, reference, actor.userId, await movementWith(membership.id, bookings ?? await loadMovements(membership.id), date, endedDesk)) : [];
  return {
    definitions: entries.map((_, index) => `$held${index}: StayPointsLedgerEntry_Data!`),
    fields: entries.map((_, index) => `held${index}: stayPointsLedgerEntry_insert(data: $held${index})`),
    variables: Object.fromEntries(entries.map((entry, index) => [`held${index}`, { membershipId: membership.id, tranche: entry.tranche, bucket: entry.bucket, type: "held", points: entry.points, date, reference, actorId: actor.userId }])),
    audits: entries.map((entry): AuditSpec => ({ action: BUSINESS_AUDIT_ACTIONS.STAY_POINTS_HELD, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: JSON.stringify({ tranche: entry.tranche, bucket: entry.bucket, points: entry.points }), reason: reference } })),
  };
}

/**
 * Points that come back to a card after its level change, from a guest who was already checked in, join the points held for the
 * new card (doc 09, 2026-12-27). Without this they would stay on a card nobody can use. Null for every other card.
 */
export async function holdReturned(actor: Actor | null, membership: Membership, returned: readonly { tranche: number; bucket: "weekday" | "weekend"; points: number }[], reference: string) {
  if (membership.status !== "cancelled" || !returned.length) return null;
  if (!(await loadContract(membership.contractId))?.contract.replacedByContractId) return null;
  const held = new Set((await loadLedgerEntries(membership.id)).filter((entry) => entry.type === "held").map((entry) => `${entry.tranche}:${entry.bucket}`));
  const sums = new Map<string, { tranche: number; bucket: "weekday" | "weekend"; points: number }>();
  for (const { tranche, bucket, points } of returned) sums.set(`${tranche}:${bucket}`, { tranche, bucket, points: points + (sums.get(`${tranche}:${bucket}`)?.points ?? 0) });
  const definitions: string[] = [];
  const fields: string[] = [];
  const variables: Record<string, unknown> = {};
  const audits: AuditSpec[] = [];
  [...sums].forEach(([key, part], index) => {
    const name = `held${index}`;
    // The database keeps one held row for each gift year and kind of point.
    if (held.has(key)) {
      definitions.push(`$${name}Card: UUID!, $${name}Year: Int!, $${name}Kind: String!, $${name}: Int!`);
      fields.push(`${name}: stayPointsLedgerEntry_updateMany(where: { membership: { id: { eq: $${name}Card } }, tranche: { eq: $${name}Year }, bucket: { eq: $${name}Kind }, type: { eq: "held" } }, data: { points_update: { inc: $${name} } }) @check(expr: "this == 1", message: "STALE_ROW")`);
      Object.assign(variables, { [`${name}Card`]: membership.id, [`${name}Year`]: part.tranche, [`${name}Kind`]: part.bucket, [name]: part.points });
    } else {
      definitions.push(`$${name}: StayPointsLedgerEntry_Data!`);
      fields.push(`${name}: stayPointsLedgerEntry_insert(data: $${name})`);
      variables[name] = { membershipId: membership.id, ...part, type: "held", date: today(), reference, actorId: actor?.userId };
    }
    audits.push({ action: BUSINESS_AUDIT_ACTIONS.STAY_POINTS_HELD, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: JSON.stringify(part), reason: reference } });
  });
  return { definition: definitions.join(", "), field: fields.join("\n"), variables, audits };
}

/**
 * The transfer closure entries for unused released points (doc 09 §18, invariant 14). Points kept for a stay or already used are
 * not unused. Carried points and a gift of the same year number close as one entry, as the database keeps one.
 */
export function transferClosure(ledger: PointsLedger, membership: Membership, date: string, reference: string, actorId: string, movement: PointsMovement): GiftLedgerEntry[] {
  const closures = new Map<string, GiftLedgerEntry>();
  for (const entry of ledger.entries.filter(isPointsCredit)) {
    const points = trancheAvailable(entry, ledger.entries, movement);
    if (points <= 0 || entry.membershipId !== membership.id) continue;
    const key = `${entry.tranche}:${entry.bucket}`;
    closures.set(key, { ...entry, type: "transfer", points: points + (closures.get(key)?.points ?? 0), date, reference, actorId });
  }
  return [...closures.values()];
}
