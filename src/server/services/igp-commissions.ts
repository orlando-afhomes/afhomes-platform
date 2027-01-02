import "server-only";
import type { IgpSaleCommission } from "@/data/contracts/igp-repository";
import { resolveIssuanceCommissionRates } from "@/modules/commissions/rate-schedule";
import type { Commission, CommissionClawbackTrigger, CommissionRatePeriod, CommissionRateSetting, CommissionStage, FrozenCommissionRate } from "@/modules/commissions/types";
import { firstOpenDate } from "@/modules/finance/month-close";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { igpCommissionReview, igpSalePlan, igpReviewReason, igpStageKey, type IgpCommissionHistory, type IgpStageReached } from "@/modules/igp/commissions";
import type { IgpSale } from "@/modules/igp/types";
import type { Designation } from "@/modules/organization/types";
import type { Actor } from "@/server/auth/actor";
import { dbRead, listAll } from "@/server/db";
import { loadCommissionClawbacks, loadCommissionRatePeriods, loadCommissionRateSettings, loadCommissions, loadMemberDesignations } from "@/server/repositories/records";
import { applyCommissionTriggerFx, loadSaleCommissionState, releaseCommissionsFx, type CommissionEffects, type CommissionState } from "@/server/services/commissions";
import { conflict, today } from "@/server/services/common";
import { switchedOn } from "@/server/services/vip-work/store";

/**
 * Property (IGP) seller commission on the server (doc 14 §8). Every helper adds to the caller's own transaction, so a sale change
 * and its commission are saved together or not at all. Creating commission waits for the company's switch; holds and paybacks never do.
 */
export const igpCommissionsOn = () => switchedOn("AFHOMES_IGP_COMMISSION_LIVE");

export const IGP_COMMISSION_MARKERS = {
  STALE_COMMISSION: conflict("igp_commission_changed", "A commission of this sale changed while you were working. Reload and try again."),
  MONTH_CLOSED: conflict("month_closed", "The month closed while you were working. Try again."),
};

export type IgpCommissionRecord = { state: CommissionState; history: IgpCommissionHistory };

const historyOf = (state: Pick<CommissionState, "commissions" | "clawbacks">, knownMemberIds: ReadonlySet<string>, earlierIds: string[], earlierStages: IgpStageReached): IgpCommissionHistory =>
  ({ commissions: state.commissions, clawbacks: state.clawbacks, earlierIds, earlierStages, knownMemberIds });

type ReplacedDetails = { replacesId?: string | null; stage1Date?: string | null; fullPaymentDate?: string | null };

/** Follows the numbers this sale replaced. A replaced number shows no stage in the register, so its saved dates are read. */
async function replacedNumbers(sale: Pick<IgpSale, "id" | "replacesId">, detailsOf: (id: string) => Promise<ReplacedDetails | null> | ReplacedDetails | null) {
  const earlierIds: string[] = [];
  const earlierStages: IgpStageReached = { stage1: false, full: false };
  let id = sale.replacesId;
  while (id && id !== sale.id && !earlierIds.includes(id)) {
    const details = await detailsOf(id);
    if (!details) break;
    earlierIds.push(id);
    earlierStages.stage1 ||= Boolean(details.stage1Date);
    earlierStages.full ||= Boolean(details.fullPaymentDate);
    id = details.replacesId ?? null;
  }
  return { earlierIds, earlierStages };
}

/** The commission of one sale and of every number it replaced, as stored now. */
export async function loadIgpCommissionRecord(sale: Pick<IgpSale, "id" | "replacesId">): Promise<IgpCommissionRecord> {
  const { earlierIds, earlierStages } = await replacedNumbers(sale, async (id) =>
    (await dbRead<{ igpSale: { details: ReplacedDetails | null } | null }>("query($id: UUID!) { igpSale(id: $id) { details } }", { id })).igpSale?.details ?? null);
  const state = await loadSaleCommissionState(sale.id, earlierIds);
  return { state, history: historyOf(state, new Set(state.members.keys()), earlierIds, earlierStages) };
}

const stageDateOf = (sale: IgpSale, stage: CommissionStage) => stage === "stage1" ? sale.stage1Date : sale.fullPaymentDate;

