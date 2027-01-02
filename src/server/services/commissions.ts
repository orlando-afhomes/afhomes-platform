import "server-only";
import type { CommissionView } from "@/data/contracts/commission-repository";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type {
  Commission, CommissionClawback, CommissionClawbackTrigger, CommissionPayoutList, CommissionProduct,
  CommissionRatePairEditInput, CommissionRatePairRemoveInput, CommissionRatePeriod, CommissionRatePeriodCreateInput, CommissionRatePeriodEditInput, CommissionRatePeriodInput,
  CommissionRateSetting, CommissionStage, FrozenCommissionRate,
} from "@/modules/commissions/types";
import { PAYOUT_METHODS } from "@/modules/commissions/types";
import { commissionRateSummary, ratePeriodProblem, ratePeriodStatus, resolveIssuanceCommissionRates } from "@/modules/commissions/rate-schedule";
import type { Designation } from "@/modules/organization/types";
import { getCurrentAccreditationRecord, getSellerStanding } from "@/modules/accreditation/eligibility";
import { clawbackBalance, clawbackOffsetEligible, commissionRateProblem, commissionStageAmount, commissionStageAmounts, meetsPayoutRelease, payoutReleaseDateFor, planClawbackOffsets } from "@/modules/commissions/rules";
import { approvedIds, OFFSET_PREFIX, OFFSET_REVERSED_PREFIX, offsetTaken, paybackStillPlanned, stillPayable } from "@/modules/commissions/payout-net";
import { calculateAllowances, SHIPPED_ALLOWANCE_TERMS, type AllowanceReview, type AllowanceReviewInput } from "@/modules/commissions/allowances";
import { assembleAllowanceInputs as assembleInputs } from "@/modules/commissions/allowance-assembly";
import { mayViewCommissionPayout } from "@/modules/commissions/payout-access";
import { buildVipNumber, nextVipSequence, vipMonthPrefix } from "@/modules/membership/rules";
import { carriedCentavosOf, igpStageKey } from "@/modules/igp/commissions";
import { igpMilestones, igpReceiptPayment } from "@/modules/igp/rules";
import type { IgpReceipt, IgpSale } from "@/modules/igp/types";
import { VIP_CLOSED_DEAL_THRESHOLD_BP } from "@/modules/sales/rules";
import type { Contract } from "@/modules/contracts/types";
import type { Payment } from "@/modules/finance/types";
import { meetsRequiredInitial, totalVerifiedCentavos } from "@/modules/finance/rules";
import { firstOpenDate, type ClosedMonth } from "@/modules/finance/month-close";
import { collectionState } from "@/modules/finance/application/collection-state";
import type { Sale } from "@/modules/sales/types";
import type { SeatVacancy } from "@/modules/sales-network/vacancy";
import { parseManilaDateOnly } from "@/shared/lib/dates";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { requireModule, requireModuleAction, requireOperation, visibleMemberIdsFor } from "@/server/auth/authorize";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { activeRoles } from "@/modules/identity/active-roles";
import { dbRead, dbWrite, failedCheck, listAll, uniqueViolation } from "@/server/db";
import { centavosToInt64, int64ToCentavos } from "@/server/money";
import {
  commissionColumns, loadAllowanceReviews, loadClawback, loadClawbacksOfMember, loadCommission, loadCommissionPayoutEvidence, loadCommissionPayoutList,
  loadCommissionPayoutLists, loadCommissionRatePeriods, loadCommissionRateSettings, loadCommissions, loadCommissionsOfSale, loadCommissionClawbacks,
  contractColumns, loadContract, loadCustomer, loadMemberDesignations, loadMembersFull, loadPaymentsOfContract, loadSale, loadSaleForContract, normalizeId,
  type ContractRow,
} from "@/server/repositories/records";
import { loadAccreditations } from "@/server/repositories/sales-network";
import type { AuditSpec } from "@/server/services/common";
import { conflict, invalid, newId, notFound, nowIso, today, transact, versionedUpdate } from "@/server/services/common";

type Ref = { id: string } | null;

// ---------------------------------------------------------------- shared effect plumbing
/**
 * Commission effects join the caller's own transaction (one business change, one transaction):
 * each helper appends mutation fields, variables and audit rows to this context.
 */
export type CommissionEffects = { definitions: string[]; fields: string[]; variables: Record<string, unknown>; audits: AuditSpec[] };

export function commissionEffects(): CommissionEffects {
  return { definitions: [], fields: [], variables: {}, audits: [] };
}

/** Pre-read commission state for one sale: its rows, their clawbacks, the closed months and member names. */
export type CommissionState = {
  commissions: Commission[];
  clawbacks: CommissionClawback[];
  closedMonths: string[];
  members: Map<string, { displayName: string; designation: string; clawbackAddendumSignedDate: string | null }>;
  payoutOffsets?: PayoutOffsets;
};

/** `earlierSaleIds` adds the rows of the property (IGP) numbers this sale replaced. */
export async function loadSaleCommissionState(saleId: string, earlierSaleIds: readonly string[] = []): Promise<CommissionState> {
  const [ofSales, closed, members] = await Promise.all([Promise.all([saleId, ...earlierSaleIds].map((id) => loadCommissionsOfSale(id))), listAll<{ month: string }>("closedMonths", "month"), loadMembersFull()]);
  const commissions = ofSales.flat();
  const commissionIds = new Set(commissions.map((row) => row.id));
  const clawbacks = commissionIds.size ? (await loadCommissionClawbacks()).filter((row) => commissionIds.has(row.commissionId)) : [];
  return {
    commissions,
    clawbacks,
    closedMonths: closed.map((row) => row.month),
    members: new Map(members.map((member) => [member.id, { displayName: member.displayName, designation: member.designation, clawbackAddendumSignedDate: member.clawbackAddendumSignedDate ?? null }])),
    payoutOffsets: await loadPayoutOffsets(commissions),
  };
}

/** The approved payout lists that took a payback out of the given commissions, with every commission and payback on them. */
type PayoutOffsets = { lists: CommissionPayoutList[]; commissions: Commission[]; clawbacks: CommissionClawback[]; signedDates: Map<string, string | null> };

async function loadPayoutOffsets(own: readonly Commission[]): Promise<PayoutOffsets | undefined> {
  const unpaid = new Set(own.filter((item) => (item.approvedAt || item.approvedBy) && (item.status === "approved" || item.status === "on_hold")).map((item) => item.id));
  if (!unpaid.size) return undefined;
  const lists = (await loadCommissionPayoutLists()).filter((list) => list.approvedAt && list.offsets?.length && approvedIds(list).some((id) => unpaid.has(id)));
  if (!lists.length) return undefined;
  const [all, clawbacks, members] = await Promise.all([loadCommissions(), loadCommissionClawbacks(), loadMembersFull()]);
  return {
    lists, clawbacks,
    // The caller's own objects, so a status it changes is seen here.
    commissions: all.map((item) => own.find(({ id }) => id === item.id) ?? item),
    signedDates: new Map(members.map((member) => [member.id, member.designation === "OST" ? null : member.clawbackAddendumSignedDate ?? null])),
  };
}

/**
 * Doc 08 section 14.5: a payback taken out of an approved payout list is recovered only while that list still pays enough to
 * cover it. When a listed commission is held, cancelled or has its payout voided, the part no longer covered opens again; when it
 * is restored, that part is taken out again. Each change is a new dated entry, and the saved list stays as approved.
 */
function settlePayoutOffsetsFx(effects: CommissionEffects, actor: Actor, context: PayoutOffsets | undefined, changed: readonly Commission[]): void {
  for (const list of context?.lists ?? []) {
    const listed = new Set(approvedIds(list));
    for (const memberId of new Set(changed.filter((item) => listed.has(item.id)).map((item) => item.recipientMemberId))) {
      const payable = context!.commissions.reduce((sum, item) =>
        item.recipientMemberId === memberId && listed.has(item.id) && stillPayable(item) ? sum + item.amountCentavos : sum, 0);
      const rows = (list.offsets ?? []).filter((item) => item.recipientMemberId === memberId).flatMap((item) => {
        const clawback = context!.clawbacks.find(({ id }) => id === item.clawbackId);
        return clawback ? [{ clawback, planned: item.amountCentavos, taken: offsetTaken(clawback, list.id) }] : [];
      });
      let room = payable - rows.reduce((sum, row) => sum + row.taken, 0);
      const reopening = room < 0;
      // The oldest payback is taken first, so the newest opens first.
      for (const { clawback, planned, taken } of reopening ? [...rows].reverse() : rows) {
        // A written-off or reinstated payback is settled; its balance never opens again.
        if (clawback.writeOff || clawback.refundDueCentavos !== undefined) continue;
        const change = reopening ? Math.max(room, -taken)
          : clawbackOffsetEligible(clawback, context!.signedDates.get(memberId)) ? Math.min(room, planned - taken, clawbackBalance(clawback)) : 0;
        if (change) {
          const reference = `${change < 0 ? OFFSET_REVERSED_PREFIX : OFFSET_PREFIX}${list.id}:${clawback.id}`;
          room -= change;
          clawback.recoveries = [...clawback.recoveries, { date: today(), actorId: actor.userId, amountCentavos: change, reference }];
          effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CLAWBACK_OFFSET, entityType: "commission", entityId: clawback.commissionId, details: { module: "commissions", newValue: String(change), reason: reference, relatedRecordIds: [clawback.saleId, clawback.id] } });
        }
        // Saved even when unchanged: the version check makes two simultaneous holds on one list take turns.
        const alias = `lo${clawback.id.replaceAll("-", "")}`;
        if (!(`${alias}Id` in effects.variables)) {
          effects.definitions.push(`$${alias}Id: UUID!`, `$${alias}V: Int!`, `$${alias}R: Any!`);
          effects.variables[`${alias}Id`] = clawback.id;
          effects.variables[`${alias}V`] = clawback.version ?? 0;
          effects.fields.push(versionedUpdate("commissionClawback", alias, `${alias}Id`, `${alias}V`, `recoveries: $${alias}R`));
        }
        effects.variables[`${alias}R`] = clawback.recoveries;
      }
    }
  }
}

const eventOf = (commission: Commission, actorId: string, event: string, note: string | null = null, more: { reissued?: true } = {}) => [
  ...(commission.history ?? []),
  { at: nowIso(), actorId, event, note, ...more },
];

function commissionInsertData(commission: Commission): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(commissionColumns(commission))) {
    if (value !== undefined && value !== null && value !== "") data[key] = value;
  }
  return data;
}

const UPDATE_FIELD_TYPES: Record<string, string> = {
  status: "String!", releaseDate: "Date", holdReason: "String", holdTrigger: "String", releaseRestorable: "Boolean!",
  amountCentavos: "Int64!", percentBp: "Int!", approvedById: "UUID", approvedAt: "Timestamp!",
};

