import "server-only";
import type { LeaderPayrollHistory, LeaderPayrollView, PayrollRowView, PositionRate } from "@/data/contracts/leader-payroll";
import { appendPayroll, carriedEarlyBaExcess, payrollAdjustment, payrollCorrections, payrollPosition, payrollPostingMonth, previousPayrollMonth, type PayrollCommand as LedgerCommand, type PayrollLedger } from "@/modules/commissions/payroll-ledger";
import { planClawbackOffsets } from "@/modules/commissions/rules";
import { clawbackRecoveryFx, commissionEffects } from "./commissions";
import type { AllowanceTotals } from "@/modules/commissions/allowances";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { loadCommissionClawbacks, normalizeId } from "@/server/repositories/records";
import { randomUUID } from "node:crypto";
import { conflict, invalid, notFound, today } from "./common";
import type { PayrollCommand } from "./payroll-input";
import { buildPayrollSources, loadPayrollRecords } from "./payroll-sources";
import { assertPayrollEvidence } from "./payroll-evidence";
import { guardRateRevision, readClosedPayrollMonths, readPayroll, readPayrollMonthLock, writePayroll, readRateRevision } from "./payroll-store";

const zero = { baCentavos: 0, paCentavos: 0, pbCentavos: 0 };
const total = (result: typeof zero) => result.baCentavos + result.paCentavos + result.pbCentavos;
type SnapshotRow = Omit<PayrollRowView, "appliedTargets" | "rateEffectiveDate" | "override"> & Partial<Pick<PayrollRowView, "appliedTargets" | "rateEffectiveDate" | "override">>;
type State = { withholds: Record<string, string>; ledger: PayrollLedger; snapshot?: SnapshotRow[]; positionRates?: PositionRate[]; preparer?: string; released?: boolean; methods: Record<string, string> };
const blank = (): State => ({ withholds: {}, ledger: [], methods: {} });
const forbidden = () => new ApiError(403, "forbidden", "You do not have permission to do this.");

export type PayrollRegisterTotals = AllowanceTotals & {
  deductionsCentavos: number;
  adjustmentsCentavos: number;
  netCentavos: number;
  confirmedCentavos: number;
  balanceCentavos: number;
};

/** Sums the register columns for the export's Total row. Whole centavos only. */
export function payrollRegisterTotals(
  rows: readonly Pick<PayrollRowView, "result" | "deductionsCentavos" | "adjustmentsCentavos" | "netCentavos" | "confirmedCentavos" | "balanceCentavos">[],
): PayrollRegisterTotals {
  return rows.reduce<PayrollRegisterTotals>((sum, row) => ({
    baCentavos: sum.baCentavos + row.result.baCentavos,
    paCentavos: sum.paCentavos + row.result.paCentavos,
    pbCentavos: sum.pbCentavos + row.result.pbCentavos,
    deductionsCentavos: sum.deductionsCentavos + row.deductionsCentavos,
    adjustmentsCentavos: sum.adjustmentsCentavos + row.adjustmentsCentavos,
    netCentavos: sum.netCentavos + row.netCentavos,
    confirmedCentavos: sum.confirmedCentavos + row.confirmedCentavos,
    balanceCentavos: sum.balanceCentavos + row.balanceCentavos,
  }), {
    baCentavos: 0, paCentavos: 0, pbCentavos: 0, deductionsCentavos: 0,
    adjustmentsCentavos: 0, netCentavos: 0, confirmedCentavos: 0, balanceCentavos: 0,
  });
}

function permissions(actor: Actor) {
  const allow = (op: Parameters<typeof hasOperationPermission>[1]) => hasOperationPermission(actor.identity, op);
  return { staff: allow("commission.approve"), prepare: allow("commission.payout.prepare"), approve: allow("commission.approve"), withhold: allow("commission.rates.manage"), record: allow("commission.payout"), confirm: allow("commission.payout") };
}

