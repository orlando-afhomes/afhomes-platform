import { commissionStageAmounts } from "@/modules/commissions/rules";
import type { Commission, CommissionClawback, CommissionRole, CommissionStage, FrozenCommissionRate } from "@/modules/commissions/types";
import { formatPeso, MoneyError } from "@/shared/lib/money";
import type { IgpSale } from "./types";

/**
 * Property seller commission (doc 14 §8, doc 08 §8): 40% of each commission when approved collections reach 40% of the contract
 * price, the rest at full payment. A reissued number recalculates on its own price, less what the same person was already paid.
 */
export type IgpStageReached = { stage1: boolean; full: boolean };

export type IgpCommissionDue = {
  role: CommissionRole;
  memberId: string;
  stage: CommissionStage;
  rateBp: number;
  /** What is still to be created: the stage amount less `carriedCentavos`. */
  amountCentavos: number;
  /** Already paid to the same person on an earlier number of this sale and taken out of this stage. */
  carriedCentavos: number;
  /** An earlier number reached this stage and has no commission row, so it may have been paid outside the system. */
  checkFirst: boolean;
};

/** Everything already recorded for one sale and the earlier numbers it replaced. */
export type IgpCommissionHistory = {
  commissions: readonly Commission[];
  clawbacks: readonly CommissionClawback[];
  earlierIds: readonly string[];
  earlierStages: IgpStageReached;
  knownMemberIds: ReadonlySet<string>;
};

type CommissionSale = Pick<IgpSale, "id" | "priceCentavos" | "commissionRates" | "stage1Date" | "fullPaymentDate">;

const partyKey = (role: string | undefined, memberId: string) => `${role}:${memberId}`;
/** One commission of a sale: role, person and stage. */
export const igpStageKey = (role: string | undefined, memberId: string, stage: string | undefined) => `${role}:${memberId}:${stage}`;

const PARTY: Record<CommissionRole, string> = { DSC: "closing seller's", DRI: "referrer's" };
export const IGP_STAGE_LABELS: Record<CommissionStage, string> = { stage1: "40% collected", full: "Full payment" };

/** The part of a commission already paid on an earlier number, kept in its release entry. */
export function carriedCentavosOf(commission: Pick<Commission, "history">): number {
  return commission.history.find((entry) => entry.event === "COMMISSION_RELEASED")?.carriedCentavos ?? 0;
}

/**
 * What each person keeps from the earlier numbers. A paid row with an open payback gives nothing, because its balance is still
 * collected; once that balance is written off, the person keeps what was never paid back.
 */
export function igpCommissionCredit(earlier: readonly Commission[], clawbacks: readonly CommissionClawback[]): Map<string, number> {
  const credit = new Map<string, number>();
  for (const row of earlier) {
    if (row.status !== "paid") continue;
    const payback = clawbacks.find((item) => item.commissionId === row.id);
    const kept = !payback ? row.amountCentavos
      : payback.writeOff ? row.amountCentavos - payback.recoveries.reduce((sum, item) => sum + item.amountCentavos, 0) : 0;
    if (kept > 0) credit.set(partyKey(row.role, row.recipientMemberId), (credit.get(partyKey(row.role, row.recipientMemberId)) ?? 0) + kept);
  }
  return credit;
}