/** One guarded commission update: the write commits only while the row still holds the status that was read. */
function commissionUpdate(id: string, alias: string, readStatus: Commission["status"], data: Record<string, unknown>, effects: CommissionEffects, check?: string): void {
  effects.definitions.push(`$${alias}Id: UUID!`);
  effects.variables[`${alias}Id`] = id;
  const assignments = Object.entries(data).map(([key, value]) => {
    const type = UPDATE_FIELD_TYPES[key];
    if (!type) throw new Error(`No GraphQL type mapped for commission field ${key}.`);
    // Data Connect rejects variable names with underscores, so the field name is camel-cased onto the alias.
    const name = `${alias}${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    effects.definitions.push(`$${name}: ${type}`);
    effects.variables[name] = value;
    return `${key}: $${name}`;
  }).join(", ");
  effects.fields.push(`${alias}: commission_updateMany(where: { id: { eq: $${alias}Id }, status: { eq: "${readStatus}" } }, data: { ${assignments} })${check ? ` @check(expr: "this == 1", message: "${check}")` : ""}`);
}

function appendHistoryFx(id: string, alias: string, history: Commission["history"], effects: CommissionEffects): void {
  effects.definitions.push(`$${alias}Id: UUID!`, `$${alias}H: Any!`);
  effects.variables[`${alias}Id`] = id;
  effects.variables[`${alias}H`] = history;
  effects.fields.push(`${alias}h: commission_updateMany(where: { id: { eq: $${alias}Id } }, data: { history: $${alias}H })`);
}

/** Creates or restores one commission row per frozen rate and stage (doc 08 sections 8 and 13). */
export function releaseCommissionsFx(
  effects: CommissionEffects, actor: Actor, state: CommissionState,
  input: {
    saleId: string; contractId: string; product: CommissionProduct; valueCentavos: number; rates: readonly FrozenCommissionRate[]; stage1Date: string | null; fullPaymentDate: string | null;
    /** Property (IGP) only: the exact commissions to create, each with the part already paid on the old number. Nothing else is created or restored. */
    carried?: ReadonlyMap<string, number>;
  },
): void {
  const releases = input.rates.flatMap((rate) =>
    commissionStageAmounts(input.valueCentavos, rate.rateBp, input.product).map((amount) => ({ ...rate, ...amount })));
  const restored: Commission[] = [];
  let index = 0;
  for (const stageRelease of releases) {
    const carriedCentavos = input.carried?.get(igpStageKey(stageRelease.role, stageRelease.memberId, stageRelease.stage));
    if (input.carried && carriedCentavos === undefined) continue;
    const release = { ...stageRelease, amountCentavos: stageRelease.amountCentavos - (carriedCentavos ?? 0) };
    const date = release.stage === "stage1" ? input.stage1Date : input.fullPaymentDate;
    if (!date || release.amountCentavos === 0) continue;
    const sameStage = state.commissions.filter((item) => item.saleId === input.saleId && item.recipientMemberId === release.memberId && item.role === release.role && item.stage === release.stage);
    // After a reinstatement the stage has its old row and the one released again: the newer one decides, or each receipt would release it once more.
    const existing = sameStage.find((item) => !item.rereleaseAfter) ?? sameStage[0];
    index += 1;
    if (existing && !existing.rereleaseAfter) {
      if (existing.status === "on_hold" && !existing.payout && (existing.releaseRestorable || existing.holdTrigger === "returned_cheque" || existing.holdTrigger === "default")) {
        const status: Commission["status"] = existing.approvedAt || existing.approvedBy ? "approved" : "released";
        const restoredDate = status === "released" && existing.releaseDate && state.closedMonths.some((month) => month === existing.releaseDate?.slice(0, 7))
          ? firstOpenDate(state.closedMonths.map((month) => ({ month })), date) : existing.releaseDate ?? null;
        const alias = `cr${index}`;
        commissionUpdate(existing.id, alias, "on_hold", {
          status, holdReason: null, holdTrigger: null, releaseRestorable: false,
          ...(restoredDate && restoredDate !== existing.releaseDate ? { releaseDate: restoredDate } : {}),
        }, effects);
        appendHistoryFx(existing.id, `${alias}r`, eventOf(existing, actor.userId, "COMMISSION_RESTORED"), effects);
        effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RESTORED, entityType: "commission", entityId: existing.id, details: { module: "commissions", previousValue: "on_hold", newValue: status, relatedRecordIds: [input.saleId] } });
        // Later passes in the same transaction must see the row as restored, not re-emit it.
        existing.status = status;
        existing.holdTrigger = undefined;
        existing.holdReason = null;
        existing.releaseRestorable = undefined;
        if (restoredDate) existing.releaseDate = restoredDate;
        restored.push(existing);
      }
      continue;
    }
    const member = state.members.get(release.memberId);
    const commission: Commission = {
      id: newId(), saleId: input.saleId, contractId: input.contractId, recipientMemberId: release.memberId,
      recipientName: member?.displayName ?? release.memberId, recipientDesignation: member?.designation ?? "",
      basisCentavos: input.valueCentavos, percentBp: release.rateBp, rateEffectiveFrom: release.effectiveFrom, rateSource: release.source, rateIssuedOn: release.issuedOn, amountCentavos: release.amountCentavos,
      product: input.product, role: release.role, stage: release.stage,
      releaseDate: existing?.rereleaseAfter ? firstOpenDate(state.closedMonths.map((month) => ({ month })), existing.rereleaseAfter > date ? existing.rereleaseAfter : date) : date,
      status: "released", approvedBy: "", approvedAt: "", holdReason: null, payout: null,
      history: [{
        at: nowIso(), actorId: actor.userId, event: "COMMISSION_RELEASED", note: null,
        ...(release.source === "schedule" && release.effectiveUntil !== undefined
          ? { rateEffectiveUntil: release.effectiveUntil } : {}),
        ...(carriedCentavos ? { carriedCentavos } : {}),
      }],
    };
    const alias = `ci${index}`;
    effects.definitions.push(`$${alias}: Commission_Data!`);
    effects.variables[alias] = commissionInsertData(commission);
    effects.fields.push(`${alias}i: commission_insert(data: $${alias})`);
    effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RELEASED, entityType: "commission", entityId: commission.id, details: { module: "commissions", newValue: String(release.amountCentavos), relatedRecordIds: [input.saleId] } });
    // Later passes in the same transaction must see the new row instead of creating it twice.
    state.commissions.push(commission);
  }
  settlePayoutOffsetsFx(effects, actor, state.payoutOffsets, restored);
}

/** Holds unpaid commission on a sale event and raises clawbacks for paid stages (doc 08 sections 13 and 14). */
export function applyCommissionTriggerFx(
  effects: CommissionEffects, actor: Actor, state: CommissionState,
  input: { saleId: string; trigger: CommissionClawbackTrigger; date: string; stages?: CommissionStage[]; /** The property (IGP) numbers this sale replaced: their commission ends with it. */ alsoSaleIds?: readonly string[] },
): void {
  const held: Commission[] = [];
  let index = 0;
  for (const commission of state.commissions) {
    if ((commission.saleId !== input.saleId && !input.alsoSaleIds?.includes(commission.saleId)) || (input.stages && !input.stages.includes(commission.stage ?? "stage1"))) continue;
    if (commission.status === "paid") {
      if (input.trigger === "returned_cheque" && !state.closedMonths.some((month) => month === commission.payout?.payoutDate.slice(0, 7))) {
        // Doc 08 section 14.1 raises the clawback only when the stage was paid in a closed month.
        const note = "A returned cheque un-made the release stage after this commission was paid, but the payout month is still open, so no clawback was raised automatically. Finance review required.";
        const alias = `te${index}`;
        effects.definitions.push(`$${alias}Id: UUID!`, `$${alias}H: Any!`);
        effects.variables[`${alias}Id`] = commission.id;
        effects.variables[`${alias}H`] = eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_CLAWBACK_ESCALATED, note);
        effects.fields.push(`${alias}: commission_updateMany(where: { id: { eq: $${alias}Id }, status: { eq: "paid" } }, data: { history: $${alias}H })`);
        effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CLAWBACK_ESCALATED, entityType: "commission", entityId: commission.id, details: { module: "commissions", previousValue: "paid", newValue: "paid", reason: note, relatedRecordIds: [commission.saleId] } });
        index += 1;
        continue;
      }
      if (state.clawbacks.some((item) => item.commissionId === commission.id)) continue;
      const clawbackId = newId();
      const alias = `cbi${index}`;
      effects.definitions.push(`$${alias}: CommissionClawback_Data!`);
      effects.variables[alias] = {
        id: clawbackId, commissionId: commission.id, saleId: commission.product === "IGP" ? undefined : input.saleId,
        igpSaleId: commission.product === "IGP" ? commission.saleId : undefined, recipientMemberId: commission.recipientMemberId,
        trigger: input.trigger, raisedDate: input.date, amountCentavos: centavosToInt64(commission.amountCentavos),
        recoveries: [], writeOff: null,
      };
      effects.fields.push(`${alias}i: commissionClawback_insert(data: $${alias})`);
      effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CLAWBACK_RAISED, entityType: "commission", entityId: commission.id, details: { module: "commissions", newValue: String(commission.amountCentavos), reason: input.trigger, relatedRecordIds: [commission.saleId, clawbackId] } });
      index += 1;
    } else if (commission.status === "released" || commission.status === "approved" || commission.status === "on_hold") {
      if (commission.status === "on_hold" && commission.holdTrigger === input.trigger) continue;
      const alias = `cbh${index}`;
      const previous = commission.status;
      commissionUpdate(commission.id, alias, previous, { status: "on_hold", holdReason: input.trigger.replaceAll("_", " "), holdTrigger: input.trigger }, effects);
      appendHistoryFx(commission.id, `${alias}r`, eventOf(commission, actor.userId, "COMMISSION_HELD", input.trigger.replaceAll("_", " ")), effects);
      effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_HELD, entityType: "commission", entityId: commission.id, details: { module: "commissions", previousValue: previous, newValue: "on_hold", reason: input.trigger, relatedRecordIds: [commission.saleId] } });
      // Later passes in the same transaction must see the row as held, not re-emit it.
      commission.status = "on_hold";
      commission.holdTrigger = input.trigger;
      if (previous !== "on_hold") held.push(commission);
      index += 1;
    }
  }
  settlePayoutOffsetsFx(effects, actor, state.payoutOffsets, held);
}

/** Holds released or approved commission under a plain reason; the restore flag marks recoverable holds. */
export function holdUnpaidCommissionsFx(effects: CommissionEffects, actor: Actor, state: CommissionState, saleId: string, reason: string, restoreWhenQualified = false, stages?: CommissionStage[]): void {
  const held: Commission[] = [];
  let index = 0;
  for (const commission of state.commissions) {
    if (commission.saleId !== saleId || (stages && !stages.includes(commission.stage ?? "stage1"))) continue;
    if (commission.status !== "released" && commission.status !== "approved") continue;
    const alias = `hu${index}`;
    commissionUpdate(commission.id, alias, commission.status, { status: "on_hold", holdReason: reason, releaseRestorable: restoreWhenQualified }, effects);
    appendHistoryFx(commission.id, `${alias}r`, eventOf(commission, actor.userId, "COMMISSION_HELD", reason), effects);
    effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_HELD, entityType: "commission", entityId: commission.id, details: { module: "commissions", previousValue: commission.status, newValue: "on_hold", reason, relatedRecordIds: [saleId] } });
    // Later passes in the same transaction must see the row as held, not re-emit it.
    commission.status = "on_hold";
    commission.holdReason = reason;
    held.push(commission);
    index += 1;
  }
  settlePayoutOffsetsFx(effects, actor, state.payoutOffsets, held);
}

/** A reissued property (IGP) number calculates its commission again, so what was not paid on the old number is cancelled (doc 14 §5.3). */
export function cancelReplacedCommissionsFx(effects: CommissionEffects, actor: Actor, state: CommissionState, newNumber: string): void {
  const cancelled: Commission[] = [];
  const note = `Replaced by ${newNumber}. Recalculated on the new number.`;
  for (const commission of state.commissions) {
    if (commission.status === "paid" || commission.status === "cancelled") continue;
    const alias = `cx${cancelled.length}`;
    effects.definitions.push(`$${alias}Id: UUID!`, `$${alias}H: Any!`);
    effects.variables[`${alias}Id`] = commission.id;
    effects.variables[`${alias}H`] = eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_CANCELLED, note, { reissued: true });
    effects.fields.push(`${alias}: commission_updateMany(where: { id: { eq: $${alias}Id }, status: { eq: "${commission.status}" }, payoutInitiatedAt: { isNull: true } }, data: { status: "cancelled", history: $${alias}H }) @check(expr: "this == 1", message: "STALE_COMMISSION")`);
    effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CANCELLED, entityType: "commission", entityId: commission.id, details: { module: "commissions", previousValue: commission.status, newValue: "cancelled", reason: note, relatedRecordIds: [commission.saleId] } });
    commission.status = "cancelled";
    cancelled.push(commission);
  }
  settlePayoutOffsetsFx(effects, actor, state.payoutOffsets, cancelled);
}

/** Reinstatement of a Defaulted sale: open default clawbacks are written off, recoveries reported for refund (doc 08 section 14.6). */
export function restoreDefaultedCommissionsFx(effects: CommissionEffects, actor: Actor, state: CommissionState, saleId: string, date: string): void {
  let index = 0;
  for (const clawback of state.clawbacks) {
    if (clawback.saleId !== saleId || clawback.trigger !== "default" || clawback.refundDueCentavos !== undefined) continue;
    const writeOff = clawbackBalance(clawback) > 0 ? { date, actorId: actor.userId, reason: "Defaulted sale reinstated." } : null;
    const refunded = clawback.recoveries.reduce((total, entry) => total + entry.amountCentavos, 0);
    effects.definitions.push(`$cbr${index}Id: UUID!`, `$cbr${index}V: Int!`, `$cbr${index}Wo: Any!`, `$cbr${index}Ref: Int64!`);
    effects.variables[`cbr${index}Id`] = clawback.id;
    effects.variables[`cbr${index}V`] = clawback.version ?? 0;
    effects.variables[`cbr${index}Wo`] = writeOff;
    effects.variables[`cbr${index}Ref`] = centavosToInt64(refunded);
    effects.fields.push(versionedUpdate("commissionClawback", `cbr${index}`, `cbr${index}Id`, `cbr${index}V`, `writeOff: $cbr${index}Wo, refundDueCentavos: $cbr${index}Ref`));
    const commission = state.commissions.find((item) => item.id === clawback.commissionId);
    if (commission) {
      effects.definitions.push(`$cbr${index}C: UUID!`, `$cbr${index}Date: Date!`);
      effects.variables[`cbr${index}C`] = commission.id;
      effects.variables[`cbr${index}Date`] = date;
      effects.fields.push(`cbr${index}c: commission_updateMany(where: { id: { eq: $cbr${index}C } }, data: { rereleaseAfter: $cbr${index}Date })`);
    }
    effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_DEFAULT_REINSTATED, entityType: "commission", entityId: clawback.commissionId, details: { module: "commissions", newValue: String(refunded), reason: "Defaulted sale reinstated. Amount shown is due for refund.", relatedRecordIds: [saleId, clawback.id] } });
    index += 1;
  }
}

/** A clawback recovery appended by a payout-list approval or an allowance review (owner decision 2026-11-22). */
export function clawbackRecoveryFx(effects: CommissionEffects, actor: Actor, clawback: CommissionClawback, amountCentavos: number, reference: string): void {
  const index = effects.fields.length;
  effects.definitions.push(`$off${index}Id: UUID!`, `$off${index}V: Int!`, `$off${index}R: Any!`);
  effects.variables[`off${index}Id`] = clawback.id;
  effects.variables[`off${index}V`] = clawback.version ?? 0;
  effects.variables[`off${index}R`] = [...clawback.recoveries, { date: today(), actorId: actor.userId, amountCentavos, reference }];
  effects.fields.push(versionedUpdate("commissionClawback", `off${index}`, `off${index}Id`, `off${index}V`, `recoveries: $off${index}R`));
  effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CLAWBACK_OFFSET, entityType: "commission", entityId: clawback.commissionId, details: { module: "commissions", newValue: String(amountCentavos), reason: reference, relatedRecordIds: [clawback.saleId, clawback.id] } });
}

// ---------------------------------------------------------------- VIP Number issuance (doc 06 sections 3, 5 and 6)
type IssuedVip = { vipNumber: string; vipMonth: string; vipSequence: number; issueDate: string; rates: FrozenCommissionRate[] };
export type IssuanceReadiness = IssuedVip | { blocker: string } | null;
export type IssuanceRateContext = {
  overrides: readonly CommissionRateSetting[];
  periods: readonly CommissionRatePeriod[];
  designations: ReadonlyMap<string, Designation>;
};
type IssuanceContract = Pick<Contract, "status" | "vipNumber" | "productCode" | "paymentCode" | "classification" | "requiredInitialCentavos" | "schedule" | "signedAgreementRecordedDate" | "replacesContractId" | "replacedByContractId" | "cancellation" | "nonStandard">;

/** Rates used at VIP Number issuance: seller overrides, dated schedule periods and member positions. */
export async function loadVipIssuanceRateContext(): Promise<IssuanceRateContext> {
  const [overrides, periods, designations] = await Promise.all([
    loadCommissionRateSettings(), loadCommissionRatePeriods(), loadMemberDesignations(),
  ]);
  return { overrides, periods, designations };
}

export function vipIssuance(
  contract: IssuanceContract,
  sale: Pick<Sale, "approval" | "sellerMemberId" | "referrerMemberId" | "valueCentavos" | "status"> | null,
  payments: readonly Payment[],
  rateContext: IssuanceRateContext,
  issuedNumbers: readonly string[],
  referralVerified = false,
): IssuanceReadiness {
  if (!sale?.approval || !sale.sellerMemberId || contract.vipNumber || contract.replacedByContractId || contract.cancellation?.status === "requested") return null;
  if (!["pending", "confirmed", "defaulted"].includes(sale.status) || !["submitted", "under_review", "finalized"].includes(contract.status)) return null;
  // The Finance allocation applies net verified collections to reservation lines before any later purpose.
  const reservation = contract.schedule.filter((line) => line.purpose === "reservation").reduce((sum, line) => sum + line.amountCentavos, 0);
  if (contract.replacesContractId) {
    // Replacement confirmation brings its own signed reference and credited-money rule.
    if (!contract.signedAgreementRecordedDate || !meetsRequiredInitial(contract, payments)) return null;
  } else {
    // A plan without a reservation line has no early-issuance trigger.
    const threshold = reservation > 0 ? reservation : contract.requiredInitialCentavos;
    if (!threshold || totalVerifiedCentavos(payments) < threshold) return null;
  }
  if (contract.classification === "N" && contract.status !== "finalized" && (!contract.nonStandard?.approvedBy || !contract.nonStandard.confirmedBy)) {
    return { blocker: "The Non-Standard terms need Administrator approval and Finance confirmation before issuing the number." };
  }
  if (sale.sellerMemberId === sale.referrerMemberId && !referralVerified) {
    return { blocker: "The Administrator must verify the dated referral reference before VIP Number issuance." };
  }
  const issueDate = today();
  const resolved = resolveIssuanceCommissionRates({
    product: "VIP", issueDate,
    seller: { memberId: sale.sellerMemberId, designation: rateContext.designations.get(sale.sellerMemberId) },
    referrer: sale.referrerMemberId
      ? { memberId: sale.referrerMemberId, designation: rateContext.designations.get(sale.referrerMemberId) }
      : null,
    overrides: rateContext.overrides, periods: rateContext.periods,
  });
  if ("blocker" in resolved) return { blocker: resolved.blocker };
  const rates = resolved.rates;
  try {
    for (const rate of rates) commissionStageAmounts(sale.valueCentavos, rate.rateBp, "VIP");
  } catch (error) {
    return { blocker: error instanceof Error ? error.message : "Review the payment code and commission rates." };
  }
  const vipSequence = nextVipSequence(issuedNumbers, issueDate);
  if (contract.classification !== "S" && contract.classification !== "N") return { blocker: "Record the approved contract classification before issuing the number." };
  try {
    return { vipNumber: buildVipNumber(issueDate, vipSequence, contract.productCode, contract.paymentCode, contract.classification), vipMonth: vipMonthPrefix(issueDate), vipSequence, issueDate, rates };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return { blocker: error.message };
  }
}

export function vipReferralVerified(sale: Pick<Sale, "sellerMemberId" | "referrerMemberId">, customer: { approvedAt?: string | null; referrerMemberId?: string | null; referralReference?: string | null } | null): boolean {
  return !sale.referrerMemberId || sale.sellerMemberId !== sale.referrerMemberId ||
    Boolean(customer?.approvedAt && customer.referrerMemberId === sale.referrerMemberId && customer.referralReference?.trim());
}

export async function loadVipReferralVerified(sale: Sale): Promise<boolean> {
  return vipReferralVerified(sale, sale.referrerMemberId && sale.referrerMemberId === sale.sellerMemberId ? await loadCustomer(sale.customerId) : null);
}

/**
 * True when another contract already holds this month's sequence (or the same number). The database reserves each
 * monthly sequence with a unique constraint on the contract's month and sequence, so the caller scans again and
 * takes the next one.
 */
export function isVipNumberTaken(error: unknown): boolean {
  const constraint = (uniqueViolation(error) ?? "").toLowerCase();
  return constraint.startsWith("contract_vip") || constraint.includes("issued_number_reservation");
}

/** Every VIP Number already issued in the current Manila month: the input to the one monthly allocator. */
export async function loadMonthVipNumbers(): Promise<string[]> {
  const month = vipMonthPrefix(today());
  const [reservations, contracts] = await Promise.all([
    listAll<{ number: string }>("issuedNumberReservations", "number", {
      where: `{ numberType: { eq: "VIP" }, month: { eq: $m } }`, variableDefinitions: "$m: String!", variables: { m: month },
    }),
    listAll<{ vipNumber: string | null }>("contracts", "vipNumber", {
      where: `{ vipNumber: { startsWith: $p } }`, variableDefinitions: "$p: String!", variables: { p: month },
    }),
  ]);
  return [...new Set([...reservations.map((row) => row.number), ...contracts.map((row) => row.vipNumber).filter((number): number is string => Boolean(number))])];
}

/** Appends the issuance writes for a ready number to the caller's transaction. The RA number keeps its
 *  existing value when one is recorded; otherwise the VIP Number becomes it (mock business-effects parity). */
export function issueVipNumberFx(effects: CommissionEffects, actor: Actor, contract: Contract, sale: Sale, issuance: IssuedVip): void {
  const { id: contractId, raNumber } = contract;
  effects.definitions.push("$vipContract: UUID!", "$vipNumber: String!", "$vipMonth: String!", "$vipSequence: Int!", "$vipReservation: IssuedNumberReservation_Data!", ...(raNumber ? [] : ["$vipRa: String!"]), "$vipDetails: Any!", "$vipContractDetails: Any!");
  effects.variables["vipContract"] = contractId;
  effects.variables["vipContractDetails"] = contractColumns({ ...contract, vipNumberIssuedDate: issuance.issueDate, vipNumberIssueBlocker: undefined,
    history: [...contract.history, { at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.VIP_NUMBER_ISSUED, note: null }],
  }).details;
  effects.variables["vipNumber"] = issuance.vipNumber;
  effects.variables["vipMonth"] = issuance.vipMonth;
  effects.variables["vipSequence"] = issuance.vipSequence;
  effects.variables["vipReservation"] = { numberType: "VIP", number: issuance.vipNumber, month: issuance.vipMonth, sequence: issuance.vipSequence };
  if (!raNumber) effects.variables["vipRa"] = issuance.vipNumber;
  // The loaded Sale spreads its `details`; the type does not restate them.
  const saleDetails = sale as Sale & { details?: Record<string, unknown>; team?: unknown[]; expiryReminders?: unknown[] };
  effects.variables["vipDetails"] = {
    ...(saleDetails.details ?? {}),
    commissionRates: issuance.rates,
    closedDealThresholdBp: VIP_CLOSED_DEAL_THRESHOLD_BP,
    ...(saleDetails.team?.length ? { team: saleDetails.team } : {}),
    ...(saleDetails.expiryReminders ? { expiryReminders: saleDetails.expiryReminders } : {}),
  };
  effects.fields.push(
    `vip: contract_updateMany(where: { id: { eq: $vipContract } }, data: { vipNumber: $vipNumber, vipMonth: $vipMonth, vipSequence: $vipSequence, details: $vipContractDetails${raNumber ? "" : ", raNumber: $vipRa"} })`,
    "vipSale: sale_updateMany(where: { contract: { id: { eq: $vipContract } } }, data: { details: $vipDetails })",
    "vipReservation: issuedNumberReservation_insert(data: $vipReservation)",
  );
  effects.audits.push({
    action: BUSINESS_AUDIT_ACTIONS.VIP_NUMBER_ISSUED, entityType: "contract", entityId: contractId,
    details: {
      module: "contracts", newValue: `${issuance.vipNumber} (rates: ${commissionRateSummary(issuance.rates)})`,
      displayReference: issuance.vipNumber, relatedRecordIds: [sale.id], ratesFrozen: issuance.rates,
    },
  });
}

// ---------------------------------------------------------------- rate directory and settings
export async function rateDirectory(actor: Actor) {
  requireOperation(actor, "commission.rates.manage");
  const [members, rates, periods, accreditations, igpAccreditations] = await Promise.all([
    loadMembersFull(), loadCommissionRateSettings(), loadCommissionRatePeriods(), loadAccreditations(),
    listAll<{ member: Ref; approvedDate: string; validUntil: string }>("igpAccreditations", "member { id } approvedDate validUntil"),
  ]);
  const asOfDate = today();
  return {
    members: members.flatMap((member) => {
      const accreditation = getCurrentAccreditationRecord(accreditations.filter((record) => record.memberId === member.id));
      if (member.status !== "active" || !accreditation || getSellerStanding(accreditation, asOfDate).state === "blocked") return [];
      const jadAccredited = igpAccreditations.some((record) => record.member?.id === member.id && record.approvedDate <= asOfDate);
      return [{
        id: member.id, name: member.displayName, designation: member.designation, status: member.status,
        eligibleProducts: jadAccredited ? ["VIP", "IGP"] as const : ["VIP"] as const,
        clawbackAddendumSignedDate: member.clawbackAddendumSignedDate ?? null,
        contractStartDate: member.contractStartDate ?? null,
      }];
    }),
    periods,
    rates: rates.map((item) => ({ ...item, memberName: members.find((member) => member.id === item.memberId)?.displayName ?? item.memberId })),
  };
}

const staleRateOverride = () => conflict("rate_override_changed", "This seller override changed while you were working. Reload and try again.");

/** Commit the reconciliation marker with the rate change so a process exit cannot lose it. */
async function transactRateChange(actor: Actor, vip: boolean, input: Parameters<typeof transact>[1]): Promise<void> {
  if (!vip) return transact(actor, input);
  return transact(actor, {
    ...input,
    variableDefinitions: `${input.variableDefinitions}, $recheckToken: String!, $recheckAt: Timestamp!`,
    fields: `${input.fields}\nrecheck: vipIssuanceRecheck_upsert(data: { contractId: "*", reason: $recheckToken, updatedAt: $recheckAt })`,
    variables: { ...input.variables, recheckToken: `rate-change:${newId()}`, recheckAt: nowIso() },
  });
}

export async function setRate(actor: Actor, input: CommissionRateSetting & { reason?: string }): Promise<void> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const reason = input.reason?.trim() || undefined;
  if (!["VIP", "IGP"].includes(input.product) || (input.role !== "DSC" && input.role !== "DRI")) throw invalid("Choose a product and commission type.");
  const rateProblem = commissionRateProblem(input.rateBp);
  if (rateProblem) throw invalid(rateProblem);
  const targetMemberId = normalizeId(input.memberId) ?? input.memberId;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    // Read the prior override fresh on every attempt; the guarded write below commits only if that exact
    // row version is still current, so the audit's previous value and the saved value always match.
    const existing = (await loadCommissionRateSettings()).find((item) =>
      (normalizeId(item.memberId) ?? item.memberId) === targetMemberId && item.product === input.product && item.role === input.role);
    try {
      if (existing) {
        await transactRateChange(actor, input.product === "VIP", {
          variableDefinitions: "$m: UUID!, $p: String!, $r: String!, $rate: Int!, $at: Timestamp!, $v: Int!, $previous: Int!",
          fields: 'rate: commissionRateSetting_updateMany(where: { member: { id: { eq: $m } }, product: { eq: $p }, role: { eq: $r }, version: { eq: $v }, rateBp: { eq: $previous } }, data: { rateBp: $rate, updatedAt: $at, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_RATE_OVERRIDE")',
          variables: { m: input.memberId, p: input.product, r: input.role, rate: input.rateBp, at: nowIso(), v: existing.version ?? 1, previous: existing.rateBp },
          audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_SET, entityType: "member", entityId: input.memberId, details: { module: "commissions", previousValue: `${existing.rateBp}bp`, newValue: `${input.product} ${input.role}: ${input.rateBp}bp`, reason } }],
        });
      } else {
        await transactRateChange(actor, input.product === "VIP", {
          variableDefinitions: "$d: CommissionRateSetting_Data!",
          fields: "rate: commissionRateSetting_insert(data: $d)",
          variables: { d: { memberId: input.memberId, product: input.product, role: input.role, rateBp: input.rateBp, version: 1, updatedAt: nowIso() } },
          audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_SET, entityType: "member", entityId: input.memberId, details: { module: "commissions", previousValue: null, newValue: `${input.product} ${input.role}: ${input.rateBp}bp`, reason } }],
        });
      }
      if (input.product === "VIP") await issueReadyVipNumbers(actor, input.memberId, input.role, "override-set");
      return;
    } catch (error) {
      // Another save changed or inserted the same key first: read the new row and retry the guarded write.
      if (attempt < 4 && (uniqueViolation(error) || failedCheck(error, "STALE_RATE_OVERRIDE"))) continue;
      throw error;
    }
  }
  throw staleRateOverride();
}

export async function removeRate(actor: Actor, input: Pick<CommissionRateSetting, "memberId" | "product" | "role"> & { reason?: string }): Promise<void> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  if (!["VIP", "IGP"].includes(input.product) || (input.role !== "DSC" && input.role !== "DRI")) throw invalid("Choose a product and commission type.");
  const targetMemberId = normalizeId(input.memberId) ?? input.memberId;
  const existing = (await loadCommissionRateSettings()).find((item) =>
    (normalizeId(item.memberId) ?? item.memberId) === targetMemberId && item.product === input.product && item.role === input.role);
  if (!existing) throw notFound("Seller override");
  const reason = input.reason?.trim() || undefined;
  await transactRateChange(actor, input.product === "VIP", {
    variableDefinitions: "$m: UUID!, $p: String!, $r: String!, $v: Int!, $previous: Int!",
    fields: 'rate: commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } }, product: { eq: $p }, role: { eq: $r }, version: { eq: $v }, rateBp: { eq: $previous } }) @check(expr: "this == 1", message: "STALE_RATE_OVERRIDE")',
    variables: { m: input.memberId, p: input.product, r: input.role, v: existing.version ?? 1, previous: existing.rateBp },
    audit: [{
      action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_REMOVED, entityType: "member", entityId: input.memberId,
      details: { module: "commissions", previousValue: `${input.product} ${input.role}: ${existing.rateBp}bp`, newValue: "removed; follows the position schedule", ...(reason ? { reason } : {}) },
    }],
    markers: { STALE_RATE_OVERRIDE: staleRateOverride() },
  });
  if (input.product === "VIP") await issueReadyVipNumbers(actor, input.memberId, input.role, "override-remove");
}

const PERIOD_PRODUCTS = ["VIP", "IGP"] as const;
const PERIOD_DESIGNATIONS = ["SVD", "SSM", "SM", "OST"] as const;
const PERIOD_ROLES = ["DSC", "DRI"] as const;

const staleRatePeriod = () => conflict("rate_period_changed", "This rate period changed while you were working. Reload and try again.");
const expiredRatePeriod = () => conflict("rate_period_expired", "Expired rate periods are read-only. Add a new rate period for a later date instead.");

function checkPeriodKey(input: { product: string; designation: string; role: string }): void {
  if (!(PERIOD_PRODUCTS as readonly string[]).includes(input.product)
    || !(PERIOD_DESIGNATIONS as readonly string[]).includes(input.designation)
    || !(PERIOD_ROLES as readonly string[]).includes(input.role)) {
    throw invalid("Choose a valid product, position and commission type.");
  }
}

function periodValue(period: Pick<CommissionRatePeriod, "product" | "designation" | "role" | "rateBp" | "effectiveFrom" | "effectiveUntil">): string {
  return `${period.product} ${period.designation} ${period.role}: ${period.rateBp}bp, ${period.effectiveFrom} to ${period.effectiveUntil ?? "open"}`;
}

function periodProblemError(problem: string) {
  return problem.includes("overlaps") ? conflict("rate_period_overlap", problem) : invalid(problem);
}

const ratePeriodOverlapMarker = () => conflict("rate_period_overlap", "This period overlaps an existing rate period for the same product, position and commission type.");
const ratePeriodLockKey = (period: { product: string; designation: string; role: string }) => `${period.product}:${period.designation}:${period.role}`;
const openEnd = "9999-12-31";
const VIP_RECHECK_ALL = "*";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Unknown error";

/** Store a durable retry when a post-commit VIP recheck could not finish; the warning is the observable log entry. */
async function recordVipRecheckFailure(contractId: string, reason: string, error: unknown): Promise<void> {
  const message = errorText(error);
  console.warn(`VIP Number recheck queued for retry (${reason}, ${contractId}).`, message);
  try {
    await dbWrite(`mutation($id: String!, $reason: String!, $error: String!, $at: Timestamp!) {
  job: vipIssuanceRecheck_upsert(data: { contractId: $id, reason: $reason, lastError: $error, updatedAt: $at })
    }`, { id: contractId, reason: `${reason}:${newId()}`, error: message, at: nowIso() });
  } catch (queueError) {
    console.warn("Could not record the VIP Number recheck retry.", errorText(queueError));
  }
}

async function clearVipRecheckFailure(contractId: string, generation: string | undefined): Promise<void> {
  if (!generation) return;
  try {
    await dbWrite(`mutation($id: String!, $generation: String!) { vipIssuanceRecheck_deleteMany(where: { contractId: { eq: $id }, reason: { eq: $generation } }) }`, { id: contractId, generation });
  } catch (error) {
    console.warn("Could not clear a completed VIP Number recheck retry.", errorText(error));
  }
}

async function readVipRecheckGeneration(contractId: string): Promise<string | undefined> {
  try {
    const result = await dbRead<{ vipIssuanceRecheck: { reason: string } | null }>(
      `query($id: String!) { vipIssuanceRecheck(key: { contractId: $id }) { reason } }`, { id: contractId });
    return result.vipIssuanceRecheck?.reason;
  } catch {
    return undefined;
  }
}

/** Recheck one pending contract without letting a side-effect error fail an already committed rate change or receipt. */
export async function recheckVipContractSafely(actor: Actor, contractId: string, reason = "post-commit"): Promise<boolean> {
  try {
    const generation = await readVipRecheckGeneration(contractId);
    await issueReadyVipNumber(actor, contractId);
    await clearVipRecheckFailure(contractId, generation);
    return true;
  } catch (error) {
    await recordVipRecheckFailure(contractId, reason, error);
    return false;
  }
}

/** Recheck pending VIP contracts after a schedule or override change so a cleared blocker issues the number. */
async function recheckReadyVipNumbers(actor: Actor, reason = "rate-change"): Promise<boolean> {
  const generation = await readVipRecheckGeneration(VIP_RECHECK_ALL);
  let contracts: Array<{ id: string }>;
  try {
    contracts = await listAll<{ id: string }>("contracts", "id", {
      where: '{ vipNumber: { isNull: true }, status: { in: ["submitted", "under_review", "finalized"] } }',
    });
  } catch (error) {
    // Keep the committed rate change successful; queue a durable retry of the whole pending-contract pass.
    await recordVipRecheckFailure(VIP_RECHECK_ALL, reason, error);
    return false;
  }
  for (const row of contracts) await recheckVipContractSafely(actor, row.id, reason);
  await clearVipRecheckFailure(VIP_RECHECK_ALL, generation);
  return true;
}

/** Retries durable VIP Number rechecks queued after a skipped or failed post-commit lookup. Safe to call on any request. */
export async function reconcilePendingVipIssuances(actor: Actor): Promise<number> {
  let jobs: Array<{ contractId: string; reason: string }>;
  try {
    jobs = await listAll<{ contractId: string; reason: string }>("vipIssuanceRechecks", "contractId reason", { orderBy: "[{ contractId: ASC }]" });
  } catch (error) {
    console.warn("Could not load pending VIP Number rechecks.", errorText(error));
    return 0;
  }
  let completed = 0;
  for (const job of jobs) {
    if (job.contractId === VIP_RECHECK_ALL) {
      if (await recheckReadyVipNumbers(actor, "retry")) completed += 1;
      continue;
    }
    if (await recheckVipContractSafely(actor, job.contractId, "retry")) completed += 1;
  }
  return completed;
}

/** Explicitly reconcile all pending contracts after an approved rate cutover. */
export async function reconcileVipCutover(actor: Actor): Promise<{ issued: number; remaining: number; failed: number }> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  await dbWrite(`mutation($reason: String!, $at: Timestamp!) {
    vipIssuanceRecheck_upsert(data: { contractId: "*", reason: $reason, updatedAt: $at })
  }`, { reason: `cutover:${newId()}`, at: nowIso() });
  const generation = await readVipRecheckGeneration(VIP_RECHECK_ALL);
  const contracts = await listAll<{ id: string }>("contracts", "id", {
    where: '{ vipNumber: { isNull: true }, status: { in: ["submitted", "under_review", "finalized"] } }',
  });
  let issued = 0;
  let remaining = 0;
  let failed = 0;
  for (const contract of contracts) {
    try {
      if (await issueReadyVipNumber(actor, contract.id)) issued += 1;
      else remaining += 1;
    } catch (error) {
      failed += 1;
      await recordVipRecheckFailure(contract.id, "cutover", error);
    }
  }
  if (!failed) await clearVipRecheckFailure(VIP_RECHECK_ALL, generation);
  return { issued, remaining, failed };
}

export async function createRatePeriod(actor: Actor, input: CommissionRatePeriodCreateInput): Promise<CommissionRatePeriod> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  checkPeriodKey(input);
  const reason = input.reason?.trim() || undefined;
  const periods = await loadCommissionRatePeriods();
  const candidate: CommissionRatePeriodInput = {
    product: input.product, designation: input.designation, role: input.role,
    rateBp: input.rateBp, effectiveFrom: input.effectiveFrom, effectiveUntil: input.effectiveUntil,
  };
  const problem = ratePeriodProblem(candidate, periods);
  if (problem) throw periodProblemError(problem);
  const id = newId();
  const period: CommissionRatePeriod = { ...candidate, id, version: 1 };
  const lockKey = ratePeriodLockKey(period);
  const endDate = period.effectiveUntil ?? openEnd;
  try {
    await transactRateChange(actor, input.product === "VIP", {
      variableDefinitions: "$d: CommissionRatePeriod_Data!, $lockKey: String!, $prod: String!, $desig: String!, $role: String!, $fromDate: Date!, $endDate: Date!",
      fields: `lock: commissionRateLock_upsert(data: { scheduleKey: $lockKey })
lockBump: commissionRateLock_updateMany(where: { scheduleKey: { eq: $lockKey } }, data: { version_update: { inc: 1 } })
query @redact {
  overlap: commissionRatePeriods(where: { _and: [
    { product: { eq: $prod } }, { designation: { eq: $desig } }, { role: { eq: $role } },
    { effectiveFrom: { le: $endDate } },
    { _or: [{ effectiveUntil: { isNull: true } }, { effectiveUntil: { ge: $fromDate } }] }
  ] }, limit: 1) @check(expr: "this.size() == 0", message: "RATE_PERIOD_OVERLAP") { id }
}
period: commissionRatePeriod_insert(data: $d)`,
      variables: {
        d: { id, product: period.product, designation: period.designation, role: period.role, rateBp: period.rateBp, effectiveFrom: period.effectiveFrom, effectiveUntil: period.effectiveUntil, version: period.version, updatedAt: nowIso() },
        lockKey, prod: period.product, desig: period.designation, role: period.role, fromDate: period.effectiveFrom, endDate,
      },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_PERIOD_CREATED, entityType: "commission-rate-period", entityId: id, details: { module: "commissions", newValue: periodValue(period), ...(reason ? { reason } : {}) } }],
      markers: { RATE_PERIOD_OVERLAP: ratePeriodOverlapMarker() },
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("rate_period_exists", "A rate period with this start date already exists for the same product, position and commission type.");
    throw error;
  }
  if (period.product === "VIP") await recheckReadyVipNumbers(actor);
  return period;
}

export async function editRatePeriod(actor: Actor, id: string, input: CommissionRatePeriodEditInput): Promise<CommissionRatePeriod> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const periods = await loadCommissionRatePeriods();
  const existing = periods.find((item) => item.id === id);
  if (!existing) throw notFound("Rate period");
  if (ratePeriodStatus(existing, today()) === "expired") throw expiredRatePeriod();
  if (input.version !== existing.version) throw staleRatePeriod();
  checkPeriodKey(input);
  const reason = input.reason?.trim() || undefined;
  const candidate: CommissionRatePeriodInput = {
    id: existing.id, product: input.product, designation: input.designation, role: input.role,
    rateBp: input.rateBp, effectiveFrom: input.effectiveFrom, effectiveUntil: input.effectiveUntil,
  };
  const problem = ratePeriodProblem(candidate, periods);
  if (problem) throw periodProblemError(problem);
  if (ratePeriodStatus(candidate, today()) === "expired") {
    throw invalid("A saved period cannot be changed to an already-expired range. Set Effective until to today or later, or remove the period instead.");
  }
  const updated: CommissionRatePeriod = { ...candidate, id: existing.id, version: existing.version + 1 };
  const lockKey = ratePeriodLockKey(updated);
  const endDate = updated.effectiveUntil ?? openEnd;
  try {
    await transactRateChange(actor, input.product === "VIP" || existing.product === "VIP", {
      variableDefinitions: "$id: UUID!, $version: Int!, $p: String!, $d: String!, $r: String!, $rate: Int!, $from: Date!, $until: Date, $at: Timestamp!, $lockKey: String!, $fromDate: Date!, $endDate: Date!",
      fields: `lock: commissionRateLock_upsert(data: { scheduleKey: $lockKey })
lockBump: commissionRateLock_updateMany(where: { scheduleKey: { eq: $lockKey } }, data: { version_update: { inc: 1 } })
query @redact {
  overlap: commissionRatePeriods(where: { _and: [
    { id: { ne: $id } },
    { product: { eq: $p } }, { designation: { eq: $d } }, { role: { eq: $r } },
    { effectiveFrom: { le: $endDate } },
    { _or: [{ effectiveUntil: { isNull: true } }, { effectiveUntil: { ge: $fromDate } }] }
  ] }, limit: 1) @check(expr: "this.size() == 0", message: "RATE_PERIOD_OVERLAP") { id }
}
period: commissionRatePeriod_updateMany(where: { id: { eq: $id }, version: { eq: $version } }, data: { product: $p, designation: $d, role: $r, rateBp: $rate, effectiveFrom: $from, effectiveUntil: $until, updatedAt: $at, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_RATE_PERIOD")`,
      variables: { id: existing.id, version: input.version, p: updated.product, d: updated.designation, r: updated.role, rate: updated.rateBp, from: updated.effectiveFrom, until: updated.effectiveUntil, at: nowIso(), lockKey, fromDate: updated.effectiveFrom, endDate },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_PERIOD_UPDATED, entityType: "commission-rate-period", entityId: existing.id, details: { module: "commissions", previousValue: periodValue(existing), newValue: periodValue(updated), ...(reason ? { reason } : {}) } }],
      markers: { STALE_RATE_PERIOD: staleRatePeriod(), RATE_PERIOD_OVERLAP: ratePeriodOverlapMarker() },
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("rate_period_exists", "A rate period with this start date already exists for the same product, position and commission type.");
    throw error;
  }
  if (existing.product === "VIP" || updated.product === "VIP") await recheckReadyVipNumbers(actor);
  return updated;
}

export async function removeRatePeriod(actor: Actor, id: string, input: { version: number; reason?: string }): Promise<void> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const periods = await loadCommissionRatePeriods();
  const existing = periods.find((item) => item.id === id);
  if (!existing) throw notFound("Rate period");
  if (ratePeriodStatus(existing, today()) === "expired") throw expiredRatePeriod();
  if (input.version !== existing.version) throw staleRatePeriod();
  const reason = input.reason?.trim() || undefined;
  await transactRateChange(actor, existing.product === "VIP", {
    variableDefinitions: "$id: UUID!, $version: Int!",
    fields: 'period: commissionRatePeriod_deleteMany(where: { id: { eq: $id }, version: { eq: $version } }) @check(expr: "this == 1", message: "STALE_RATE_PERIOD")',
    variables: { id: existing.id, version: input.version },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_PERIOD_REMOVED, entityType: "commission-rate-period", entityId: existing.id, details: { module: "commissions", previousValue: periodValue(existing), ...(reason ? { reason } : {}) } }],
    markers: { STALE_RATE_PERIOD: staleRatePeriod() },
  });
  if (existing.product === "VIP") await recheckReadyVipNumbers(actor);
}

