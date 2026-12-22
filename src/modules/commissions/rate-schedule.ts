import { addDaysToDate, parseManilaDateOnly } from "@/shared/lib/dates";
import type { Designation } from "@/modules/organization/types";
import { commissionRateProblem } from "./rules";
import type {
  CommissionProduct,
  CommissionRateGap,
  CommissionRateKey,
  CommissionRatePeriod,
  CommissionRatePeriodInput,
  CommissionRatePeriodStatus,
  CommissionRateResolution,
  CommissionRateSetting,
  CommissionRole,
  FrozenCommissionRate,
} from "./types";

const OPEN_END = "9999-12-31";

/** The rate period covering a date, with both effective dates inclusive (doc 08 §9, owner decision 2026-12-17). */
export function ratePeriodFor(
  periods: readonly CommissionRatePeriod[],
  key: CommissionRateKey,
  date: string,
): CommissionRatePeriod | null {
  if (!parseManilaDateOnly(date)) return null;
  return periods.find((period) =>
    period.product === key.product && period.designation === key.designation && period.role === key.role
    && period.effectiveFrom <= date && (period.effectiveUntil === null || date <= period.effectiveUntil)) ?? null;
}

export function ratePeriodStatus(period: Pick<CommissionRatePeriod, "effectiveFrom" | "effectiveUntil">, asOfDate: string): CommissionRatePeriodStatus {
  if (asOfDate < period.effectiveFrom) return "scheduled";
  if (period.effectiveUntil !== null && asOfDate > period.effectiveUntil) return "expired";
  return "active";
}

/** Why a rate period cannot be saved, or null when valid. Overlap check ignores the row being edited. */
export function ratePeriodProblem(candidate: CommissionRatePeriodInput, periods: readonly CommissionRatePeriod[]): string | null {
  const rateProblem = commissionRateProblem(candidate.rateBp);
  if (rateProblem) return rateProblem;
  if (!parseManilaDateOnly(candidate.effectiveFrom)) return "Enter a valid effective-from date.";
  if (candidate.effectiveUntil !== null && !parseManilaDateOnly(candidate.effectiveUntil)) return "Enter a valid effective-until date.";
  if (candidate.effectiveUntil !== null && candidate.effectiveUntil < candidate.effectiveFrom) return "Effective until cannot be before effective from.";
  const candidateEnd = candidate.effectiveUntil ?? OPEN_END;
  const others = candidate.id ? periods.filter((item) => item.id !== candidate.id) : periods;
  const overlap = others.some((item) =>
    item.product === candidate.product && item.designation === candidate.designation && item.role === candidate.role
    && candidate.effectiveFrom <= (item.effectiveUntil ?? OPEN_END) && candidateEnd >= item.effectiveFrom);
  return overlap ? "This period overlaps an existing rate period for the same product, position and commission type." : null;
}

/** Uncovered date ranges between saved periods for the same key. Open-ended periods close the range. */
export function ratePeriodGaps(periods: readonly CommissionRatePeriod[], key: CommissionRateKey): CommissionRateGap[] {
  const sorted = periods
    .filter((item) => item.product === key.product && item.designation === key.designation && item.role === key.role)
    .slice()
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const gaps: CommissionRateGap[] = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previousEnd = sorted[index - 1].effectiveUntil;
    if (previousEnd === null) continue;
    const nextStart = sorted[index].effectiveFrom;
    const from = addDaysToDate(previousEnd, 1);
    if (!from || nextStart <= from) continue;
    const to = addDaysToDate(nextStart, -1);
    if (to) gaps.push({ from, to });
  }
  const last = sorted.at(-1);
  if (last && last.effectiveUntil !== null) {
    const from = addDaysToDate(last.effectiveUntil, 1);
    if (from && from <= OPEN_END) gaps.push({ from, to: null });
  }
  return gaps;
}