/**
 * Creates the due commissions of the given stages and returns what still needs a review. `floor` is the earliest release date.
 * A stage an earlier number already reached without a row may have been paid outside the system, so only Create Commissions
 * (`checked`) creates it. `lockedMonth` is a month the caller already locks.
 */
export function releaseIgpCommissionsFx(
  fx: CommissionEffects, actor: Actor, record: IgpCommissionRecord, sale: IgpSale,
  options: { stages: readonly CommissionStage[]; floor?: string; lockedMonth?: string; checked?: boolean },
): string | null {
  const { state, history } = record;
  const due = igpSalePlan(sale, history).due.filter((item) => options.stages.includes(item.stage) && (options.checked || !item.checkFirst));
  if (due.length) {
    const closed = state.closedMonths.map((month) => ({ month }));
    const releaseDate = (stage: CommissionStage) => {
      const reached = due.some((item) => item.stage === stage) ? stageDateOf(sale, stage) : null;
      return reached ? firstOpenDate(closed, options.floor && options.floor > reached ? options.floor : reached) : null;
    };
    const dates = { stage1Date: releaseDate("stage1"), fullPaymentDate: releaseDate("full") };
    releaseCommissionsFx(fx, actor, state, {
      saleId: sale.id, contractId: "", product: "IGP", valueCentavos: sale.priceCentavos, ...dates,
      rates: sale.commissionRates.filter((rate) => due.some((item) => item.role === rate.role && item.memberId === rate.memberId)),
      carried: new Map(due.map((item) => [igpStageKey(item.role, item.memberId, item.stage), item.carriedCentavos])),
    });
    lockReleaseMonthsFx(fx, [dates.stage1Date, dates.fullPaymentDate], options.lockedMonth);
  }
  // The new rows are in the state now, so this names only what is still missing.
  return igpCommissionReview(sale, history);
}

/** The release months stay open until the rows are saved, so a closing month never misses them. */
function lockReleaseMonthsFx(fx: CommissionEffects, dates: readonly (string | null)[], lockedMonth?: string): void {
  const months = [...new Set(dates.flatMap((date) => date ? [date.slice(0, 7)] : []))].filter((month) => month !== lockedMonth).sort();
  months.forEach((month, index) => {
    fx.definitions.push(`$rm${index}: String!`);
    fx.variables[`rm${index}`] = month;
    fx.fields.push(
      `rm${index}: monthLock_upsert(data: { month: $rm${index} })`,
      `rm${index}b: monthLock_updateMany(where: { month: { eq: $rm${index} }, closedAt: { isNull: true } }, data: { version_update: { inc: 1 } }) @check(expr: "this == 1", message: "MONTH_CLOSED")`,
    );
  });
}

/** A payout or list approval saved at the same moment stops this change, so a paid commission never misses its payback. */
function guardCommissionRowsFx(fx: CommissionEffects, rows: readonly Commission[]): void {
  rows.filter((row) => row.status !== "cancelled").forEach((row, index) => {
    fx.definitions.push(`$cg${index}: UUID!`);
    fx.variables[`cg${index}`] = row.id;
    fx.fields.push(`cg${index}: commission_updateMany(where: { id: { eq: $cg${index} }, status: { eq: "${row.status}" } }, data: { status: "${row.status}" }) @check(expr: "this == 1", message: "STALE_COMMISSION")`);
  });
}

/** Cancellation or Stopped Paying: unpaid commission is held and paid commission is owed back, on this number and the ones it replaced. */
export function igpTriggerFx(fx: CommissionEffects, actor: Actor, record: IgpCommissionRecord, sale: Pick<IgpSale, "id">, trigger: CommissionClawbackTrigger): void {
  const { state, history } = record;
  guardCommissionRowsFx(fx, state.commissions);
  applyCommissionTriggerFx(fx, actor, state, {
    saleId: sale.id, alsoSaleIds: history.earlierIds, trigger, date: firstOpenDate(state.closedMonths.map((month) => ({ month })), today()),
  });
}