/** The two saved periods behind a schedule row: one DSC and one DRI of the same product and position, still editable and current. */
async function loadRatePair(refs: ReadonlyArray<{ id: string; version: number }>) {
  const periods = await loadCommissionRatePeriods();
  const pair = refs.map((ref) => {
    const existing = periods.find((item) => item.id === ref.id);
    if (!existing) throw notFound("Rate period");
    if (ratePeriodStatus(existing, today()) === "expired") throw expiredRatePeriod();
    if (ref.version !== existing.version) throw staleRatePeriod();
    return existing;
  });
  const [first, second] = pair;
  if (pair.length !== 2 || first.product !== second.product || first.designation !== second.designation || first.role === second.role) {
    throw invalid("Choose the Closing Seller and Referrer periods of one product and position.");
  }
  return { periods, pair, vip: first.product === "VIP" };
}

/** Saves both rates and their shared dates in one transaction, so a row can never be left half changed. */
export async function editRatePair(actor: Actor, input: CommissionRatePairEditInput): Promise<CommissionRatePeriod[]> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const { periods, pair, vip } = await loadRatePair(input.periods);
  const reason = input.reason?.trim() || undefined;
  const updated = pair.map((existing, index): CommissionRatePeriod => ({
    ...existing, rateBp: input.periods[index].rateBp, effectiveFrom: input.effectiveFrom, effectiveUntil: input.effectiveUntil, version: existing.version + 1,
  }));
  for (const candidate of updated) {
    const problem = ratePeriodProblem(candidate, periods);
    if (problem) throw periodProblemError(problem);
    if (ratePeriodStatus(candidate, today()) === "expired") {
      throw invalid("A saved period cannot be changed to an already-expired range. Set Effective until to today or later, or remove the period instead.");
    }
  }
  const at = nowIso();
  const variables: Record<string, unknown> = { p: pair[0].product, d: pair[0].designation, from: input.effectiveFrom, until: input.effectiveUntil, endDate: input.effectiveUntil ?? openEnd, at };
  updated.forEach((period, index) => Object.assign(variables, {
    [`id${index}`]: period.id, [`v${index}`]: input.periods[index].version, [`r${index}`]: period.role, [`rate${index}`]: period.rateBp, [`key${index}`]: ratePeriodLockKey(period),
  }));
  try {
    await transactRateChange(actor, vip, {
      variableDefinitions: `$p: String!, $d: String!, $from: Date!, $until: Date, $endDate: Date!, $at: Timestamp!, ${updated.map((_, i) => `$id${i}: UUID!, $v${i}: Int!, $r${i}: String!, $rate${i}: Int!, $key${i}: String!`).join(", ")}`,
      // A mutation allows only one `query @redact` block, so both overlap checks share it.
      fields: `${updated.map((_, i) => `lock${i}: commissionRateLock_upsert(data: { scheduleKey: $key${i} })
lockBump${i}: commissionRateLock_updateMany(where: { scheduleKey: { eq: $key${i} } }, data: { version_update: { inc: 1 } })`).join("\n")}
query @redact {
${updated.map((_, i) => `  overlap${i}: commissionRatePeriods(where: { _and: [
    { id: { ne: $id${i} } }, { product: { eq: $p } }, { designation: { eq: $d } }, { role: { eq: $r${i} } },
    { effectiveFrom: { le: $endDate } },
    { _or: [{ effectiveUntil: { isNull: true } }, { effectiveUntil: { ge: $from } }] }
  ] }, limit: 1) @check(expr: "this.size() == 0", message: "RATE_PERIOD_OVERLAP") { id }`).join("\n")}
}
${updated.map((_, i) => `period${i}: commissionRatePeriod_updateMany(where: { id: { eq: $id${i} }, version: { eq: $v${i} } }, data: { rateBp: $rate${i}, effectiveFrom: $from, effectiveUntil: $until, updatedAt: $at, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_RATE_PERIOD")`).join("\n")}`,
      variables,
      audit: updated.map((period, index) => ({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_PERIOD_UPDATED, entityType: "commission-rate-period", entityId: period.id, details: { module: "commissions", previousValue: periodValue(pair[index]), newValue: periodValue(period), ...(reason ? { reason } : {}) } })),
      markers: { STALE_RATE_PERIOD: staleRatePeriod(), RATE_PERIOD_OVERLAP: ratePeriodOverlapMarker() },
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("rate_period_exists", "A rate period with this start date already exists for the same product, position and commission type.");
    throw error;
  }
  if (vip) await recheckReadyVipNumbers(actor);
  return updated;
}

/** Removes both periods of a row in one transaction. */
export async function removeRatePair(actor: Actor, input: CommissionRatePairRemoveInput): Promise<void> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const { pair, vip } = await loadRatePair(input.periods);
  const reason = input.reason?.trim() || undefined;
  await transactRateChange(actor, vip, {
    variableDefinitions: pair.map((_, i) => `$id${i}: UUID!, $v${i}: Int!`).join(", "),
    fields: pair.map((_, i) => `period${i}: commissionRatePeriod_deleteMany(where: { id: { eq: $id${i} }, version: { eq: $v${i} } }) @check(expr: "this == 1", message: "STALE_RATE_PERIOD")`).join("\n"),
    variables: Object.fromEntries(pair.flatMap((period, i) => [[`id${i}`, period.id], [`v${i}`, input.periods[i].version]])),
    audit: pair.map((period) => ({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_RATE_PERIOD_REMOVED, entityType: "commission-rate-period", entityId: period.id, details: { module: "commissions", previousValue: periodValue(period), ...(reason ? { reason } : {}) } })),
    markers: { STALE_RATE_PERIOD: staleRatePeriod() },
  });
  if (vip) await recheckReadyVipNumbers(actor);
}

export async function setClawbackAddendum(actor: Actor, memberId: string, signedDate: string | null): Promise<void> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const member = (await loadMembersFull()).find((item) => item.id === memberId);
  if (!member) throw notFound("Seller");
  if (member.designation === "OST") throw conflict("ost_addendum", "The addendum covers Internal Sellers (IST) only.");
  if (signedDate !== null && (signedDate !== signedDate.trim() || !parseManilaDateOnly(signedDate) || signedDate > today())) {
    throw invalid("Enter the signing date, on or before today.", { signedDate: "Enter the signing date, on or before today." });
  }
  const previous = member.clawbackAddendumSignedDate ?? null;
  await transact(actor, {
    variableDefinitions: "$m: UUID!, $d: Date",
    fields: "member: member_updateMany(where: { id: { eq: $m } }, data: { clawbackAddendumSignedDate: $d })",
    variables: { m: memberId, d: signedDate },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_ADDENDUM_RECORDED, entityType: "member", entityId: memberId, details: { module: "commissions", previousValue: previous ?? "none", newValue: signedDate ?? "none" } }],
  });
}

