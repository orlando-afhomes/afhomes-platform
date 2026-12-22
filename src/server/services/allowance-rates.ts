import "server-only";
import type { AllowanceOverrideRow, AllowanceRateRow, AllowanceRatesView } from "@/data/contracts/allowance-rates";
import { SHIPPED_ALLOWANCE_TERMS, type AllowanceTerms } from "@/modules/commissions/allowances";
import { canDeletePeriod, canEditPeriod, periodStatus, startMonthProblem, type AllowancePeriod } from "@/modules/commissions/allowance-rates";
import { AllowanceRateBody, PayrollPosition } from "@/modules/commissions/payroll-settings";
import { parse } from "@/server/api/validate";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { centavosToInt64, int64ToCentavos } from "@/server/money";
import { conflict, invalid, notFound, nowIso, today, transact } from "@/server/services/common";
import { RATE_REVISION_BUMP, ensureRateRevision } from "@/server/services/payroll-store";

type WireMoney = string | number;
type PeriodRow = { position: string; startMonth: string; version: number; pbRateBp: number } & Record<Exclude<keyof AllowanceTerms, "pbRateBp">, WireMoney>;
type OverrideRow = {
  member: { id: string; displayName: string; designation: string };
  startMonth: string; version: number; ba: WireMoney | null; pa: WireMoney | null; pbRateBp: number | null;
};
export type PositionPeriod = { position: PayrollPosition; startMonth: string | null; version: number; terms: AllowanceTerms };
export type OverridePeriod = {
  memberId: string; memberName: string; position: string; startMonth: string; version: number;
  ba: number | null; pa: number | null; pbRateBp: number | null;
};

/** Stored start month of the undated baseline. */
const BASELINE = "0000-00";
const money = (value: WireMoney | null) => (value == null ? null : int64ToCentavos(value));
const wire = (value: number | null) => (value === null ? null : centavosToInt64(value));

/** Every position period and leader override. A position with no saved baseline gets the shipped figures. */
export async function loadAllowancePeriods(): Promise<{ positions: PositionPeriod[]; overrides: OverridePeriod[] }> {
  const [periodRows, overrideRows] = await Promise.all([
    listAll<PeriodRow>("allowanceRatePeriods", "position startMonth version baTarget paTarget pbTarget ba pa pbRateBp", { orderBy: "[{ position: ASC }, { startMonth: ASC }]" }),
    listAll<OverrideRow>("allowanceOverrides", "member { id displayName designation } startMonth version ba pa pbRateBp", { orderBy: "[{ memberId: ASC }, { startMonth: ASC }]" }),
  ]);
  const positions: PositionPeriod[] = periodRows.map((row) => ({
    position: PayrollPosition.parse(row.position), startMonth: row.startMonth === BASELINE ? null : row.startMonth, version: row.version,
    terms: {
      baTarget: int64ToCentavos(row.baTarget), paTarget: int64ToCentavos(row.paTarget), pbTarget: int64ToCentavos(row.pbTarget),
      ba: int64ToCentavos(row.ba), pa: int64ToCentavos(row.pa), pbRateBp: row.pbRateBp,
    },
  }));
  for (const position of PayrollPosition.options) {
    if (positions.some((period) => period.position === position && period.startMonth === null)) continue;
    positions.push({ position, startMonth: null, version: 0, terms: { ...SHIPPED_ALLOWANCE_TERMS[position] } });
  }
  positions.sort((a, b) => a.position.localeCompare(b.position) || (a.startMonth ?? "").localeCompare(b.startMonth ?? ""));
  const overrides = overrideRows.map((row) => ({
    memberId: row.member.id, memberName: row.member.displayName, position: row.member.designation,
    startMonth: row.startMonth, version: row.version, ba: money(row.ba), pa: money(row.pa), pbRateBp: row.pbRateBp,
  }));
  return { positions, overrides };
}

const state = <T extends AllowancePeriod & { version: number }>(periods: readonly T[], period: T, currentMonth: string) => ({
  status: periodStatus(periods, period, currentMonth),
  canEdit: canEditPeriod(periods, period, currentMonth),
  canDelete: canDeletePeriod(periods, period, currentMonth),
});

export async function readAllowanceRates(actor: Actor): Promise<AllowanceRatesView> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "view");
  const [{ positions, overrides }, members] = await Promise.all([
    loadAllowancePeriods(),
    listAll<{ id: string; displayName: string; designation: string }>("members", "id displayName designation", { orderBy: "[{ displayName: ASC }]" }),
  ]);
  const currentMonth = today().slice(0, 7);
  return {
    currentMonth,
    leaders: members.filter((member) => PayrollPosition.safeParse(member.designation).success)
      .map((member) => ({ memberId: member.id, name: member.displayName, position: member.designation })),
    positions: positions.map((period): AllowanceRateRow => ({
      ...period, ...state(positions.filter((item) => item.position === period.position), period, currentMonth),
    })),
    overrides: overrides.map((period): AllowanceOverrideRow => ({
      ...period, ...state(overrides.filter((item) => item.memberId === period.memberId), period, currentMonth),
    })),
  };
}

const stale = () => conflict("stale_allowance_rate", "This rate has changed. Reload and try again.");