async function compute(month: string, state: State) {
  const [{ names, calculation, signedDates, effectiveDate, override, positionRates }, clawbacks, previous] = await Promise.all([
    buildPayrollSources(month, state.withholds), loadCommissionClawbacks(), readPayroll<State>(previousPayrollMonth(month)),
  ]);
  const offsets = new Map<string, ReturnType<typeof planClawbackOffsets>>();
  const issues = calculation.blockers.map(issueText);
  const rows: PayrollRowView[] = calculation.leaders.map((leader) => {
    const result = leader.result ?? zero;
    const paidEarly = confirmedPayments(state, month, leader.memberId);
    const plan = planClawbackOffsets(clawbacks.filter((record) => record.recipientMemberId === leader.memberId), signedDates.get(leader.memberId), Math.max(0, total(result) - paidEarly));
    offsets.set(leader.memberId, plan);
    const deductions = plan.reduce((sum, entry) => sum + entry.amountCentavos, 0);
    const adjustment = payrollAdjustment(state.ledger, month, leader.memberId);
    // Early BA above the previous month's final BA is taken from this month's BA only (owner decision 2026-12-14).
    const carriedBa = previous?.state.released
      ? Math.min(carriedEarlyBaExcess(previous.state.ledger, leader.memberId, month),
        Math.max(0, afterDeductions(result, deductions).baCentavos + adjustment.baCentavos)) : 0;
    const adjustments = total(adjustment) - carriedBa;
    const net = total(result) - deductions + adjustments;
    return {
      memberId: leader.memberId, memberName: names.get(leader.memberId) ?? "Unknown leader", position: leader.position,
      result, qualifying: leader.qualifying, extended: leader.extended, ...(leader.withholdingReason ? { withholdingReason: leader.withholdingReason } : {}),
      appliedTargets: { baTarget: leader.terms.baTarget, paTarget: leader.terms.paTarget, pbTarget: leader.terms.pbTarget },
      rateEffectiveDate: effectiveDate(leader.memberId, leader.position),
      override: override(leader.memberId),
      issues: [...new Set(leader.blockers.map(leaderIssue))],
      sources: leader.entries.map((entry) => ({ id: entry.sourceId, kind: entry.kind, date: entry.date, amountCentavos: entry.amountCentavos })),
      deductionsCentavos: deductions, adjustmentsCentavos: adjustments, carriedEarlyBaCentavos: carriedBa, corrections: correctionViews(state.ledger, month, leader.memberId),
      netCentavos: net, balanceCentavos: net, confirmedCentavos: 0, excessEarlyBaCentavos: 0,
      status: "Calculated", payments: [], advances: [],
    };
  });
  return { rows, issues, offsets, clawbacks, positionRates };
}

function afterDeductions(result: AllowanceTotals, deductions: number): AllowanceTotals {
  const pb = Math.min(result.pbCentavos, deductions);
  const pa = Math.min(result.paCentavos, deductions - pb);
  return { pbCentavos: result.pbCentavos - pb, paCentavos: result.paCentavos - pa, baCentavos: result.baCentavos - (deductions - pb - pa) };
}

// Shown on one leader's sheet, so the person is already known and no record ID is printed.
const LEADER_ISSUES: Record<string, string> = {
  missing_contract_start: "No contract start date",
  missing_appointment: "No appointment date",
  unknown_engagement_end: "Engagement end not recorded",
  unknown_suspension: "Suspension not recorded",
  invalid_suspension_period: "Suspension dates are not valid",
  invalid_terms: "Allowance terms are not valid",
};