/** Records the day an Internal Seller's service contract starts, or clears it with null. It sets where the Qualifying Period ends (doc 08 section 15.3). */
export async function setContractStartDate(actor: Actor, memberId: string, startDate: string | null): Promise<void> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const member = (await loadMembersFull()).find((item) => item.id === memberId);
  if (!member) throw notFound("Seller");
  if (member.designation === "OST") throw conflict("ost_contract_start", "A service contract start date covers Internal Sellers (IST) only.");
  if (startDate !== null && (startDate !== startDate.trim() || !parseManilaDateOnly(startDate))) {
    throw invalid("Enter a valid contract start date.", { startDate: "Enter a valid contract start date." });
  }
  const previous = member.contractStartDate ?? null;
  await transact(actor, {
    variableDefinitions: "$m: UUID!, $d: Date",
    fields: "member: member_updateMany(where: { id: { eq: $m } }, data: { contractStartDate: $d })",
    variables: { m: memberId, d: startDate },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CONTRACT_START_RECORDED, entityType: "member", entityId: memberId, details: { module: "commissions", previousValue: previous ?? "none", newValue: startDate ?? "none" } }],
  });
}

/** Re-issues pending VIP numbers after a rate change; a contract whose rates are still missing keeps its blocker. */
async function issueReadyVipNumbers(actor: Actor, memberId: string, role: "DSC" | "DRI", reason = "override-change"): Promise<void> {
  let sales: Array<{ id: string; contract: Ref; sellerMember: Ref; referrerMember: Ref }>;
  try {
    sales = await listAll<{ id: string; contract: Ref; sellerMember: Ref; referrerMember: Ref }>("sales", "id contract { id } sellerMember { id } referrerMember { id }");
  } catch (error) {
    // The override save already committed; queue a durable retry of the pending-contract pass.
    await recordVipRecheckFailure(VIP_RECHECK_ALL, reason, error);
    return;
  }
  const targets = sales.filter((row) => (role === "DSC" ? row.sellerMember?.id : row.referrerMember?.id) === memberId && row.contract);
  for (const target of targets) await recheckVipContractSafely(actor, target.contract!.id, reason);
}

/** Recheck existing receipts when another prerequisite (an approval, payment code or rate) changes. */
export async function issueReadyVipNumber(actor: Actor, contractId: string): Promise<boolean> {
  for (let attempt = 0; ; attempt += 1) {
    const loaded = await loadContract(contractId);
    if (!loaded) return false;
    const { contract, version } = loaded;
    if (contract.vipNumber) {
      await releaseLateVipCommission(actor, contract.id);
      return false;
    }
    const sale = (await loadSaleForContract(contract.id))?.sale;
    if (!sale?.approval) return false;
    const [payments, rateContext, numbers, referralVerified] = await Promise.all([
      loadPaymentsOfContract(contract.id, sale.id), loadVipIssuanceRateContext(), loadMonthVipNumbers(), loadVipReferralVerified(sale),
    ]);
    const issuance = vipIssuance(contract, sale, payments, rateContext, numbers, referralVerified);
    if (!issuance || "blocker" in issuance) return false;
    const effects = commissionEffects();
    issueVipNumberFx(effects, actor, contract, sale, issuance);
    effects.definitions.push("$cVersion: Int!");
    effects.variables["cVersion"] = version;
    effects.fields.unshift('cGuard: contract_updateMany(where: { id: { eq: $vipContract }, collectionVersion: { eq: $cVersion }, vipNumber: { isNull: true } }, data: { collectionVersion_update: { inc: 1 } })');
    effects.fields.push('query @redact { cg: contract(id: $vipContract) @check(expr: "response.cGuard == 1", message: "STALE_CONTRACT") { id } }');
    try {
      await transact(actor, {
        variableDefinitions: effects.definitions.join(", "), fields: effects.fields.join("\n"), variables: effects.variables, audit: effects.audits,
        markers: { STALE_CONTRACT: conflict("stale_contract", "The contract changed at the same time. Try again.") },
      });
    } catch (error) {
      if (attempt < 2 && (isVipNumberTaken(error) || (error instanceof Error && "code" in error && error.code === "stale_contract"))) continue;
      throw error;
    }
    await releaseLateVipCommission(actor, contract.id);
    return true;
  }
}

/**
 * A VIP number issued after approved receipts already reached 40% still releases the commission
 * (doc 08 section 8.2). Reuses the receipt-path release calculation, posts a closed-month milestone
 * to the first open month, and keeps the same version and uniqueness guards.
 */
