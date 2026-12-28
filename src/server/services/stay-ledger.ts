import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import type { Membership } from "@/modules/membership/types";
import { computePointsLedger, isGiftRelease, isPointsCredit, trancheAvailable } from "@/modules/stay-points/engine";
import type { GiftLedgerEntry, PointsLedger, PointsMovement, PointsTerms, ResortSpend, SpendRefund, StayPointsState, WaiverRequest } from "@/modules/stay-points/types";
import { addYearsToDate } from "@/shared/lib/dates";
import type { Actor } from "@/server/auth/actor";
import { uniqueViolation } from "@/server/db";
import { loadLedgerEntries, loadMembershipSpends, loadWaiversOfMembership } from "@/server/repositories/records";
import { withDeemedClaim } from "@/server/services/card-claim";
import { today, transact, type AuditSpec } from "@/server/services/common";
import { withLateHold } from "@/server/services/late-hold";
import { movementOf } from "@/server/services/vip-work/movement";

const NO_MOVEMENT: PointsMovement = { reserved: {}, redeemed: {}, forfeited: {} };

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

export type LedgerFacts = { persisted: readonly GiftLedgerEntry[]; spends: readonly ResortSpend[]; refunds: SpendRefund[]; waivers: WaiverRequest[]; movement?: PointsMovement };

/** The ledger from records already loaded. It writes nothing; staff and member numbers both come from here. */
export function computeLedger(membership: Membership, contract: Contract, facts: LedgerFacts, asOf: string): PointsLedger | null {
  const terms = termsOf(membership, contract);
  if (!terms) return null;
  // The engine adds to these lists while it computes, so it gets its own copies.
  const state: StayPointsState = {
    ledger: [...facts.persisted], refunds: facts.refunds, waivers: facts.waivers,
    deemedPads: membership.deemedPadDate ? { [membership.id]: membership.deemedPadDate } : {},
    transferDates: membership.transferDate ? { [membership.id]: membership.transferDate } : {},
  };
  return computePointsLedger(terms, facts.spends, state, asOf, undefined, facts.movement ?? NO_MOVEMENT);
}

/**
 * The Annual Welcome Gift ledger: the insert-only entries already written plus the entries the
 * computation surfaces now. New releases, waiver releases, transfer closures and expiry forfeits
 * are persisted once (the composite key makes a parallel write idempotent), and the deemed Points
 * Activation Date is recorded the first time it occurs (doc 09 §8.5, §15.2).
 * `releasedBefore` records only gifts of an earlier date; the others are left for the next read.
 */
export async function ledgerOf(actor: Actor, membership: Membership, contract: Contract, asOf = today(), releasedBefore?: string): Promise<PointsLedger | null> {
  membership = await withLateHold(actor, await withDeemedClaim(actor, membership), contract);
  if (!termsOf(membership, contract)) return null;
  const [persisted, { spends, refunds }, waivers, movement] = await Promise.all([
    loadLedgerEntries(membership.id), loadMembershipSpends(membership.id), loadWaiversOfMembership(membership.id), movementOf(membership.id),
  ]);
  const ledger = computeLedger(membership, contract, { persisted, spends, refunds, waivers, movement }, asOf);
  if (ledger) await persistEntries(actor, membership, ledger, persisted, releasedBefore);
  return ledger;
}

async function persistEntries(actor: Actor, membership: Membership, ledger: PointsLedger, persisted: GiftLedgerEntry[], releasedBefore?: string): Promise<void> {
  const known = new Set(persisted.map((entry) => `${entry.tranche}:${entry.bucket}:${entry.type}`));
  const fresh = ledger.entries.filter((entry) => !known.has(`${entry.tranche}:${entry.bucket}:${entry.type}`) && !(releasedBefore && isGiftRelease(entry) && entry.date >= releasedBefore));
  const deemed = membership.cardClaimDate ? addYearsToDate(membership.cardClaimDate, 2) : null;
  const recordPad = Boolean(ledger.padDate && !membership.deemedPadDate && deemed && ledger.padDate === deemed);
  if (!fresh.length && !recordPad) return;
  const definitions: string[] = [];
  const fields: string[] = [];
  const variables: Record<string, unknown> = {};
  const audits: AuditSpec[] = [];
  fresh.forEach((entry, index) => {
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
 * Holds every unused point of a card that is being upgraded (doc 09, 2026-12-27). Returns the transaction
 * parts so they commit with the change that replaces the card.
 */
export async function upgradeHoldFx(actor: Actor, membership: Membership, contract: Contract, date: string, reference: string) {
  const ledger = membership.cardId ? await ledgerOf(actor, membership, contract, date) : null;
  const grouped = new Map<string, GiftLedgerEntry>();
  for (const entry of ledger ? transferClosure(ledger, membership, date, reference, actor.userId, await movementOf(membership.id)) : []) {
    const key = `${entry.tranche}:${entry.bucket}`;
    grouped.set(key, { ...entry, type: "held", points: (grouped.get(key)?.points ?? 0) + entry.points });
  }
  const entries = [...grouped.values()];
  return {
    definitions: entries.map((_, index) => `$held${index}: StayPointsLedgerEntry_Data!`),
    fields: entries.map((_, index) => `held${index}: stayPointsLedgerEntry_insert(data: $held${index})`),
    variables: Object.fromEntries(entries.map((entry, index) => [`held${index}`, { membershipId: membership.id, tranche: entry.tranche, bucket: entry.bucket, type: "held", points: entry.points, date, reference, actorId: actor.userId }])),
    audits: entries.map((entry): AuditSpec => ({ action: BUSINESS_AUDIT_ACTIONS.STAY_POINTS_HELD, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: JSON.stringify({ tranche: entry.tranche, bucket: entry.bucket, points: entry.points }), reason: reference } })),
  };
}

/** The transfer closure entries for unused released points (doc 09 §18, invariant 14). */
export function transferClosure(ledger: PointsLedger, membership: Membership, date: string, reference: string, actorId: string, movement: PointsMovement): GiftLedgerEntry[] {
  return ledger.entries.filter(isPointsCredit).flatMap((entry) => {
    const points = trancheAvailable(entry, ledger.entries, movement);
    return points > 0 ? [{ ...entry, type: "transfer" as const, points, date, reference, actorId }] : [];
  }).filter((entry) => entry.membershipId === membership.id);
}