type RateSources = { designations: ReadonlyMap<string, Designation>; overrides: readonly CommissionRateSetting[]; periods: readonly CommissionRatePeriod[] };
const loadRateSources = async (): Promise<RateSources> => {
  const [designations, overrides, periods] = await Promise.all([loadMemberDesignations(), loadCommissionRateSettings(), loadCommissionRatePeriods()]);
  return { designations, overrides, periods };
};

/** The rates of an older sale saved without any: those of its own Series Number date, for the position the seller had then (doc 14 §8.2). */
function issuedRates(sale: IgpSale, sources: RateSources) {
  const party = (memberId: string) => ({
    memberId, designation: (sale.genealogy.find((entry) => entry.memberId === memberId)?.designation ?? sources.designations.get(memberId)) as Designation,
  });
  return resolveIssuanceCommissionRates({
    product: "IGP", issueDate: sale.date, seller: party(sale.sellerMemberId), referrer: sale.referrerMemberId ? party(sale.referrerMemberId) : null,
    overrides: sources.overrides, periods: sources.periods,
  });
}

export async function resolveIssuedRates(sale: IgpSale): Promise<FrozenCommissionRate[]> {
  const resolved = issuedRates(sale, await loadRateSources());
  if ("blocker" in resolved) throw conflict("rate_missing", resolved.blocker);
  return resolved.rates;
}

/** Who may read every seller's commission, and so the review texts that name an amount. */
export const seesAllCommissions = (actor: Actor) => hasOperationPermission(actor.identity, "commission.approve") || hasOperationPermission(actor.identity, "commission.viewAll");

/** The commission block of the register. Sellers keep their own Commissions page, so they get none here; while the switch is off only a sale that has rows shows it. */
export async function igpCommissionInfo(actor: Actor, sales: readonly IgpSale[]): Promise<(sale: IgpSale) => IgpSaleCommission | undefined> {
  if (!seesAllCommissions(actor)) return () => undefined;
  const on = igpCommissionsOn();
  const create = on && (["igp.enter", "igp.manage", "commission.approve"] as const).every((operation) => hasOperationPermission(actor.identity, operation));
  const [commissions, clawbacks, sources, replaced, members] = await Promise.all([
    loadCommissions(),
    create ? loadCommissionClawbacks() : [],
    create && sales.some((sale) => sale.status === "approved" && sale.stage1Date && !sale.commissionRates.length) ? loadRateSources() : null,
    create ? listAll<{ id: string; details: ReplacedDetails | null }>("igpSales", "id details", { where: '{ status: { eq: "replaced" } }' }) : [],
    create ? listAll<{ id: string; displayName: string }>("members", "id displayName") : [],
  ]);
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  const details = new Map(replaced.map((row) => [row.id, row.details ?? {}]));
  const state = { commissions: commissions.filter((item) => item.product === "IGP"), clawbacks };
  const plans = new Map(await Promise.all(sales.filter((sale) => create && sale.status === "approved" && sale.stage1Date).map(async (sale) => {
    const { earlierIds, earlierStages } = await replacedNumbers(sale, (id) => details.get(id) ?? null);
    const resolved = sale.commissionRates.length || !sources ? { rates: sale.commissionRates } : issuedRates(sale, sources);
    const plan = "blocker" in resolved ? { due: [], problems: [resolved.blocker] }
      : igpSalePlan({ ...sale, commissionRates: resolved.rates }, historyOf(state, new Set(names.keys()), earlierIds, earlierStages));
    return [sale.id, plan] as const;
  })));
  return (sale) => {
    const plan = plans.get(sale.id);
    const rows = state.commissions.filter((item) => item.saleId === sale.id);
    return !on && !rows.length ? undefined : {
      rows: rows.map((item) => ({
        id: item.id, role: item.role ?? "DSC", recipientName: item.recipientName, stage: item.stage ?? "stage1", amountCentavos: item.amountCentavos, status: item.status, releaseDate: item.releaseDate ?? null,
      })),
      due: (plan?.due ?? []).map(({ memberId, ...item }) => ({ ...item, recipientName: names.get(memberId) ?? "Former seller" })),
      problem: igpReviewReason(plan?.problems ?? []),
    };
  };
}