export async function releaseLateVipCommission(actor: Actor, contractId: string): Promise<void> {
  const loaded = await loadContract(contractId);
  if (!loaded) return;
  const { contract, version } = loaded;
  const saleBox = await loadSaleForContract(contractId);
  const sale = saleBox?.sale;
  if (!sale?.approval || !sale.commissionRates?.length || sale.status !== "confirmed") return;
  const payments = await loadPaymentsOfContract(contractId, sale.id);
  const closed = await listAll<{ month: string }>("closedMonths", "month");
  const collection = collectionState(contract, payments, sale);
  if (!collection.release) return;
  const state = await loadSaleCommissionState(sale.id);
  const stage1Date = firstOpenDate(closed, collection.release.countedDate);
  const fullPaymentDate = collection.fullPayment ? firstOpenDate(closed, collection.fullPayment.countedDate) : null;
  const fx = commissionEffects();
  releaseCommissionsFx(fx, actor, state, {
    saleId: sale.id, contractId: contract.id, product: "VIP", valueCentavos: sale.valueCentavos, rates: sale.commissionRates,
    stage1Date, fullPaymentDate,
  });
  if (fx.fields.length === 0) return;
  fx.definitions.push("$lateContract: UUID!", "$lateMonth: String!", "$lateVersion: Int!");
  fx.variables["lateContract"] = contract.id;
  fx.variables["lateMonth"] = stage1Date.slice(0, 7);
  fx.variables["lateVersion"] = version;
  fx.fields.push(
    "lateMonthLock: monthLock_upsert(data: { month: $lateMonth })",
    "lateMonthBump: monthLock_updateMany(where: { month: { eq: $lateMonth }, closedAt: { isNull: true } }, data: { version_update: { inc: 1 } })",
    "lateBump: contract_updateMany(where: { id: { eq: $lateContract }, collectionVersion: { eq: $lateVersion } }, data: { collectionVersion_update: { inc: 1 } })",
    `query @redact {
      lm: monthLock(key: { month: $lateMonth }) @check(expr: "response.lateMonthBump == 1", message: "MONTH_CLOSED") { month }
      lc: contract(id: $lateContract) @check(expr: "response.lateBump == 1", message: "STALE_CONTRACT") { id }
    }`,
  );
  await transact(actor, {
    variableDefinitions: fx.definitions.join(", "),
    fields: fx.fields.join("\n"),
    variables: fx.variables,
    audit: fx.audits,
    markers: {
      MONTH_CLOSED: conflict("month_closed", "The release month just closed. The release will post to the next open month."),
      STALE_CONTRACT: conflict("stale_contract", "The contract changed at the same time. Try again."),
    },
  });
}

// ---------------------------------------------------------------- payout lists (doc 08 section 11)
/** Builds one month's payout list from its released commissions not yet listed; null when none wait. */
export function payoutListOf(month: string, commissions: readonly Commission[], lists: readonly CommissionPayoutList[], preparedBy: string | null): { data: Record<string, unknown>; commissionIds: string[] } | null {
  const listed = new Set(lists.flatMap((list) => list.approvedAt
    ? list.approvedCommissionIds ?? list.entries.map(({ commissionId }) => commissionId)
    : list.month === month ? list.entries.map(({ commissionId }) => commissionId) : []));
  const eligible = commissions.filter((item) => item.status === "released" && item.releaseDate?.slice(0, 7) === month && !listed.has(item.id));
  if (!eligible.length) return null;
  return {
    data: {
      id: newId(), month,
      entries: eligible.map(({ id: commissionId, saleId, recipientMemberId, amountCentavos }) => ({ commissionId, saleId, recipientMemberId, amountCentavos })),
      ...(preparedBy ? { preparedById: preparedBy } : {}),
      preparedAt: nowIso(),
    },
    commissionIds: eligible.map((item) => item.id),
  };
}

export async function payoutLists(actor: Actor): Promise<CommissionPayoutList[]> {
  // Clerk's cross-module payout preparation stays operation-gated until open question 1 is decided.
  requireOperation(actor, "commission.payout.prepare");
  const [lists, commissions, clawbacks, members, names, igp] = await Promise.all([
    loadCommissionPayoutLists(), loadCommissions(), loadCommissionClawbacks(), loadMembersFull(),
    listAll<{ id: string; displayName: string }>("customers", "id displayName"),
    listAll<{ id: string; seriesNumber: string; customer: Ref }>("igpSales", "id seriesNumber customer { id }"),
  ]);
  const customerNames = new Map(names.map((row) => [row.id, row.displayName]));
  const igpCustomer = new Map(igp.map((row) => [row.id, row.customer?.id ?? ""]));
  const igpLabel = new Map(igp.map((row) => [row.id, row.seriesNumber]));
  const aaNumbers = new Map(members.map((member) => [member.id, member.aaNumber ?? null]));
  return lists.map((list) => ({
    ...list,
    offsets: payoutListOffsets(list, commissions, clawbacks, members),
    entries: list.entries.map((entry) => ({
      ...entry,
      recipientName: commissions.find((item) => item.id === entry.commissionId)?.recipientName ?? entry.recipientMemberId,
      recipientAaNumber: aaNumbers.get(entry.recipientMemberId) ?? null,
      saleLabel: customerNames.get(igpCustomer.get(entry.saleId) ?? "") ?? igpLabel.get(entry.saleId) ?? entry.saleId,
    })),
  }));
}

/** Paybacks as they stand today: what an approved list still takes out, or what approving a waiting list would take out. */
function payoutListOffsets(
  list: CommissionPayoutList, commissions: readonly Commission[], clawbacks: readonly CommissionClawback[], members: Awaited<ReturnType<typeof loadMembersFull>>,
): NonNullable<CommissionPayoutList["offsets"]> {
  if (list.approvedAt) {
    return (list.offsets ?? []).map((item) => {
      const clawback = clawbacks.find(({ id }) => id === item.clawbackId);
      return clawback ? { ...item, amountCentavos: offsetTaken(clawback, list.id) } : item;
    });
  }
  const ids = new Set(list.entries.map(({ commissionId }) => commissionId));
  const eligible = commissions.filter((item) => ids.has(item.id) && item.status === "released" && item.releaseDate?.slice(0, 7) === list.month);
  return [...new Set(eligible.map((item) => item.recipientMemberId))].flatMap((recipientMemberId) => {
    const member = members.find(({ id }) => id === recipientMemberId);
    if (!member || member.designation === "OST") return [];
    const payable = eligible.reduce((sum, item) => item.recipientMemberId === recipientMemberId ? sum + item.amountCentavos : sum, 0);
    return planClawbackOffsets(clawbacks.filter((item) => item.recipientMemberId === recipientMemberId), member.clawbackAddendumSignedDate ?? null, payable)
      .map((item) => ({ recipientMemberId, ...item }));
  });
}

const isRetryConflict = (error: unknown): boolean =>
  error instanceof Error && "code" in error && (error as { code?: string }).code === "retry";

async function readMonthLockVersion(month: string): Promise<number> {
  await dbWrite(`mutation($m: String!) { monthLock_upsert(data: { month: $m }) }`, { m: month });
  const read = await dbRead<{ monthLock: { version: number } | null }>(
    `query($m: String!) { monthLock(key: { month: $m }) { version } }`, { m: month });
  return read.monthLock?.version ?? 0;
}

async function loadClosedMonthSnapshot(month: string): Promise<ClosedMonth | null> {
  const read = await dbRead<{ closedMonths: Array<{ snapshot: ClosedMonth | null }> }>(
    `query($m: String!) { closedMonths(where: { month: { eq: $m } }, limit: 1) { snapshot } }`, { m: month });
  return read.closedMonths[0]?.snapshot ?? null;
}

/** Bumps the month's shared optimistic version so edits, preparation, close and approval do not overlap. */
function monthLockFields(alias: string): string[] {
  return [
    `${alias}: monthLock_updateMany(where: { month: { eq: $m }, version: { eq: $lockVersion } }, data: { version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_MONTH")`,
  ];
}

export async function preparePayoutList(actor: Actor, month: string): Promise<CommissionPayoutList> {
  requireOperation(actor, "commission.payout.prepare");
  const clean = month.trim();
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const closed = await listAll<{ month: string }>("closedMonths", "month");
    if (!closed.some((row) => row.month === clean)) throw conflict("month_not_closed", "Close the ready-to-pay month before preparing its payout list.");
    const lockVersion = await readMonthLockVersion(clean);
    const [commissions, lists] = await Promise.all([loadCommissions(), loadCommissionPayoutLists()]);
    const list = payoutListOf(clean, commissions, lists, actor.userId);
    if (!list) throw conflict("nothing_to_list", "No commissions ready to pay are waiting for a payout list in this month.");
    try {
      await transact(actor, {
        variableDefinitions: "$d: CommissionPayoutList_Data!, $m: String!, $lockVersion: Int!",
        fields: [
          ...monthLockFields("monthBump"),
          "list: commissionPayoutList_insert(data: $d)",
        ].join("\n"),
        variables: { d: list.data, m: clean, lockVersion },
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAYOUT_LIST_PREPARED, entityType: "commission", entityId: String(list.data.id), details: { module: "commissions", newValue: clean, relatedRecordIds: list.commissionIds } }],
        markers: { STALE_MONTH: conflict("retry", "The payout list or a commission changed while it was being prepared. Try again.") },
      });
      return (await loadCommissionPayoutList(String(list.data.id)))!;
    } catch (error) {
      if (isRetryConflict(error) && attempt < 3) continue;
      if (isRetryConflict(error)) throw conflict("busy", "This payout list is busy. Try again in a moment.");
      throw error;
    }
  }
  throw conflict("busy", "This payout list is busy. Try again in a moment.");
}

export async function approvePayoutList(actor: Actor, id: string): Promise<CommissionPayoutList> {
  requireOperation(actor, "commission.approve");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const list = await loadCommissionPayoutList(id);
    if (!list) throw notFound("Payout list");
    if (list.approvedAt) throw conflict("already_approved", "This payout list is already approved.");
    const lockVersion = await readMonthLockVersion(list.month);
    const [commissions, clawbacks, members] = await Promise.all([loadCommissions(), loadCommissionClawbacks(), loadMembersFull()]);
    const records = list.entries.map(({ commissionId }) => commissions.find((item) => item.id === commissionId)).filter((item): item is Commission => Boolean(item));
    const eligible = records.filter((item) => item.status === "released" && item.releaseDate?.slice(0, 7) === list.month);
    if (!eligible.length) throw conflict("nothing_eligible", "Every commission on this list is held or cancelled.");
    const staleEntry = list.entries.find((entry) => {
      const commission = commissions.find((item) => item.id === entry.commissionId);
      return commission && (commission.amountCentavos !== entry.amountCentavos || (commission.status === "released" && commission.releaseDate?.slice(0, 7) !== list.month));
    });
    if (staleEntry) throw conflict("list_changed", "A commission on this payout list changed after it was prepared. Refresh before approving.");
    const approvedAt = nowIso();
    // Doc 08 §11.2: the audit flags a self-approval and the roles the same person holds.
    const roles = activeRoles(actor.identity);
    const selfNote = list.preparedBy === actor.userId
      ? `Self-approved: the same person prepared and approved this payout list (roles: ${roles.length ? roles.join(", ") : "none"}).`
      : undefined;
    const effects = commissionEffects();
    for (const [index, commission] of eligible.entries()) {
      const alias = `ap${index}`;
      commissionUpdate(commission.id, alias, "released", { status: "approved", approvedById: actor.userId, approvedAt }, effects, "COMMISSION_CHANGED");
      appendHistoryFx(commission.id, `${alias}r`, eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_APPROVED, selfNote ?? null), effects);
      effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_APPROVED, entityType: "commission", entityId: commission.id, details: { module: "commissions", previousValue: "released", newValue: "approved", ...(selfNote ? { reason: selfNote } : {}), relatedRecordIds: [commission.saleId] } });
    }
    // Paybacks come out of each signed IST's approved payouts, oldest first, capped at what is payable (2026-11-22).
    const offsets: NonNullable<CommissionPayoutList["offsets"]> = [];
    const byMember = new Map(members.map((member) => [member.id, member]));
    for (const memberId of new Set(eligible.map((item) => item.recipientMemberId))) {
      const member = byMember.get(memberId);
      if (!member || member.designation === "OST") continue;
      const payable = eligible.filter((item) => item.recipientMemberId === memberId).reduce((sum, item) => sum + item.amountCentavos, 0);
      const open = clawbacks.filter((item) => item.recipientMemberId === memberId);
      for (const { clawbackId, amountCentavos } of planClawbackOffsets(open, member.clawbackAddendumSignedDate ?? null, payable)) {
        const clawback = open.find((item) => item.id === clawbackId)!;
        clawbackRecoveryFx(effects, actor, clawback, amountCentavos, `PAYOUT-OFFSET:${id}:${clawbackId}`);
        offsets.push({ recipientMemberId: memberId, clawbackId, amountCentavos });
      }
    }
    effects.definitions.push("$listId: UUID!", "$approver: UUID!", "$at: Timestamp!", "$approvedIds: Any!", "$offsets: Any!", "$m: String!", "$lockVersion: Int!");
    effects.variables["listId"] = id;
    effects.variables["approver"] = actor.userId;
    effects.variables["at"] = approvedAt;
    effects.variables["approvedIds"] = eligible.map((item) => item.id);
    effects.variables["offsets"] = offsets;
    effects.variables["m"] = list.month;
    effects.variables["lockVersion"] = lockVersion;
    effects.fields.unshift(...monthLockFields("monthBump"));
    effects.fields.push('list: commissionPayoutList_updateMany(where: { id: { eq: $listId }, approvedAt: { isNull: true } }, data: { approvedById: $approver, approvedAt: $at, approvedCommissionIds: $approvedIds, offsets: $offsets })\nquery @redact { l: commissionPayoutList(id: $listId) @check(expr: "response.list == 1", message: "ALREADY_APPROVED") { id } }');
    effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAYOUT_LIST_APPROVED, entityType: "commission", entityId: id, details: { module: "commissions", previousValue: "prepared", newValue: "approved", ...(selfNote ? { reason: selfNote } : {}), relatedRecordIds: eligible.map((item) => item.id) } });
    try {
      await transact(actor, {
        variableDefinitions: effects.definitions.join(", "),
        fields: effects.fields.join("\n"),
        variables: effects.variables,
        audit: effects.audits,
        markers: {
          ALREADY_APPROVED: conflict("already_approved", "This payout list was approved by someone else."),
          STALE_MONTH: conflict("retry", "The payout list or a commission changed while it was being approved. Try again."),
          COMMISSION_CHANGED: conflict("retry", "A commission changed while the payout list was being approved. Try again."),
          STALE_ROW: conflict("retry", "A payback changed while the payout list was being approved. Try again."),
        },
      });
      return (await loadCommissionPayoutList(id))!;
    } catch (error) {
      if (isRetryConflict(error) && attempt < 3) continue;
      if (isRetryConflict(error)) throw conflict("busy", "This payout list is busy. Try again in a moment.");
      throw error;
    }
  }
  throw conflict("busy", "This payout list is busy. Try again in a moment.");
}

// ---------------------------------------------------------------- clawbacks
export async function clawbacks(actor: Actor): Promise<CommissionClawback[]> {
  requireModuleAction(actor, "commissions", "view");
  if (hasOperationPermission(actor.identity, "commission.approve") || hasOperationPermission(actor.identity, "commission.viewAll")) return loadCommissionClawbacks();
  const memberId = actor.identity.memberId;
  if (!memberId || actor.identity.status !== "active") return [];
  const all = await loadCommissionClawbacks();
  if (hasOperationPermission(actor.identity, "commission.viewTeam")) {
    const visible = await visibleMemberIdsFor(actor);
    return all.filter((item) => item.recipientMemberId === memberId || visible.has(item.recipientMemberId));
  }
  if (hasOperationPermission(actor.identity, "commission.viewOwn")) return all.filter((item) => item.recipientMemberId === memberId);
  return [];
}

export async function recordRecovery(actor: Actor, id: string, input: { amountCentavos: number; reference: string }): Promise<void> {
  requireOperation(actor, "commission.clawback.collect");
  const clawback = await loadClawback(id);
  if (!clawback) throw notFound("Payback");
  const reference = input.reference.trim();
  if (!reference) throw invalid("Enter the payback reference.", { reference: "Enter the payback reference." });
  if (clawback.recoveries.some((entry) => entry.reference.toLowerCase() === reference.toLowerCase())) throw conflict("duplicate_recovery", "This payback was already recorded.");
  if (!Number.isSafeInteger(input.amountCentavos) || input.amountCentavos <= 0 || input.amountCentavos > clawbackBalance(clawback)) {
    throw invalid("Enter an amount above zero and within the remaining balance.", { amountCentavos: "Enter an amount above zero and within the remaining balance." });
  }
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $v: Int!, $r: Any!",
    fields: versionedUpdate("commissionClawback", "row", "id", "v", "recoveries: $r"),
    variables: { id, v: clawback.version ?? 0, r: [...clawback.recoveries, { date: today(), actorId: actor.userId, amountCentavos: input.amountCentavos, reference }] },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CLAWBACK_RECOVERED, entityType: "commission", entityId: clawback.commissionId, details: { module: "commissions", newValue: String(input.amountCentavos), relatedRecordIds: [clawback.saleId, clawback.id] } }],
  });
}

