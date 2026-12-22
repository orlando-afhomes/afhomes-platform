import "server-only";
import type { AllowanceTerms } from "@/modules/commissions/allowances";
import { appliedEffectiveDate, periodForMonth } from "@/modules/commissions/allowance-rates";
import { PayrollPosition, PayrollSettingsBody, PayrollSuspensionPeriods, type PayrollProfile } from "@/modules/commissions/payroll-settings";
import { parse } from "@/server/api/validate";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { loadAllowancePeriods } from "@/server/services/allowance-rates";
import { conflict, notFound, nowIso, transact } from "@/server/services/common";

type ProfileRow = Omit<PayrollProfile, "memberId" | "overrides" | "suspensionPeriods"> & { member: { id: string }; suspensionPeriods: unknown };
export type PayrollSettings = { profiles: PayrollProfile[] };

const PROFILE_FIELDS = "member { id } position version appointmentDate engagementEndDate suspensionPeriods";

function fromProfileRow(row: ProfileRow): PayrollProfile {
  return {
    memberId: row.member.id,
    position: PayrollPosition.parse(row.position),
    version: row.version,
    appointmentDate: row.appointmentDate,
    engagementEndDate: row.engagementEndDate,
    suspensionPeriods: PayrollSuspensionPeriods.parse(row.suspensionPeriods),
  };
}

const loadProfiles = async () => (await listAll<ProfileRow>("payrollProfiles", PROFILE_FIELDS, { orderBy: "[{ memberId: ASC }]" })).map(fromProfileRow);

/** Server calculation input for one month's new build. Closed periods must use their frozen snapshots instead. */
export async function loadPayrollSettings(month: string) {
  const [profiles, periods] = await Promise.all([loadProfiles(), loadAllowancePeriods()]);
  const positionPeriod = (position: PayrollPosition) => periodForMonth(periods.positions.filter((period) => period.position === position), month)!;
  const overridePeriod = (memberId: string) => periodForMonth(periods.overrides.filter((period) => period.memberId === memberId), month);
  const positionTerms: Record<PayrollPosition, { terms: AllowanceTerms }> = { SM: positionPeriod("SM"), SSM: positionPeriod("SSM"), SVD: positionPeriod("SVD") };
  return {
    profiles: profiles.map((profile): PayrollProfile => {
      const own = overridePeriod(profile.memberId);
      return { ...profile, overrides: { ba: own?.ba ?? null, pa: own?.pa ?? null, pbRateBp: own?.pbRateBp ?? null } };
    }),
    positionTerms,
    positionRates: (["SVD", "SSM", "SM"] as const).map((position) => {
      const period = positionPeriod(position);
      const { ba, pa, pbRateBp, baTarget, paTarget, pbTarget } = period.terms;
      return { position, ba, pa, pbRateBp, baTarget, paTarget, pbTarget, effectiveDate: appliedEffectiveDate(period, undefined, month) };
    }),
    /** The leader's own rate for the month; all three blank means the position rate applies. */
    override: (memberId: string) => {
      const own = overridePeriod(memberId);
      return own && [own.ba, own.pa, own.pbRateBp].some((value) => value !== null) ? { ba: own.ba, pa: own.pa, pbRateBp: own.pbRateBp } : null;
    },
    effectiveDate: (memberId: string, position: PayrollPosition) => appliedEffectiveDate(positionPeriod(position), overridePeriod(memberId), month),
  };
}

export async function readPayrollSettings(actor: Actor): Promise<PayrollSettings> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "view");
  return { profiles: await loadProfiles() };
}

const staleSettings = () => conflict("stale_payroll_settings", "Payroll settings have changed. Reload and try again.");

export async function savePayrollSettings(actor: Actor, body: unknown) {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const input = parse(PayrollSettingsBody, body);
  const old = await dbRead<{ member: { designation: string } | null; payrollProfiles: ProfileRow[] }>(
    `query($id: UUID!) {
      member(id: $id) { designation }
      payrollProfiles(where: { memberId: { eq: $id } }, limit: 1) { ${PROFILE_FIELDS} }
    }`, { id: input.memberId },
  );
  if (!old.member) throw notFound("Seller");
  const position = PayrollPosition.safeParse(old.member.designation);
  if (!position.success) throw conflict("not_payroll_leader", "Payroll profiles are only for IST leaders (SM, SSM and SVD).");
  const previous = old.payrollProfiles[0] ? fromProfileRow(old.payrollProfiles[0]) : null;
  if ((previous?.version ?? 0) !== input.version) throw staleSettings();
  const { memberId, version, appointmentDate, engagementEndDate, suspensionPeriods, reason } = input;
  const profile = { memberId, version: version + 1, position: position.data, appointmentDate, engagementEndDate, suspensionPeriods } satisfies PayrollProfile;
  const data = { position: position.data, appointmentDate, engagementEndDate, suspensionPeriods, version: version + 1, updatedAt: nowIso() };
  try {
    await transact(actor, {
      variableDefinitions: `$data: PayrollProfile_Data!${version > 0 ? ", $key: UUID!, $version: Int!" : ""}`,
      fields: version === 0 ? "setting: payrollProfile_insert(data: $data)"
        : `setting: payrollProfile_updateMany(where: { memberId: { eq: $key }, version: { eq: $version } }, data: $data) @check(expr: "this == 1", message: "STALE_PAYROLL_SETTINGS")`,
      variables: version === 0 ? { data: { ...data, memberId } } : { data, key: memberId, version },
      audit: [{ action: "PAYROLL_PROFILE_SAVED", entityType: "member", entityId: memberId, details: {
        module: "commissions", previousValue: previous === null ? null : JSON.stringify(previous),
        newValue: JSON.stringify(profile), reason,
      } }],
      markers: { STALE_PAYROLL_SETTINGS: staleSettings() },
    });
  } catch (error) {
    // Concurrent first saves contend on the primary key, so only one can commit its audit.
    if (version === 0 && uniqueViolation(error)) throw staleSettings();
    throw error;
  }
  return { kind: input.kind, profile };
}