/** Adds, edits or deletes one period. Prepared and closed payroll keeps its saved snapshot. */
export async function saveAllowanceRate(actor: Actor, body: unknown): Promise<{ ok: true }> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const input = parse(AllowanceRateBody, body);
  const all = await loadAllowancePeriods();
  const isPosition = input.kind === "position";
  const periods: readonly (PositionPeriod | OverridePeriod)[] = input.kind === "position"
    ? all.positions.filter((period) => period.position === input.position)
    : all.overrides.filter((period) => period.memberId === input.memberId);

  if (input.kind === "override" && input.action !== "delete") {
    const { member } = await dbRead<{ member: { designation: string } | null }>("query($id: UUID!) { member(id: $id) { designation } }", { id: input.memberId });
    if (!member) throw notFound("Seller");
    if (!PayrollPosition.safeParse(member.designation).success) throw conflict("not_payroll_leader", "Overrides are only for IST leaders (SM, SSM and SVD).");
  }

  const currentMonth = today().slice(0, 7);
  const previous = input.action === "add" ? undefined : periods.find((period) => period.startMonth === input.startMonth);
  if (input.action !== "add") {
    if (!previous || previous.version !== input.version) throw stale();
    if (!canEditPeriod(periods, previous, currentMonth)) throw conflict("expired_period", "An ended period is read-only.");
    if (input.action === "delete" && !canDeletePeriod(periods, previous, currentMonth)) throw conflict("baseline_period", "The baseline period cannot be deleted.");
  }
  const newStart = input.action === "add" ? input.startMonth : input.action === "edit" ? input.newStartMonth : undefined;
  if (newStart && newStart !== previous?.startMonth) {
    // Moving a period that already started would rewrite the months it has covered.
    if (previous && periodStatus(periods, previous, currentMonth) !== "scheduled") {
      throw invalid("Only a scheduled period can change its start month.", { newStartMonth: "Only a scheduled period can change its start month." });
    }
    const problem = startMonthProblem(periods, newStart, currentMonth);
    if (problem) throw invalid(problem, { startMonth: problem });
  }

  const table = isPosition ? "allowanceRatePeriod" : "allowanceOverride";
  const keyField = isPosition ? "position" : "memberId";
  const keyType = isPosition ? "String" : "UUID";
  const key = input.kind === "position" ? input.position : input.memberId;
  const figures = input.action === "delete" ? null : input.kind === "position"
    ? { ...input.terms } : { ba: input.ba, pa: input.pa, pbRateBp: input.pbRateBp };
  const columns = input.action === "delete" ? {} : input.kind === "position"
    ? {
        baTarget: centavosToInt64(input.terms.baTarget), paTarget: centavosToInt64(input.terms.paTarget), pbTarget: centavosToInt64(input.terms.pbTarget),
        ba: centavosToInt64(input.terms.ba), pa: centavosToInt64(input.terms.pa), pbRateBp: input.terms.pbRateBp,
      }
    : { ba: wire(input.ba), pa: wire(input.pa), pbRateBp: input.pbRateBp };
  const storedStart = newStart ?? previous?.startMonth ?? BASELINE;
  const insert = input.action === "add" || previous?.version === 0;
  const where = `where: { ${keyField}: { eq: $key }, startMonth: { eq: $start }, version: { eq: $version } }`;
  const check = `@check(expr: "this == 1", message: "STALE_ALLOWANCE_RATE")`;
  // A new row starts from the clock, so a deleted and re-added period never repeats a version an open editor holds.
  const nextVersion = insert ? Math.floor(Date.now() / 1000) : previous!.version + 1;
  const data = { ...columns, startMonth: storedStart, version: nextVersion, updatedAt: nowIso() };
  const type = isPosition ? "AllowanceRatePeriod" : "AllowanceOverride";
  const keyed = `$key: ${keyType}!, $start: String!, $version: Int!`;
  const keyValues = { key, start: previous?.startMonth ?? BASELINE, version: previous?.version ?? 0 };
  const change = input.action === "delete"
    ? { variableDefinitions: keyed, fields: `period: ${table}_deleteMany(${where}) ${check}`, variables: keyValues }
    : insert
      ? { variableDefinitions: `$data: ${type}_Data!`, fields: `period: ${table}_insert(data: $data)`, variables: { data: { ...data, [keyField]: key } } }
      : { variableDefinitions: `$data: ${type}_Data!, ${keyed}`, fields: `period: ${table}_updateMany(${where}, data: $data) ${check}`, variables: { data, ...keyValues } };

  const prior = previous ? JSON.stringify(previous) : null;
  await ensureRateRevision();
  try {
    await transact(actor, {
      ...change,
      // A payroll being prepared right now sees this and is refused.
      fields: `${change.fields}\n${RATE_REVISION_BUMP}`,
      audit: [{
        action: `${isPosition ? "PAYROLL_POSITION_TERMS" : "PAYROLL_OVERRIDE"}_${input.action === "delete" ? "DELETED" : "SAVED"}`,
        entityType: isPosition ? "commission-position-rate" : "member", entityId: key,
        details: {
          module: "commissions", previousValue: prior, reason: input.reason,
          newValue: figures === null ? null : JSON.stringify({ ...figures, startMonth: storedStart === BASELINE ? null : storedStart }),
        },
      }],
      markers: { STALE_ALLOWANCE_RATE: stale() },
    });
  } catch (error) {
    // Two saves aiming at the same start month contend on the unique key, so only one can commit.
    if (uniqueViolation(error)) throw stale();
    throw error;
  }
  return { ok: true };
}