export async function writeOff(actor: Actor, id: string, reason: string): Promise<void> {
  requireOperation(actor, "commission.clawback.writeOff");
  const clawback = await loadClawback(id);
  if (!clawback) throw notFound("Payback");
  const text = reason.trim();
  if (!text) throw invalid("Enter the reason for not collecting this balance.", { reason: "Enter the reason for not collecting this balance." });
  const balance = clawbackBalance(clawback);
  if (balance <= 0) throw conflict("no_open_balance", "This payback has no open balance.");
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $v: Int!, $w: Any!",
    fields: versionedUpdate("commissionClawback", "row", "id", "v", "writeOff: $w"),
    variables: { id, v: clawback.version ?? 0, w: { date: today(), actorId: actor.userId, reason: text } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CLAWBACK_WRITTEN_OFF, entityType: "commission", entityId: clawback.commissionId, details: { module: "commissions", previousValue: String(balance), newValue: "written_off", reason: text, relatedRecordIds: [clawback.saleId, clawback.id] } }],
  });
}

/** The seller was paid back after a stopped sale was restored. The amount is always the full refund due, never one sent by the browser. */
export async function recordRefundPaid(actor: Actor, id: string, input: { date: string; method: string; reference: string }): Promise<void> {
  requireOperation(actor, "commission.payout");
  const clawback = await loadClawback(id);
  if (!clawback) throw notFound("Payback");
  const amountCentavos = clawback.refundDueCentavos ?? 0;
  if (amountCentavos <= 0) throw conflict("no_refund_due", "No refund is due for this payback.");
  if (clawback.refundPaid) throw conflict("refund_recorded", "This refund was already recorded as paid.");
  const sale = clawback.saleId ? await loadSale(clawback.saleId) : null;
  if (sale && ["defaulted", "cancelled", "rescinded", "downgraded"].includes(sale.status)) throw conflict("sale_stopped", "This sale was stopped again. Check with an Administrator before you pay this refund.");
  const [lists, commissions, clawbacks] = await Promise.all([loadCommissionPayoutLists(), loadCommissions(), loadCommissionClawbacks()]);
  if (paybackStillPlanned(clawback, lists, commissions, clawbacks)) {
    throw conflict("payback_not_taken", "Part of this refund was to come out of a payout that was not sent to the seller yet. Record that payout first. If it was held or cancelled, check the amount with an Administrator.");
  }
  if (!parseManilaDateOnly(input.date)) throw invalid("Enter a valid date.", { date: "Enter a valid date." });
  if (input.date > today()) throw invalid("The date paid cannot be in the future.", { date: "The date paid cannot be in the future." });
  if (input.date < clawback.raisedDate) throw invalid("The date paid cannot be before the payback was raised.", { date: "The date paid cannot be before the payback was raised." });
  if (!(PAYOUT_METHODS as readonly string[]).includes(input.method)) throw invalid("Choose a payment method from the list.", { method: "Choose a payment method from the list." });
  const reference = input.reference.trim();
  if (!reference) throw invalid("Enter the payment reference.", { reference: "Enter the payment reference." });
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $v: Int!, $p: Any!",
    fields: versionedUpdate("commissionClawback", "row", "id", "v", "refundPaid: $p"),
    variables: { id, v: clawback.version ?? 0, p: { date: input.date, method: input.method, reference, amountCentavos, actorId: actor.userId, actorName: actor.identity.displayName, at: nowIso() } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_REFUND_PAID, entityType: "commission", entityId: clawback.commissionId, details: { module: "commissions", newValue: String(amountCentavos), relatedRecordIds: [clawback.saleId, clawback.id] } }],
  });
}

/** A mistake in a recorded refund: an Administrator removes it with a reason, and the refund is due again. */
export async function undoRefundPaid(actor: Actor, id: string, reason: string): Promise<void> {
  requireOperation(actor, "commission.clawback.writeOff");
  if (!activeRoles(actor.identity).some((role) => role === "admin" || role === "super_admin")) throw new ApiError(403, "forbidden", "Only an Administrator can undo a paid refund.");
  const clawback = await loadClawback(id);
  if (!clawback) throw notFound("Payback");
  const text = reason.trim();
  if (!text) throw invalid("Enter the reason.", { reason: "Enter the reason." });
  if (!clawback.refundPaid) throw conflict("no_refund_recorded", "No paid refund is recorded for this payback.");
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $v: Int!",
    fields: versionedUpdate("commissionClawback", "row", "id", "v", "refundPaid: null"),
    variables: { id, v: clawback.version ?? 0 },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_REFUND_UNDONE, entityType: "commission", entityId: clawback.commissionId, details: { module: "commissions", previousValue: String(clawback.refundPaid.amountCentavos), newValue: "refund_due", reason: text, relatedRecordIds: [clawback.saleId, clawback.id] } }],
  });
}

// ---------------------------------------------------------------- allowances (doc 08 section 15; comparison only during the parallel run)
export async function allowanceReviews(actor: Actor) {
  requireOperation(actor, "commission.approve");
  const [reviews, members] = await Promise.all([loadAllowanceReviews(), loadMembersFull()]);
  return {
    reviews,
    members: members.flatMap(({ id, displayName, designation, aaNumber }) =>
      (designation === "SM" || designation === "SSM" || designation === "SVD") ? [{ id, name: displayName, aaNumber: aaNumber ?? null, position: designation as "SM" | "SSM" | "SVD" }] : []),
  };
}

export async function assembleAllowanceInputs(actor: Actor, month: string) {
  requireOperation(actor, "commission.approve");
  const [members, vacancyRows, sales, igpRows, payments, adjustmentRows] = await Promise.all([
    loadMembersFull(),
    listAll<{ seatMember: Ref; holderEndDate: string; startDate: string; filledOn: string | null; filledMethod: string | null; filledByMember: Ref }>("seatVacancies", "seatMember { id } holderEndDate startDate filledOn filledMethod filledByMember { id }"),
    listAll<SaleRowLight>("sales", SALE_LIGHT_FIELDS),
    listAll<IgpRowLight>("igpSales", IGP_LIGHT_FIELDS),
    listAll<PaymentLight>("payments", PAYMENT_LIGHT_FIELDS, { where: '{ status: { eq: "verified" } }' }),
    listAll<{ id: string; kind: string; amountCentavos: string; date: string; reason: string; actorId: string; payment: Ref }>("paymentAdjustments", "id kind amountCentavos date reason actorId payment { id }"),
  ]);
  const adjustmentsByPayment = new Map<string, Payment["adjustments"]>();
  for (const row of adjustmentRows) {
    const paymentId = row.payment?.id;
    if (!paymentId) continue;
    const list = adjustmentsByPayment.get(paymentId) ?? [];
    list.push({ id: row.id, kind: row.kind as "reversal" | "refund", amountCentavos: int64ToCentavos(row.amountCentavos), date: row.date, reason: row.reason, actorId: row.actorId });
    adjustmentsByPayment.set(paymentId, list);
  }
  const vacancies: SeatVacancy[] = vacancyRows.map((row) => ({
    id: row.seatMember?.id ?? "", seatMemberId: row.seatMember?.id ?? "", holderEndDate: row.holderEndDate, startDate: row.startDate,
    filledOn: row.filledOn, filledMethod: (row.filledMethod ?? null) as SeatVacancy["filledMethod"], filledByMemberId: row.filledByMember?.id ?? null, recordedBy: "", recordedAt: "",
  }));
  return assembleInputs({
    members: members as never,
    vacancies,
    sales: sales.map(toSaleLight),
    igpSales: igpRows.map(toIgpLight),
    // shortcut: IGP receipts live in the sale details until the IGP payment pipeline exists, so IGP month collections are empty here.
    payments: payments.map((row) => toPaymentLight(row, adjustmentsByPayment.get(row.id) ?? [])),
  }, month.trim());
}

type SaleRowLight = { id: string; productCode: string; valueCentavos: string; status: string; contract: Ref; customer: Ref; sellerMember: Ref; referrerMember: Ref; details: Record<string, unknown> | null };
const SALE_LIGHT_FIELDS = "id productCode valueCentavos status contract { id } customer { id } sellerMember { id } referrerMember { id } details";
const toSaleLight = (row: SaleRowLight) => ({
  ...(row.details ?? {}), id: row.id, productCode: row.productCode, contractId: row.contract?.id ?? "", customerId: row.customer?.id ?? "",
  valueCentavos: int64ToCentavos(row.valueCentavos), status: row.status, sellerMemberId: row.sellerMember?.id ?? null, referrerMemberId: row.referrerMember?.id ?? null,
}) as never;

type IgpRowLight = { id: string; priceCentavos: string; status: string; sellerMember: Ref; referrerMember: Ref; details: Record<string, unknown> | null };
const IGP_LIGHT_FIELDS = "id priceCentavos status sellerMember { id } referrerMember { id } details";
const toIgpLight = (row: IgpRowLight) => ({
  ...(row.details ?? {}), id: row.id, priceCentavos: int64ToCentavos(row.priceCentavos), status: row.status,
  sellerMemberId: row.sellerMember?.id ?? "", referrerMemberId: row.referrerMember?.id ?? null,
}) as never;

type PaymentLight = { id: string; amountCentavos: string; status: string; countedDate: string | null; paidDate: string; verifiedDate: string | null; contract: Ref; details: Record<string, unknown> | null };
const PAYMENT_LIGHT_FIELDS = "id amountCentavos status countedDate paidDate verifiedDate contract { id } details";
const toPaymentLight = (row: PaymentLight, adjustments: Payment["adjustments"]) => ({
  ...(row.details ?? {}), id: row.id, amountCentavos: int64ToCentavos(row.amountCentavos), status: row.status,
  countedDate: row.countedDate ?? undefined, paidDate: row.paidDate, verifiedDate: row.verifiedDate ?? undefined,
  contractId: row.contract?.id ?? "", adjustments, history: [],
}) as never;

export async function saveAllowanceReview(actor: Actor, input: AllowanceReviewInput): Promise<AllowanceReview> {
  requireOperation(actor, "commission.approve");
  const month = input.month.trim();
  if (!parseManilaDateOnly(`${month}-01`)) throw invalid("Enter a valid month.", { month: "Enter a valid month." });
  const closed = await listAll<{ month: string }>("closedMonths", "month");
  if (closed.some((row) => row.month === month)) throw conflict("month_closed", "This month is closed. Its figures are locked.");
  const members = await loadMembersFull();
  const member = members.find((item) => item.id === input.memberId);
  if (!member || (member.designation !== "SM" && member.designation !== "SSM" && member.designation !== "SVD")) {
    throw invalid("Choose an Internal Seller (IST) leader.", { memberId: "Choose an Internal Seller (IST) leader." });
  }
  if (input.workbook && Object.values(input.workbook).some((value) => !Number.isSafeInteger(value) || value < 0)) throw invalid("Enter valid company spreadsheet figures.");
  const previous = (await loadAllowanceReviews()).filter((item) => item.month === month && item.memberId === input.memberId).at(-1);
  const withholdingReason = input.withholdingReason === undefined ? previous?.withholdingReason ?? "" : input.withholdingReason.trim();
  if (withholdingReason !== (previous?.withholdingReason ?? "")) requireOperation(actor, "commission.rates.manage");
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const position = member.designation as "SM" | "SSM" | "SVD";
  const result = calculateAllowances({
    daysInMonth, terms: SHIPPED_ALLOWANCE_TERMS[position], qualifying: input.qualifying, extended: input.extended, withholdBa: Boolean(withholdingReason),
  });
  const id = newId();
  const reviewedAt = nowIso();
  const review: AllowanceReview = {
    id, month, memberId: input.memberId, memberName: member.displayName, position, result,
    qualifying: input.qualifying, extended: input.extended, withholdingReason, withholdBa: Boolean(withholdingReason),
    workbook: input.workbook,
    ...(input.workbook ? { workbookDifferenceReason: input.workbookDifferenceReason?.trim() || undefined } : {}),
    reviewedAt, reviewedBy: actor.userId,
  };
  // A payback is taken from the first review of a month only, so saving the review again never deducts twice.
  const effects = commissionEffects();
  if (!previous && member.clawbackAddendumSignedDate) {
    const payable = result.baCentavos + result.paCentavos + result.pbCentavos;
    const open = await loadClawbacksOfMember(input.memberId);
    let offset = 0;
    for (const { clawbackId, amountCentavos } of planClawbackOffsets(open, member.clawbackAddendumSignedDate, payable)) {
      const clawback = open.find((item) => item.id === clawbackId)!;
      clawbackRecoveryFx(effects, actor, clawback, amountCentavos, `ALLOWANCE-OFFSET:${id}:${clawbackId}`);
      offset += amountCentavos;
    }
    if (offset > 0) review.clawbackOffsetCentavos = offset;
  } else if (previous?.clawbackOffsetCentavos) {
    review.clawbackOffsetCentavos = previous.clawbackOffsetCentavos;
  }
  effects.definitions.push("$d: AllowanceReview_Data!");
  effects.variables["d"] = {
    id, month, memberId: input.memberId, result: review.result,
    inputs: { qualifying: review.qualifying, extended: review.extended, workbook: review.workbook ?? null, withholdingReason, workbookDifferenceReason: review.workbookDifferenceReason ?? null },
    clawbackOffsetCentavos: review.clawbackOffsetCentavos ? centavosToInt64(review.clawbackOffsetCentavos) : null,
    reviewedById: actor.userId, reviewedAt,
  };
  effects.fields.push("review: allowanceReview_insert(data: $d)");
  effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_ALLOWANCE_REVIEWED, entityType: "member", entityId: input.memberId, details: { module: "commissions", previousValue: previous ? JSON.stringify(previous.result) : undefined, newValue: JSON.stringify(result), reason: [withholdingReason, review.workbookDifferenceReason].filter(Boolean).join(" / ") || undefined, relatedRecordIds: [id] } });
  await transact(actor, { variableDefinitions: effects.definitions.join(", "), fields: effects.fields.join("\n"), variables: effects.variables, audit: effects.audits });
  return review;
}

// ---------------------------------------------------------------- commission views and Finance decisions
type ViewContext = { customers: Map<string, string>; contractLabels: Map<string, string>; igpLabels: Map<string, string>; issueDates: Map<string, string>; customerIdOf: Map<string, string> };

async function viewContext(): Promise<ViewContext> {
  const [customers, contracts, igp] = await Promise.all([
    listAll<{ id: string; displayName: string }>("customers", "id displayName"),
    listAll<Pick<ContractRow, "id" | "vipNumber" | "raNumber" | "details">>("contracts", "id vipNumber raNumber details"),
    listAll<{ id: string; seriesNumber: string; date: string }>("igpSales", "id seriesNumber date"),
  ]);
  const rows = await listAll<{ id: string; contract: { customer: Ref } | null; igpSale: { customer: Ref } | null }>("commissions", "id contract { customer { id } } igpSale { customer { id } }");
  const customerIdOf = new Map<string, string>();
  for (const row of rows) {
    const customerId = row.contract?.customer?.id ?? row.igpSale?.customer?.id;
    if (customerId) customerIdOf.set(row.id, customerId);
  }
  return {
    customers: new Map(customers.map((row) => [row.id, row.displayName])),
    contractLabels: new Map(contracts.map((row) => [row.id, row.vipNumber ?? row.raNumber ?? row.id])),
    igpLabels: new Map(igp.map((row) => [row.id, row.seriesNumber])),
    // The day the VIP Number or IGP Series Number was issued, for rows saved before the rate kept it.
    issueDates: new Map([
      ...contracts.flatMap((row) => {
        const date = (row.details as { vipNumberIssuedDate?: unknown } | null)?.vipNumberIssuedDate;
        return typeof date === "string" && parseManilaDateOnly(date) ? [[row.id, date] as const] : [];
      }),
      ...igp.map((row) => [row.id, row.date] as const),
    ]),
    customerIdOf,
  };
}

function viewOf(commission: Commission, context: ViewContext): CommissionView {
  const from = commission.rateEffectiveFrom;
  const wasAdjusted = commission.history.some((entry) => entry.event === BUSINESS_AUDIT_ACTIONS.COMMISSION_ADJUSTED);
  const release = commission.history.find((entry) => entry.event === "COMMISSION_RELEASED");
  const rateEffectivePeriod = from && commission.rateSource !== "override" && !wasAdjusted
    ? { from, until: release?.rateEffectiveUntil }
    : undefined;
  return {
    ...commission,
    rateIssuedOn: commission.rateIssuedOn ?? context.issueDates.get(commission.product === "IGP" ? commission.saleId : commission.contractId),
    rateAdjusted: wasAdjusted,
    rateEffectivePeriod,
    customerName: context.customers.get(context.customerIdOf.get(commission.id) ?? "") ?? "Unknown customer",
    saleReference: commission.product === "IGP" ? context.igpLabels.get(commission.saleId) ?? commission.saleId : context.contractLabels.get(commission.contractId),
    payoutReleaseDate: commission.releaseDate ? payoutReleaseDateFor(commission.releaseDate) : null,
    ...(release?.carriedCentavos ? { carriedCentavos: release.carriedCentavos } : {}),
  };
}