/** The commissions a sale still needs. One person's problem never stops another person's commission. */
export function igpCommissionPlan(input: {
  priceCentavos: number;
  rates: readonly FrozenCommissionRate[];
  reached: IgpStageReached;
  /** Rows of this number only. A cancelled row on an earlier number never blocks this one. */
  existing: readonly Commission[];
  credit: ReadonlyMap<string, number>;
  knownMemberIds: ReadonlySet<string>;
}): { due: Omit<IgpCommissionDue, "checkFirst">[]; leftoverCentavos: number; problems: string[] } {
  const due: Omit<IgpCommissionDue, "checkFirst">[] = [];
  const problems: string[] = [];
  const unused = new Map(input.credit);
  for (const { role, memberId, rateBp } of input.rates) {
    const rowOf = (stage: CommissionStage) => input.existing.find((item) => item.role === role && item.recipientMemberId === memberId && item.stage === stage);
    const missing = (["stage1", "full"] as const).filter((stage) => input.reached[stage] && !rowOf(stage));
    let amounts: ReturnType<typeof commissionStageAmounts>;
    try {
      amounts = commissionStageAmounts(input.priceCentavos, rateBp, "IGP");
    } catch (error) {
      if (!(error instanceof MoneyError)) throw error;
      unused.delete(partyKey(role, memberId));
      if (missing.length) problems.push(`The ${PARTY[role]} commission is not a whole centavo. It needs an approved rounding rule before it can be created.`);
      continue;
    }
    let credit = input.credit.get(partyKey(role, memberId)) ?? 0;
    const planned: Omit<IgpCommissionDue, "checkFirst">[] = [];
    for (const { stage, amountCentavos } of amounts) {
      // A row already created keeps the part it recorded, so a later change of the credit is never lost or taken twice.
      const row = rowOf(stage);
      const carriedCentavos = row ? Math.min(credit, carriedCentavosOf(row)) : Math.min(credit, amountCentavos);
      credit -= carriedCentavos;
      if (missing.includes(stage) && amountCentavos > carriedCentavos) planned.push({ role, memberId, stage, rateBp, amountCentavos: amountCentavos - carriedCentavos, carriedCentavos });
    }
    unused.set(partyKey(role, memberId), credit);
    if (planned.length && !input.knownMemberIds.has(memberId)) problems.push(`The ${PARTY[role]} record was deleted, so their commission was not created.`);
    else due.push(...planned);
  }
  return { due, leftoverCentavos: [...unused.values()].reduce((sum, value) => sum + value, 0), problems };
}

/** The plan of one sale from its stored dates, its rows and the numbers it replaced. */
export function igpSalePlan(sale: CommissionSale, history: IgpCommissionHistory): { due: IgpCommissionDue[]; leftoverCentavos: number; problems: string[] } {
  // A row Finance cancelled by hand may have been paid outside the system, so only a paid one or one a reissue cancelled settles a stage.
  const settles = (row: Commission) => row.status !== "cancelled" || row.history.some((event) => event.reissued);
  const earlier = history.commissions.filter((item) => history.earlierIds.includes(item.saleId));
  const plan = igpCommissionPlan({
    priceCentavos: sale.priceCentavos, rates: sale.commissionRates, knownMemberIds: history.knownMemberIds,
    reached: { stage1: Boolean(sale.stage1Date), full: Boolean(sale.fullPaymentDate) },
    existing: history.commissions.filter((item) => item.saleId === sale.id),
    credit: igpCommissionCredit(earlier, history.clawbacks),
  });
  return { ...plan, due: plan.due.map((item) => ({ ...item, checkFirst: history.earlierStages[item.stage] && !earlier.some((row) => row.role === item.role && row.stage === item.stage && settles(row)) })) };
}

/** Several reasons as one text; null when there is nothing to review. */
export const igpReviewReason = (problems: readonly (string | null | undefined)[]): string | null => [...new Set(problems.filter(Boolean))].join(" ") || null;

/** What Finance still has to check on an approved sale, in plain words. Null when everything reached was created. */
export function igpCommissionReview(sale: CommissionSale, history: IgpCommissionHistory): string | null {
  if (!sale.commissionRates.length) return sale.stage1Date ? "No commission rate is saved on this sale. Use Create Commissions." : null;
  const { due, leftoverCentavos, problems } = igpSalePlan(sale, history);
  const waiting = (["stage1", "full"] as const).filter((stage) => due.some((item) => item.stage === stage))
    .map((stage) => `The ${stage === "stage1" ? "40%" : "full payment"} commission was not created yet. Check if it was already paid, then use Create Commissions.`);
  return igpReviewReason([
    ...problems, ...waiting,
    leftoverCentavos > 0 ? `Commission already paid on the old number is ${formatPeso(leftoverCentavos)} more than the new number earns. Finance must decide.` : null,
  ]);
}

/** A stage first reached after the sale stopped paying earns nothing until the sale is reissued. */
export const igpStoppedReview = (stage: CommissionStage): string =>
  `Payments reached ${stage === "full" ? "100%" : "40%"} after this sale stopped paying. No commission was created.`;