function leaderIssue({ code }: { code: string }) {
  const text = LEADER_ISSUES[code] ?? code.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function issueText(issue: { code: string; sourceId: string }) {
  return `${issue.code.replaceAll("_", " ")} (${issue.sourceId})`;
}

function correctionViews(ledger: PayrollLedger, month: string, memberId: string) {
  return payrollCorrections(ledger, month, memberId).map((event) => ({
    id: event.id, reference: event.reference, reason: event.reason, date: event.date, postingMonth: event.postingMonth,
    baCentavos: event.baCentavos, paCentavos: event.paCentavos, pbCentavos: event.pbCentavos,
  }));
}

function confirmedPayments(state: State, month: string, memberId: string) {
  const confirmed = new Set(state.ledger.flatMap((event) => event.type === "confirm" ? [event.paymentId] : []));
  return state.ledger.reduce((sum, event) => event.type === "record" && event.month === month && event.memberId === memberId && confirmed.has(event.id)
    ? sum + event.baCentavos + event.paCentavos + event.pbCentavos : sum, 0);
}

function withLedger(state: State, month: string, row: SnapshotRow): PayrollRowView {
  const period = { memberId: row.memberId, month };
  const position = payrollPosition(state.ledger, period);
  const payments = state.ledger.flatMap((event) => event.type === "record" && event.month === month && event.memberId === row.memberId ? [{
    id: event.id, amountCentavos: total(event), paidOn: event.paidOn, method: state.methods[event.id] ?? "", reference: event.reference, proofId: event.proofId,
    confirmed: state.ledger.some((confirmation) => confirmation.type === "confirm" && confirmation.paymentId === event.id),
  }] : []);
  const confirmedCentavos = payments.filter((payment) => payment.confirmed).reduce((sum, payment) => sum + payment.amountCentavos, 0);
  const status = !state.released ? "Calculated" : position?.status === "PAID" || row.netCentavos === 0 ? "Paid" : confirmedCentavos > 0 ? "Partially Paid" : "Released";
  return { ...row, status: row.netCentavos === 0 && confirmedCentavos === 0 && state.released ? "Released" : status, payments, confirmedCentavos,
    appliedTargets: row.appliedTargets ?? null, rateEffectiveDate: row.rateEffectiveDate ?? null, override: row.override ?? null,
    adjustmentsCentavos: row.adjustmentsCentavos ?? 0, corrections: row.corrections ?? [],
    balanceCentavos: position ? total(position.outstanding) : Math.max(0, row.netCentavos - confirmedCentavos), excessEarlyBaCentavos: position?.overpaidBaCentavos ?? 0,
    advances: state.ledger.flatMap((event) => event.type === "prepare" && event.installment && event.month === month && event.memberId === row.memberId ? [{ id: event.id, amountCentavos: event.baCentavos, approved: Boolean(payrollPosition(state.ledger, event)?.released) }] : []),
  };
}

/** First month paid through Leader Payroll (owner decision 2026-12-14). */
export const PAYROLL_START_MONTH = "2027-01";
const live = (month?: string) => process.env.AFHOMES_LEADER_PAYROLL_LIVE === "true" && (month === undefined || month >= PAYROLL_START_MONTH);
const earlyLive = () => live() && process.env.AFHOMES_LEADER_PAYROLL_EARLY_BA === "true";

export async function payrollView(actor: Actor, month: string, memberId?: string): Promise<LeaderPayrollView> {
  const caps = permissions(actor);
  const own = actor.identity.memberId ? normalizeId(actor.identity.memberId) : null;
  if (!caps.staff && (!memberId || own !== memberId)) throw forbidden();
  const [stored, lock] = await Promise.all([readPayroll<State>(month), readPayrollMonthLock(month)]);
  const state = stored?.state ?? blank();
  if (!caps.staff && !state.snapshot) throw notFound("Closed leader payroll");
  const data = state.snapshot ? { rows: state.snapshot, issues: [], positionRates: state.positionRates } : await compute(month, state);
  const rows = data.rows.filter((row) => !memberId || row.memberId === memberId).map((row) => withLedger(state, month, row));
  return { month, positionRates: caps.staff ? data.positionRates ?? null : null, rows: caps.staff ? rows : rows.map((row) => ({ ...row, sources: [], issues: [] })),
    issues: caps.staff ? data.issues : [], lifecycle: state.released ? "released" : state.snapshot ? "closed" : "draft", liveEnabled: live(month),
    canPrepare: caps.prepare && live(month) && Boolean(lock?.closedAt) && !state.snapshot, canApprove: caps.approve && live(month) && Boolean(state.snapshot && !state.released && state.preparer !== actor.userId),
    canWithhold: caps.withhold && !state.snapshot, canRecordPayment: caps.record && live(month) && (Boolean(state.released) || earlyLive()),
    canConfirmPayment: caps.confirm && live(month), canRequestEarly: caps.prepare && earlyLive() && !lock?.closedAt && month === today().slice(0, 7),
    canApproveEarly: caps.approve && earlyLive() && !lock?.closedAt && month === today().slice(0, 7) && month >= PAYROLL_START_MONTH,
    canCorrect: caps.approve && live(month) && Boolean(state.snapshot) && month < today().slice(0, 7),
    canViewProof: caps.staff,
  };
}

/**
 * BA, PA and PB per leader from January up to `month`, for the report graphs. Closed months use their snapshot. Open months
 * share one read of the records and run one after another, so a year does not reread everything twelve times.
 */
export async function payrollHistory(actor: Actor, month: string): Promise<LeaderPayrollHistory> {
  if (!permissions(actor).staff) throw forbidden();
  let records: ReturnType<typeof loadPayrollRecords> | undefined;
  const months: LeaderPayrollHistory["months"] = [];
  for (let number = 1; number <= Number(month.slice(5)); number += 1) {
    const key = `${month.slice(0, 5)}${String(number).padStart(2, "0")}`;
    const state = (await readPayroll<State>(key))?.state ?? blank();
    const rows = state.snapshot ?? await (async () => {
      const { names, calculation } = await buildPayrollSources(key, state.withholds, await (records ??= loadPayrollRecords()));
      return calculation.leaders.map((leader) => ({ memberId: leader.memberId, memberName: names.get(leader.memberId) ?? "Unknown leader", position: leader.position, result: leader.result ?? zero }));
    })();
    months.push({
      month: key, lifecycle: state.released ? "released" : state.snapshot ? "closed" : "draft",
      rows: rows.map(({ memberId, memberName, position, result }) => ({ memberId, memberName, position, result })),
    });
  }
  return { months };
}

export async function runPayrollCommand(actor: Actor, input: PayrollCommand) {
  const caps = permissions(actor);
  if (!caps.staff) throw forbidden();
  const { month, action } = input;
  const [stored, lock] = await Promise.all([readPayroll<State>(month), readPayrollMonthLock(month)]);
  const state = stored?.state ?? blank();
  const date = today();
  const closedMonths = lock?.closedAt ? [month] : [];
  const audit = () => ({ id: randomUUID(), actorId: actor.userId, date });
  const memberId = "memberId" in input ? normalizeId(input.memberId)! : undefined;
  let relatedId = memberId;
  const effects = commissionEffects();
  function append(command: LedgerCommand, earlyBaEligibility?: Parameters<typeof appendPayroll>[2]["earlyBaEligibility"], closedOverride: readonly string[] = closedMonths) {
    try { state.ledger = appendPayroll(state.ledger, command, { closedMonths: closedOverride, earlyBaEligibility }); }
    catch (error) { throw invalid(error instanceof Error ? error.message : "Invalid payroll change."); }
  }
  if (action === "prepare") {
    if (!caps.prepare) throw forbidden();
    // Owner decision 2026-12-14: the first month paid through Leader Payroll is January 2027. Earlier months stay with the workbook.
    if (month < PAYROLL_START_MONTH) throw conflict("before_payroll_start", `Leader Payroll starts with ${PAYROLL_START_MONTH}. Earlier months stay with the present process.`);
    if (!live(month)) throw conflict("payroll_preview", "Live payroll preparation has not been enabled.");
    if (!lock?.closedAt || state.snapshot || month >= date.slice(0, 7)) throw conflict("not_open_for_preparation", "Close a completed accounting month before preparing its payroll.");
    const ratesRevision = await readRateRevision();
    const preview = await compute(month, state);
    guardRateRevision(effects, ratesRevision);
    if (!preview.rows.length || preview.issues.length || preview.rows.some((row) => row.issues.length)) throw conflict("unresolved_payroll", "Resolve the payroll issues before preparing this month.");
    state.snapshot = preview.rows;
    state.positionRates = preview.positionRates;
    state.preparer = actor.userId;
    for (const row of state.snapshot) {
      append({ ...audit(), type: "prepare", month, memberId: row.memberId, ...afterDeductions(row.result, row.deductionsCentavos) });
      for (const offset of preview.offsets.get(row.memberId) ?? []) {
        const clawback = preview.clawbacks.find((record) => record.id === offset.clawbackId)!;
        clawbackRecoveryFx(effects, actor, clawback, offset.amountCentavos, `LEADER-PAYROLL:${month}:${clawback.id}`);
      }
    }
  } else if (action === "withhold") {
    if (!caps.withhold) throw forbidden();
    if (state.snapshot || !memberId) throw conflict("payroll_closed", "The payroll figures are locked.");
    const preview = await compute(month, state);
    if (!preview.rows.some((row) => row.memberId === memberId)) throw notFound("Leader");
    if (input.reason) state.withholds[memberId] = input.reason;
    else delete state.withholds[memberId];
  } else if (action === "approve") {
    if (!caps.approve) throw forbidden();
    if (!live(month)) throw conflict("payroll_preview", "Live payroll approval has not been enabled.");
    if (!state.snapshot || state.released || state.preparer === actor.userId) throw conflict("payroll_not_ready", "A different Administrator must approve prepared payroll.");
    for (const row of state.snapshot) append({ ...audit(), type: "release", month, memberId: row.memberId });
    state.released = true;
  } else if (action === "correct") {
    if (!caps.approve) throw forbidden();
    if (!live(month)) throw conflict("payroll_preview", "Live payroll corrections have not been enabled.");
    if (!state.snapshot || !memberId || month >= date.slice(0, 7)) throw conflict("payroll_open", "Close the payroll month before correcting it.");
    if (![input.baCentavos, input.paCentavos, input.pbCentavos].some((amount) => amount !== 0)) throw invalid("Enter a nonzero adjustment.");
    if (!state.snapshot.some((row) => row.memberId === memberId)) throw notFound("Leader payroll record");
    const closed = await readClosedPayrollMonths();
    let postingMonth: string;
    try { postingMonth = payrollPostingMonth(month, closed); }
    catch { throw conflict("correction_unavailable", "No open payroll month follows this period."); }
    const posting = await readPayroll<State>(postingMonth);
    if (posting?.state.snapshot) throw conflict("correction_month_prepared", "The next open month is already prepared. Wait for a later open month.");

    const source = payrollPosition(state.ledger, { memberId, month });
    for (const field of ["baCentavos", "paCentavos", "pbCentavos"] as const) {
      if (input[field] < 0 && source && Math.abs(input[field]) > source.due[field]) throw conflict("correction_exceeds_month", "A deduction cannot exceed the closed figure it corrects.");
    }
    append({ ...audit(), type: "correct", month, memberId, baCentavos: input.baCentavos, paCentavos: input.paCentavos, pbCentavos: input.pbCentavos, reference: input.reference, reason: input.reason }, undefined, closed);
    relatedId = memberId;
  } else {
    if (!live(month) || !memberId) throw conflict("payroll_preview", "Live payroll payments have not been enabled.");
    if (action === "record-payment") await assertPayrollEvidence(actor, month, memberId, input.proof);
    const period = { month, memberId };
    const advanceId = "advanceId" in input ? input.advanceId : undefined;
    const advance = advanceId ? state.ledger.find((event) => event.type === "prepare" && event.id === advanceId && event.month === month && event.memberId === memberId && event.installment) : undefined;
    if (advanceId && !advance) throw notFound("Early BA approval");
    const installment = advance && "installment" in advance ? advance.installment : undefined;
    const key = installment ? { ...period, installment } : period;
    const current = payrollPosition(state.ledger, key);
    if (action === "request-early" || action === "approve-early" || (action === "record-payment" && installment)) {
      if (!earlyLive()) throw conflict("early_ba_disabled", "Early BA has not been enabled.");
      const ratesRevision = await readRateRevision();
      const { names, calculation } = await buildPayrollSources(month, state.withholds);
      guardRateRevision(effects, ratesRevision);
      const leader = calculation.leaders.find((row) => row.memberId === memberId);
      if (!names.has(memberId) || !leader?.result || leader.blockers.length || calculation.blockers.length || leader.withholdingReason) throw conflict("early_ba_unavailable", "Verify this leader's BA eligibility first.");
      const slot = Number(date.slice(8)) <= 15 ? 1 : 2;
      const cutoff = date;
      // Only qualifying-period days already served have BA that does not depend on month-end production.
      const eligibleDays = Math.min(leader.qualifying.days, leader.eligibleDays.filter((day) => day <= cutoff).length);
      const cap = Number(BigInt(leader.terms.ba) * BigInt(eligibleDays) / BigInt(calculation.daysInMonth));
      const eligibility = { ...period, installment: slot as 1 | 2, cumulativeCentavos: cap };
      if (action === "request-early") {
        if (!caps.prepare) throw forbidden();
        append({ ...audit(), ...eligibility, type: "prepare", ...zero, baCentavos: input.amountCentavos }, eligibility);
      } else if (action === "approve-early") {
        if (!caps.approve) throw forbidden();
        append({ ...audit(), ...key, type: "release" }, eligibility);
      } else {
        if (!caps.record) throw forbidden();
        const prior = await readPayroll<State>(previousPayrollMonth(month));
        const carried = prior?.state.released ? carriedEarlyBaExcess(prior.state.ledger, memberId, month) : 0;
        if (carried > 0) throw conflict("early_ba_carry", "The previous month's early BA still has to be carried by this month's payroll.");
        const event = audit(); relatedId = event.id;
        append({ ...event, ...key, type: "record", ...zero, baCentavos: input.amountCentavos, paidOn: input.paidOn, reference: input.reference, proofId: input.proof }, eligibility);
        state.methods[event.id] = input.method;
      }
    } else if (action === "record-payment") {
      if (!caps.record) throw forbidden();
      if (!current || !state.released) throw conflict("payroll_not_released", "Release payroll before recording a payment.");
      const baCentavos = Math.min(input.amountCentavos, current.available.baCentavos);
      const paCentavos = Math.min(input.amountCentavos - baCentavos, current.available.paCentavos);
      const pbCentavos = input.amountCentavos - baCentavos - paCentavos;
      const event = audit(); relatedId = event.id;
      append({ ...event, ...period, type: "record", baCentavos, paCentavos, pbCentavos, paidOn: input.paidOn, reference: input.reference, proofId: input.proof });
      state.methods[event.id] = input.method;
    } else if (action === "confirm-payment") {
      if (!caps.confirm) throw forbidden();
      if (!state.ledger.some((event) => event.type === "record" && event.id === input.paymentId && event.memberId === memberId)) throw notFound("Recorded payment");
      append({ ...audit(), type: "confirm", paymentId: input.paymentId });
      relatedId = input.paymentId;
    }
  }
  const auditDetails = action === "withhold" && "reason" in input && input.reason ? { reason: input.reason }
    : action === "correct" && "reference" in input ? { reference: input.reference, reason: input.reason } : undefined;
  await writePayroll(actor, month, stored?.version, state, action, relatedId, effects, auditDetails);
  return payrollView(actor, month);
}