export async function list(actor: Actor): Promise<CommissionView[]> {
  requireModule(actor, "commissions");
  const context = await viewContext();
  const all = await loadCommissions();
  if (hasOperationPermission(actor.identity, "commission.approve") || hasOperationPermission(actor.identity, "commission.viewAll")) {
    return all.map((item) => viewOf(item, context));
  }
  const memberId = actor.identity.memberId;
  if (!memberId || actor.identity.status !== "active") return [];
  if (hasOperationPermission(actor.identity, "commission.viewTeam")) {
    const visible = await visibleMemberIdsFor(actor);
    return all
      .filter((item) => item.recipientMemberId === memberId || visible.has(item.recipientMemberId))
      .map((item) => {
        if (item.recipientMemberId === memberId) return viewOf(item, context);
        // Team views never carry payout reference, method, proof or history (doc 08 section 17.2); a paid one keeps its dates for the totals.
        const payout = item.payout?.confirmedAt
          ? { reference: "", method: null, payoutDate: item.payout.payoutDate, countedDate: item.payout.countedDate, processedBy: "", initiatedAt: "", confirmedAt: item.payout.confirmedAt }
          : null;
        return { ...viewOf(item, context), payout, history: [], previousPayouts: [] };
      });
  }
  if (hasOperationPermission(actor.identity, "commission.viewOwn")) {
    return all.filter((item) => item.recipientMemberId === memberId).map((item) => viewOf(item, context));
  }
  return [];
}

/** Payout proof is fetched only when a detail panel opens, never with a commission list. */
export async function getPayoutEvidence(actor: Actor, id: string): Promise<{ dataUrl: string | null; fileName: string | null }> {
  requireModule(actor, "commissions");
  const row = await loadCommissionPayoutEvidence(id);
  if (!row) throw notFound("Commission");
  if (!mayViewCommissionPayout(actor.identity, row.recipientMemberId)) throw notFound("Commission");
  return { dataUrl: row.dataUrl, fileName: row.fileName };
}

async function loadCommissionForDecision(actor: Actor, id: string): Promise<Commission> {
  const commission = await loadCommission(id);
  if (!commission) throw notFound("Commission");
  if (!hasOperationPermission(actor.identity, "commission.approve")) {
    const memberId = actor.identity.memberId;
    if (!memberId || commission.recipientMemberId !== memberId) throw notFound("Commission");
  }
  return commission;
}

/** The sale behind the commission must still be Confirmed before a payout proceeds (doc 08 section 11). */
async function requireConfirmedSale(commission: Commission): Promise<void> {
  if (commission.product === "IGP") {
    const read = await dbRead<{ igpSale: { status: string; priceCentavos: string; customer: Ref; details: Partial<IgpSale & { receipts: IgpReceipt[] }> | null } | null }>(`query($id: UUID!) { igpSale(id: $id) { status priceCentavos customer { id } details } }`, { id: commission.saleId });
    const sale = read.igpSale;
    if (!sale || sale.status !== "approved") throw conflict("sale_not_confirmed", "The property (IGP) sale is no longer Confirmed.");
    const stageDate = commission.stage === "full" ? "fullPaymentDate" : "stage1Date";
    // The stored date can be older than the receipt that reached the stage, so the approved receipts decide when it is empty.
    const reached = sale.details?.[stageDate] ?? igpMilestones(int64ToCentavos(sale.priceCentavos), sale.details?.thresholdBp ?? 1_000,
      (sale.details?.receipts ?? []).map((receipt) => igpReceiptPayment({ id: commission.saleId, customerId: sale.customer?.id ?? "" }, receipt, receipt.countedDate ?? receipt.paidDate)))[stageDate];
    if (!reached) throw conflict("stage_not_met", "The property (IGP) sale no longer meets the minimum paid.");
    return;
  }
  const sale = await loadSaleForContract(commission.contractId);
  if (!sale || sale.sale.status !== "confirmed") throw conflict("sale_not_confirmed", "The sale is no longer Confirmed, so this payout cannot proceed. Any recorded payout is kept for Finance review.");
}

const rejectUnresolvedPayout = (commission: Commission) => {
  if (commission.payout && !commission.payout.confirmedAt) {
    throw conflict("payout_unresolved", "A payout was recorded for this commission but not confirmed. It cannot be cancelled until Finance resolves that payout.");
  }
};

async function contractMeetsRelease(contractId: string): Promise<boolean> {
  const read = await dbRead<{ contract: { priceCentavos: string } | null }>(`query($id: UUID!) { contract(id: $id) { priceCentavos } }`, { id: contractId });
  if (!read.contract) throw notFound("Contract");
  const sale = await loadSaleForContract(contractId);
  const payments = await loadPaymentsOfContract(contractId, sale?.sale.id ?? null);
  return meetsPayoutRelease({ priceCentavos: int64ToCentavos(read.contract.priceCentavos) }, payments.filter((payment) => payment.status === "verified"));
}

export async function adjust(actor: Actor, id: string, percentBp: number, reason: string): Promise<CommissionView> {
  requireOperation(actor, "commission.approve");
  const text = reason.trim();
  if (!text) throw invalid("A reason is required.", { reason: "A reason is required." });
  if (!Number.isInteger(percentBp) || percentBp < 0 || percentBp > 10_000) throw invalid("Enter a percentage from 0 to 100.", { percentBp: "Enter a percentage from 0 to 100." });
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const commission = await loadCommissionForDecision(actor, id);
    if (commission.status === "paid" || commission.status === "cancelled") throw conflict("not_adjustable", "A paid or cancelled commission cannot be edited here.");
    if (commission.status === "approved" || commission.approvedBy || commission.approvedAt) throw conflict("rate_locked", "This commission is already on an approved payout list, so its rate can no longer change.");
    if (commission.payout) throw conflict("payout_recorded", "A commission with a recorded payout cannot have its rate edited.");
    if (commission.status !== "released" && commission.status !== "on_hold") throw conflict("not_adjustable", "This commission cannot have its rate edited here.");
    let amountCentavos: number;
    try {
      amountCentavos = commissionStageAmount(commission.basisCentavos, percentBp, commission.product ?? "VIP", commission.stage ?? "stage1");
    } catch (error) {
      const message = error instanceof Error ? error.message : "This percentage does not produce a whole number of centavos.";
      throw invalid(message, { percentBp: message });
    }
    const carriedCentavos = carriedCentavosOf(commission);
    if (carriedCentavos > amountCentavos) {
      const message = "The old number already paid more than this rate gives. Finance must decide.";
      throw invalid(message, { percentBp: message });
    }
    amountCentavos -= carriedCentavos;
    const releaseMonth = commission.releaseDate?.slice(0, 7) ?? null;
    const lockMonth = releaseMonth ?? `commission:${commission.id}`;
    const lockVersion = await readMonthLockVersion(lockMonth);
    const [lists, closedSnapshot] = await Promise.all([
      loadCommissionPayoutLists(),
      releaseMonth ? loadClosedMonthSnapshot(releaseMonth) : Promise.resolve(null),
    ]);
    if (lists.some((list) => list.approvedAt && (list.approvedCommissionIds?.includes(id) || list.entries.some((entry) => entry.commissionId === id)))) {
      throw conflict("rate_locked", "This commission is already on an approved payout list, so its rate can no longer change.");
    }
    const preparedLists = lists.filter((list) => !list.approvedAt && list.entries.some((entry) => entry.commissionId === id));
    const nextClosedSnapshot = releaseMonth && closedSnapshot && typeof closedSnapshot.releasedCommissionCentavos === "number"
      ? { ...closedSnapshot, releasedCommissionCentavos: closedSnapshot.releasedCommissionCentavos + (amountCentavos - commission.amountCentavos) }
      : null;
    const previous = `${commission.percentBp}bp / ${commission.amountCentavos}`;
    const history = eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_ADJUSTED, text);
    const variableDefinitions = [
      "$id: UUID!", "$bp: Int!", "$amt: Int64!", "$h: Any!", "$prevBp: Int!", "$prevAmt: Int64!", "$m: String!", "$lockVersion: Int!",
    ];
    const variables: Record<string, unknown> = {
      id, bp: percentBp, amt: centavosToInt64(amountCentavos), h: history,
      prevBp: commission.percentBp, prevAmt: centavosToInt64(commission.amountCentavos), m: lockMonth, lockVersion,
    };
    const fields = [
      ...monthLockFields("monthBump"),
      'row: commission_updateMany(where: { id: { eq: $id }, status: { in: ["released", "on_hold"] }, approvedById: { isNull: true }, approvedAt: { isNull: true }, payoutInitiatedAt: { isNull: true }, payoutConfirmedAt: { isNull: true }, percentBp: { eq: $prevBp }, amountCentavos: { eq: $prevAmt } }, data: { percentBp: $bp, amountCentavos: $amt, history: $h }) @check(expr: "this == 1", message: "STALE_COMMISSION")',
    ];
    if (nextClosedSnapshot && releaseMonth) {
      variableDefinitions.push("$cm: String!", "$cs: Any!");
      variables.cm = releaseMonth;
      variables.cs = nextClosedSnapshot;
      fields.push('closedMonth: closedMonth_updateMany(where: { month: { eq: $cm } }, data: { snapshot: $cs }) @check(expr: "this == 1", message: "STALE_MONTH")');
    }
    preparedLists.forEach((list, index) => {
      const alias = `pl${index}`;
      variableDefinitions.push(`$${alias}Id: UUID!`, `$${alias}Entries: Any!`);
      variables[`${alias}Id`] = list.id;
      variables[`${alias}Entries`] = list.entries.map((entry) => entry.commissionId === id ? { ...entry, amountCentavos } : entry);
      fields.push(`${alias}: commissionPayoutList_updateMany(where: { id: { eq: $${alias}Id }, approvedAt: { isNull: true } }, data: { entries: $${alias}Entries }) @check(expr: "this == 1", message: "LIST_APPROVED")`);
    });
    try {
      await transact(actor, {
        variableDefinitions: variableDefinitions.join(", "),
        fields: fields.join("\n"),
        variables,
        audit: [{
          action: BUSINESS_AUDIT_ACTIONS.COMMISSION_ADJUSTED, entityType: "commission", entityId: id,
          details: {
            module: "commissions", previousValue: previous, newValue: `${percentBp}bp / ${amountCentavos}`, reason: text,
            relatedRecordIds: [commission.saleId, ...preparedLists.map((list) => list.id)],
            ...(nextClosedSnapshot && releaseMonth ? { closedMonth: releaseMonth, closedMonthPreviousValue: String(closedSnapshot!.releasedCommissionCentavos), closedMonthNewValue: String(nextClosedSnapshot.releasedCommissionCentavos) } : {}),
          },
        }],
        markers: {
          STALE_MONTH: conflict("retry", "The payout list or month changed while the rate was being saved. Try again."),
          STALE_COMMISSION: conflict("retry", "This commission changed while the rate was being saved. Try again."),
          LIST_APPROVED: conflict("list_approved", "This commission's payout list was approved while you were working. Reload and try again."),
        },
      });
      return viewOf((await loadCommission(id))!, await viewContext());
    } catch (error) {
      if (isRetryConflict(error) && attempt < 5) continue;
      if (isRetryConflict(error)) throw conflict("busy", "This commission is busy. Try again in a moment.");
      throw error;
    }
  }
  throw conflict("busy", "This commission is busy. Try again in a moment.");
}

export async function resolveHold(actor: Actor, id: string, action: "keep" | "cancel" | "restore", reason: string): Promise<CommissionView> {
  requireOperation(actor, "commission.approve");
  const text = reason.trim();
  if (!text) throw invalid("A reason is required.", { reason: "A reason is required." });
  const commission = await loadCommissionForDecision(actor, id);
  if (commission.status !== "on_hold") throw conflict("not_held", "Only a held commission can be resolved.");
  if (action === "restore") {
    await requireConfirmedSale(commission);
    if (commission.releaseDate && !commission.holdTrigger && !commission.releaseRestorable) throw conflict("review_required", "This commission requires a separate financial review.");
    if (commission.product !== "IGP" && commission.releaseDate && !(await contractMeetsRelease(commission.contractId))) {
      throw conflict("release_not_met", "The sale must meet the minimum paid before the hold can be restored.");
    }
  } else if (action === "cancel") {
    rejectUnresolvedPayout(commission);
  }
  const history = eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_HOLD_RESOLVED, `${action}: ${text}`);
  const effects = commissionEffects();
  const payoutOffsets = action === "keep" ? undefined : await loadPayoutOffsets([commission]);
  if (action === "restore") {
    commissionUpdate(commission.id, "rho", "on_hold", { status: commission.approvedAt || commission.approvedBy ? "approved" : "released", holdReason: null, holdTrigger: null }, effects);
    appendHistoryFx(commission.id, "rhoh", history, effects);
  } else if (action === "cancel") {
    commissionUpdate(commission.id, "rho", "on_hold", { status: "cancelled" }, effects);
    appendHistoryFx(commission.id, "rhoh", history, effects);
  } else {
    appendHistoryFx(commission.id, "rhoh", history, effects);
  }
  if (action !== "keep") {
    commission.status = action === "cancel" ? "cancelled" : commission.approvedAt || commission.approvedBy ? "approved" : "released";
    settlePayoutOffsetsFx(effects, actor, payoutOffsets, [commission]);
  }
  effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_HOLD_RESOLVED, entityType: "commission", entityId: id, details: { module: "commissions", previousValue: "on_hold", newValue: action === "cancel" ? "cancelled" : action === "restore" ? "restored" : "kept", reason: text } });
  await transact(actor, { variableDefinitions: effects.definitions.join(", "), fields: effects.fields.join("\n"), variables: effects.variables, audit: effects.audits });
  return viewOf((await loadCommission(id))!, await viewContext());
}

export async function cancel(actor: Actor, id: string, reason: string): Promise<CommissionView> {
  requireOperation(actor, "commission.approve");
  const text = reason.trim();
  if (!text) throw invalid("A reason is required.", { reason: "A reason is required." });
  const commission = await loadCommissionForDecision(actor, id);
  if (commission.status === "paid" || commission.status === "cancelled") throw conflict("not_cancellable", "A paid or cancelled commission cannot be cancelled here.");
  rejectUnresolvedPayout(commission);
  const history = eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_CANCELLED, text);
  const effects = commissionEffects();
  const payoutOffsets = await loadPayoutOffsets([commission]);
  const previous = commission.status;
  commission.status = "cancelled";
  settlePayoutOffsetsFx(effects, actor, payoutOffsets, [commission]);
  await transact(actor, {
    variableDefinitions: ["$id: UUID!", "$h: Any!", ...effects.definitions].join(", "),
    fields: ['row: commission_updateMany(where: { id: { eq: $id }, status: { in: ["released", "approved", "on_hold"] } }, data: { status: "cancelled", history: $h })\nquery @redact { c: commission(id: $id) @check(expr: "response.row == 1", message: "NOT_CANCELLABLE") { id } }', ...effects.fields].join("\n"),
    variables: { id, h: history, ...effects.variables },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_CANCELLED, entityType: "commission", entityId: id, details: { module: "commissions", previousValue: previous, newValue: "cancelled", reason: text } }, ...effects.audits],
    markers: { NOT_CANCELLABLE: conflict("not_cancellable", "This commission can no longer be cancelled.") },
  });
  return viewOf((await loadCommission(id))!, await viewContext());
}