/** Seller-specific approved override first, then the schedule period covering the issuance date (doc 08 §9). */
export function resolveCommissionRate(input: {
  product: CommissionProduct;
  designation: Designation;
  role: CommissionRole;
  issueDate: string;
  overrideRateBp?: number | null;
  periods: readonly CommissionRatePeriod[];
}): CommissionRateResolution {
  if (!parseManilaDateOnly(input.issueDate)) return { blocker: "Enter a valid number issuance date." };
  if (input.overrideRateBp != null) {
    const problem = commissionRateProblem(input.overrideRateBp);
    if (problem) return { blocker: problem };
    return { rateBp: input.overrideRateBp, source: "override", period: null };
  }
  const period = ratePeriodFor(input.periods, input, input.issueDate);
  if (!period) {
    return { blocker: `No ${input.product} ${input.role} rate applies to ${input.designation} on ${input.issueDate}. Add a rate period covering that date or record an approved seller-specific rate before issuing the number.` };
  }
  const problem = commissionRateProblem(period.rateBp);
  if (problem) return { blocker: `The saved ${input.product} ${input.role} rate period for ${input.designation} is invalid. Correct it before issuing the number.` };
  return { rateBp: period.rateBp, source: "schedule", period };
}

type IssuanceParty = { memberId: string; designation: Designation | null | undefined };

/** Resolves the closing seller's DSC rate and, when present, the referrer's DRI rate at number issuance (doc 08 §9). */
/** Compact frozen-rate text for audit details. */
export function commissionRateSummary(rates: readonly FrozenCommissionRate[]): string {
  return rates.length ? rates.map((rate) => `${rate.role} ${rate.memberId} ${rate.rateBp}bp`).join(", ") : "none";
}

export function resolveIssuanceCommissionRates(input: {
  product: CommissionProduct;
  issueDate: string;
  seller: IssuanceParty;
  referrer?: IssuanceParty | null;
  overrides: readonly CommissionRateSetting[];
  periods: readonly CommissionRatePeriod[];
}): { rates: FrozenCommissionRate[] } | { blocker: string } {
  if (!parseManilaDateOnly(input.issueDate)) return { blocker: "Enter a valid number issuance date." };
  const parties: Array<{ role: CommissionRole; party: IssuanceParty; label: string }> = [
    { role: "DSC", party: input.seller, label: "closing seller" },
    ...(input.referrer ? [{ role: "DRI" as const, party: input.referrer, label: "referrer" }] : []),
  ];
  const rates: FrozenCommissionRate[] = [];
  for (const { role, party, label } of parties) {
    if (!party.designation) return { blocker: `The ${label}'s position is missing. Record the position before issuing the number.` };
    const override = input.overrides.find((item) => item.memberId === party.memberId && item.product === input.product && item.role === role)?.rateBp ?? null;
    const resolved = resolveCommissionRate({
      product: input.product, designation: party.designation, role, issueDate: input.issueDate, overrideRateBp: override, periods: input.periods,
    });
    if ("blocker" in resolved) return resolved;
    rates.push(frozenRate(party.memberId, role, input.issueDate, resolved));
  }
  return { rates };
}

/** The frozen record of a resolved rate, keeping where it came from. */
export function frozenRate(
  memberId: string, role: FrozenCommissionRate["role"], issuedOn: string,
  resolved: { rateBp: number; source: "override" | "schedule"; period?: { effectiveFrom: string; effectiveUntil: string | null } | null },
): FrozenCommissionRate {
  return {
    memberId, role, rateBp: resolved.rateBp, source: resolved.source, issuedOn,
    effectiveFrom: resolved.period?.effectiveFrom ?? null,
    ...(resolved.period ? { effectiveUntil: resolved.period.effectiveUntil } : {}),
  };
}

/** A frozen rate changed by hand no longer belongs to any schedule period or override (doc 08 §9.3). */
export function adjustedRate(rate: FrozenCommissionRate, rateBp: number | undefined): FrozenCommissionRate {
  if (rateBp === undefined || rateBp === rate.rateBp) return rate;
  const kept = { ...rate };
  delete kept.effectiveUntil;
  return { ...kept, rateBp, source: "adjusted", effectiveFrom: null };
}