export async function recordPayout(actor: Actor, id: string, input: { reference: string; method?: string | null; payoutDate: string; evidenceFileName?: string; evidenceDataUrl?: string }): Promise<CommissionView> {
  requireOperation(actor, "commission.payout");
  const commission = await loadCommissionForDecision(actor, id);
  if (commission.status !== "approved") throw conflict("not_approved", "Only an approved commission can be paid out.");
  if (commission.payout) throw conflict("payout_recorded", "A payout was already recorded. Duplicate payouts are not allowed.");
  await requireConfirmedSale(commission);
  if (commission.product !== "IGP" && !(await contractMeetsRelease(commission.contractId))) {
    throw conflict("release_not_met", "Commission pays out once 40% of the contract value is Finance-verified.");
  }
  const releaseDate = commission.releaseDate ? payoutReleaseDateFor(commission.releaseDate) : null;
  if (!releaseDate) throw conflict("no_release_date", "Finance must check the receipt and verification dates before recording this payout.");
  if (today() < releaseDate) throw conflict("payout_early", `Commission payout opens on ${releaseDate}, after the month it became ready to pay.`);
  const reference = input.reference.trim();
  if (!reference) throw invalid("Enter the payment reference.", { reference: "Enter the payment reference." });
  const method = input.method?.trim();
  if (method && !(PAYOUT_METHODS as readonly string[]).includes(method)) throw invalid("Choose a payment method from the list.", { method: "Choose a payment method from the list." });
  if (!parseManilaDateOnly(input.payoutDate)) throw invalid("Enter a valid payout date.", { payoutDate: "Enter a valid payout date." });
  if (input.payoutDate < releaseDate) throw invalid("The payout date must be on or after the ready-to-pay date.", { payoutDate: "The payout date must be on or after the ready-to-pay date." });
  if (input.payoutDate > today()) throw invalid("The payout date cannot be in the future.", { payoutDate: "The payout date cannot be in the future." });
  if (!method || !input.evidenceFileName?.trim()) throw invalid("Enter the payment method and attach proof of payment.", { method: "Enter the payment method.", evidenceFileName: "Attach proof of payment." });
  const history = eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_PAYOUT_RECORDED);
  const closed = await listAll<{ month: string }>("closedMonths", "month");
  const countedDate = firstOpenDate(closed, input.payoutDate);
  // shortcut: the proof image is kept with the payout as a data URL, so the detail view can show it.
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $ref: String!, $m: String, $d: Date!, $cd: Date!, $by: UUID!, $at: Timestamp!, $fn: String!, $pe: Any, $h: Any!",
    fields: 'row: commission_updateMany(where: { id: { eq: $id }, status: { eq: "approved" }, payoutInitiatedAt: { isNull: true } }, data: { payoutReference: $ref, payoutMethod: $m, payoutDate: $d, payoutCountedDate: $cd, payoutProcessedById: $by, payoutInitiatedAt: $at, payoutEvidenceFileName: $fn, payoutEvidence: $pe, history: $h })\nquery @redact { c: commission(id: $id) @check(expr: "response.row == 1", message: "PAYOUT_TAKEN") { id } }',
    variables: { id, ref: reference, m: method, d: input.payoutDate, cd: countedDate, by: actor.userId, at: nowIso(), fn: input.evidenceFileName.trim(), pe: input.evidenceDataUrl ? { dataUrl: input.evidenceDataUrl } : null, h: history },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAYOUT_RECORDED, entityType: "commission", entityId: id, details: { module: "commissions", newValue: "payout_initiated" } }],
    markers: { PAYOUT_TAKEN: conflict("payout_recorded", "A payout was recorded for this commission by someone else. Duplicate payouts are not allowed.") },
  });
  return viewOf((await loadCommission(id))!, await viewContext());
}

/**
 * Owner decision 2026-12-08 (doc 08 amendment): a commission that the 40% rule has already released can be paid at once,
 * outside the month-end payout list. One step records the payout and marks it Paid. Paybacks owed by a signed IST come
 * out first, oldest first, never below zero (same rule as the payout list). An early-paid commission is no longer
 * "released", so no later payout list picks it up.
 */
export async function payEarly(
  actor: Actor,
  id: string,
  input: { reference: string; method: string; payoutDate: string; reason: string; evidenceFileName?: string; evidenceDataUrl?: string },
): Promise<{ commission: CommissionView; paybackCentavos: number }> {
  requireOperation(actor, "commission.payout.early");
  const commission = await loadCommission(id);
  if (!commission) throw notFound("Commission");
  if (commission.payout || commission.status === "paid") throw conflict("payout_recorded", "This commission was already paid out. Duplicate payouts are not allowed.");
  if (commission.status !== "released") throw conflict("not_released", "Only a commission that is released and not yet on a payout list can be paid early.");
  await requireConfirmedSale(commission);
  if (commission.product !== "IGP" && !(await contractMeetsRelease(commission.contractId))) {
    throw conflict("release_not_met", "Commission pays out once 40% of the contract value is Finance-verified.");
  }
  if (!commission.releaseDate) throw conflict("no_release_date", "Finance must check the receipt and verification dates before paying this commission.");
  const reference = input.reference.trim();
  if (!reference) throw invalid("Enter the payment reference.", { reference: "Enter the payment reference." });
  const method = input.method.trim();
  if (!(PAYOUT_METHODS as readonly string[]).includes(method)) throw invalid("Choose a payment method from the list.", { method: "Choose a payment method from the list." });
  const reason = input.reason.trim();
  if (!reason) throw invalid("Enter the reason for paying early.", { reason: "Enter the reason for paying early." });
  if (!parseManilaDateOnly(input.payoutDate)) throw invalid("Enter a valid payout date.", { payoutDate: "Enter a valid payout date." });
  if (input.payoutDate < commission.releaseDate) throw invalid("The payout date must be on or after the date the commission was released.", { payoutDate: "The payout date must be on or after the date the commission was released." });
  if (input.payoutDate > today()) throw invalid("The payout date cannot be in the future.", { payoutDate: "The payout date cannot be in the future." });

  // Paybacks owed by this seller come out first (a signed IST only; an OST is collected directly).
  const [members, allClawbacks] = await Promise.all([loadMembersFull(), loadCommissionClawbacks()]);
  const recipient = members.find((member) => member.id === commission.recipientMemberId);
  const offsets = recipient && recipient.designation !== "OST"
    ? planClawbackOffsets(allClawbacks.filter((item) => item.recipientMemberId === commission.recipientMemberId), recipient.clawbackAddendumSignedDate ?? null, commission.amountCentavos)
    : [];
  const paybackCentavos = offsets.reduce((sum, item) => sum + item.amountCentavos, 0);
  const at = nowIso();
  const history = [
    ...(commission.history ?? []),
    { at, actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAYOUT_RECORDED, note: `Paid early. Reason: ${reason}` },
    { at, actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAID, note: paybackCentavos ? `Payback taken out: ${paybackCentavos} centavos.` : null },
  ];
  const fileName = input.evidenceFileName?.trim() || null;
  // The payout's counted month is locked like a receipt approval's: a month that closed meanwhile is read again.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const closed = await listAll<{ month: string }>("closedMonths", "month");
    const countedDate = firstOpenDate(closed, input.payoutDate);
    const effects = commissionEffects();
    for (const { clawbackId, amountCentavos } of offsets) {
      const clawback = allClawbacks.find((item) => item.id === clawbackId)!;
      clawbackRecoveryFx(effects, actor, clawback, amountCentavos, `EARLY-PAYOUT-OFFSET:${id}:${clawbackId}`);
    }
    try {
      await transact(actor, {
        variableDefinitions: ["$id: UUID!", "$ref: String!", "$m: String!", "$d: Date!", "$cd: Date!", "$cm: String!", "$by: UUID!", "$at: Timestamp!", "$fn: String", "$pe: Any", "$h: Any!", ...effects.definitions].join(", "),
        fields: [
          "monthLock: monthLock_upsert(data: { month: $cm })",
          "monthBump: monthLock_updateMany(where: { month: { eq: $cm }, closedAt: { isNull: true } }, data: { version_update: { inc: 1 } })",
          'row: commission_updateMany(where: { id: { eq: $id }, status: { eq: "released" }, payoutInitiatedAt: { isNull: true } }, data: { status: "paid", approvedById: $by, approvedAt: $at, payoutReference: $ref, payoutMethod: $m, payoutDate: $d, payoutCountedDate: $cd, payoutProcessedById: $by, payoutInitiatedAt: $at, payoutConfirmedAt: $at, payoutEvidenceFileName: $fn, payoutEvidence: $pe, history: $h })',
          ...effects.fields,
          'query @redact { m: monthLock(key: { month: $cm }) @check(expr: "response.monthBump == 1", message: "MONTH_CLOSED") { month } c: commission(id: $id) @check(expr: "response.row == 1", message: "ALREADY_DECIDED") { id } }',
        ].join("\n"),
        variables: { id, ref: reference, m: method, d: input.payoutDate, cd: countedDate, cm: countedDate.slice(0, 7), by: actor.userId, at, fn: fileName, pe: input.evidenceDataUrl ? { dataUrl: input.evidenceDataUrl } : null, h: history, ...effects.variables },
        audit: [
          { action: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAYOUT_RECORDED, entityType: "commission", entityId: id, details: { module: "commissions", previousValue: "released", newValue: "payout_initiated", reason: `Paid early: ${reason}` } },
          { action: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAID, entityType: "commission", entityId: id, details: { module: "commissions", previousValue: "released", newValue: "paid", reason: `Paid early: ${reason}` } },
          ...effects.audits,
        ],
        markers: {
          ALREADY_DECIDED: conflict("already_decided", "This commission was decided by someone else, so it was not paid again."),
          MONTH_CLOSED: conflict("retry", "The month closed while this payout was being recorded."),
        },
      });
      return { commission: viewOf((await loadCommission(id))!, await viewContext()), paybackCentavos };
    } catch (error) {
      if (error instanceof Error && "code" in error && (error as { code: string }).code === "retry" && attempt < 2) continue;
      throw error;
    }
  }
  throw conflict("busy", "This payout is busy. Try again in a moment.");
}

export async function confirmPayout(actor: Actor, id: string): Promise<CommissionView> {
  requireOperation(actor, "commission.payout");
  const commission = await loadCommissionForDecision(actor, id);
  if (!commission.payout) throw conflict("no_payout", "Record a payout before confirming it was paid out.");
  if (commission.payout.confirmedAt) throw conflict("already_confirmed", "This payout was already confirmed as paid out.");
  if (commission.status !== "approved" && commission.status !== "on_hold") throw conflict("not_confirmable", "Only an approved or held commission with an initiated payout can be confirmed.");
  if (commission.status === "approved") await requireConfirmedSale(commission);
  const history = eventOf(commission, actor.userId, BUSINESS_AUDIT_ACTIONS.COMMISSION_PAID);
  // A property sale cancelled at this moment holds the row, and a held row that is paid must raise its payback.
  const sameStatus = commission.product === "IGP" ? `status: { eq: "${commission.status}" }, ` : "";
  // The payout's counted month is locked like a receipt approval's: a month that closed meanwhile refuses the
  // confirmation, and it is read again and counted in the first open month.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const closed = await listAll<{ month: string }>("closedMonths", "month");
    const countedDate = firstOpenDate(closed, commission.payout.payoutDate);
    // Confirming a payout on a held commission treats it as paid and raises the clawback in the same transaction (doc 08 §11.6).
    const effects = commissionEffects();
    if (commission.status === "on_hold") {
      const state = await loadSaleCommissionState(commission.saleId);
      const held = state.commissions.find((item) => item.id === commission.id);
      if (held) {
        held.status = "paid";
        held.payout = commission.payout;
        // A hold saved at the same moment as this payout can have opened a payback the payout already carried; it is taken again.
        settlePayoutOffsetsFx(effects, actor, state.payoutOffsets, [held]);
        if (commission.holdTrigger) applyCommissionTriggerFx(effects, actor, state, { saleId: commission.saleId, trigger: commission.holdTrigger, date: today(), stages: [commission.stage ?? "stage1"] });
      }
    }
    try {
      await transact(actor, {
        variableDefinitions: ["$id: UUID!", "$at: Timestamp!", "$cd: Date!", "$cm: String!", "$h: Any!", ...effects.definitions].join(", "),
        fields: [
          "monthLock: monthLock_upsert(data: { month: $cm })",
          "monthBump: monthLock_updateMany(where: { month: { eq: $cm }, closedAt: { isNull: true } }, data: { version_update: { inc: 1 } })",
          `row: commission_updateMany(where: { id: { eq: $id }, ${sameStatus}payoutInitiatedAt: { isNull: false }, payoutConfirmedAt: { isNull: true } }, data: { status: "paid", payoutConfirmedAt: $at, payoutCountedDate: $cd, history: $h })`,
          ...effects.fields,
          'query @redact { m: monthLock(key: { month: $cm }) @check(expr: "response.monthBump == 1", message: "MONTH_CLOSED") { month } c: commission(id: $id) @check(expr: "response.row == 1", message: "ALREADY_DECIDED") { id } }',
        ].join("\n"),
        variables: { id, at: nowIso(), cd: countedDate, cm: countedDate.slice(0, 7), h: history, ...effects.variables },
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAID, entityType: "commission", entityId: id, details: { module: "commissions", previousValue: commission.status, newValue: "paid" } }, ...effects.audits],
        markers: {
          ALREADY_DECIDED: conflict("already_decided", "This payout was decided by someone else."),
          MONTH_CLOSED: conflict("retry", "The month closed while this payout was being confirmed."),
        },
      });
      return viewOf((await loadCommission(id))!, await viewContext());
    } catch (error) {
      if (error instanceof Error && "code" in error && (error as { code: string }).code === "retry" && attempt < 2) continue;
      throw error;
    }
  }
  throw conflict("busy", "This payout is busy. Try again in a moment.");
}

/** Doc 08 §11.6: record every ready commission on an approved list with one payout instruction; failures are skipped and reported. */
export async function recordBulkPayout(actor: Actor, listId: string, input: { reference: string; method?: string | null; payoutDate: string; evidenceFileName?: string; evidenceDataUrl?: string }): Promise<{ recorded: number; skipped: { commissionId: string; reason: string }[] }> {
  requireOperation(actor, "commission.payout");
  const list = await loadCommissionPayoutList(listId);
  if (!list || !list.approvedAt) throw conflict("list_not_approved", "Approve the payout list before recording its payouts.");
  const result = { recorded: 0, skipped: [] as { commissionId: string; reason: string }[] };
  for (const commissionId of list.approvedCommissionIds ?? list.entries.map((entry) => entry.commissionId)) {
    try {
      await recordPayout(actor, commissionId, input);
      result.recorded += 1;
    } catch (error) {
      result.skipped.push({ commissionId, reason: error instanceof Error ? error.message : "The payout could not be recorded." });
    }
  }
  return result;
}

/** Doc 08 §11.6: confirm the recorded disbursements at once; a held commission is never confirmed in bulk. */
export async function confirmBulkPayout(actor: Actor, listId: string): Promise<{ confirmed: number; skipped: { commissionId: string; reason: string }[] }> {
  requireOperation(actor, "commission.payout");
  const list = await loadCommissionPayoutList(listId);
  if (!list || !list.approvedAt) throw conflict("list_not_approved", "Approve the payout list before confirming its payouts.");
  const commissions = await loadCommissions();
  const result = { confirmed: 0, skipped: [] as { commissionId: string; reason: string }[] };
  for (const commissionId of list.approvedCommissionIds ?? list.entries.map((entry) => entry.commissionId)) {
    const commission = commissions.find((item) => item.id === commissionId);
    if (!commission || commission.status !== "approved" || !commission.payout || commission.payout.confirmedAt) {
      result.skipped.push({ commissionId, reason: commission?.status === "on_hold" ? "Held commissions are never confirmed in bulk." : "Only an approved commission with an unconfirmed payout can be confirmed." });
      continue;
    }
    try {
      await confirmPayout(actor, commissionId);
      result.confirmed += 1;
    } catch (error) {
      result.skipped.push({ commissionId, reason: error instanceof Error ? error.message : "The payout could not be confirmed." });
    }
  }
  return result;
}

export async function voidPayout(actor: Actor, id: string, reason: string): Promise<CommissionView> {
  requireOperation(actor, "commission.payout");
  requireModuleAction(actor, "commissions", "delete");
  const text = reason.trim();
  if (!text) throw invalid("Enter a reason for voiding the payout.", { reason: "Enter a reason for voiding the payout." });
  const commission = await loadCommissionForDecision(actor, id);
  if (commission.status !== "on_hold" || !commission.payout || commission.payout.confirmedAt) throw conflict("not_voidable", "Only an unconfirmed payout on a held commission can be voided.");
  const voidedPayouts = [...(commission.previousPayouts ?? []), { ...commission.payout, voidedAt: nowIso(), voidedBy: actor.userId, reason: text }];
  const history = eventOf(commission, actor.userId, "COMMISSION_PAYOUT_VOIDED", text);
  const effects = commissionEffects();
  const payoutOffsets = await loadPayoutOffsets([commission]);
  commission.payout = null;
  settlePayoutOffsetsFx(effects, actor, payoutOffsets, [commission]);
  await transact(actor, {
    variableDefinitions: ["$id: UUID!", "$vp: Any!", "$h: Any!", ...effects.definitions].join(", "),
    fields: ['row: commission_updateMany(where: { id: { eq: $id }, status: { eq: "on_hold" }, payoutConfirmedAt: { isNull: true }, payoutInitiatedAt: { isNull: false } }, data: { payoutReference: null, payoutMethod: null, payoutDate: null, payoutCountedDate: null, payoutProcessedById: null, payoutInitiatedAt: null, payoutEvidenceFileName: null, payoutEvidence: null, voidedPayouts: $vp, history: $h })\nquery @redact { c: commission(id: $id) @check(expr: "response.row == 1", message: "NOT_VOIDABLE") { id } }', ...effects.fields].join("\n"),
    variables: { id, vp: voidedPayouts, h: history, ...effects.variables },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMMISSION_PAYOUT_VOIDED, entityType: "commission", entityId: id, details: { module: "commissions", previousValue: "payout_initiated", newValue: "voided", reason: text } }, ...effects.audits],
    markers: { NOT_VOIDABLE: conflict("not_voidable", "This payout was decided by someone else.") },
  });
  return viewOf((await loadCommission(id))!, await viewContext());
}
