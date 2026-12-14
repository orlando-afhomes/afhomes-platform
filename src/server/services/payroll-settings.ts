import "server-only";
import { SHIPPED_ALLOWANCE_TERMS, type AllowanceTerms } from "@/modules/commissions/allowances";
import { PayrollPosition, PayrollSettingsBody, PayrollSuspensionPeriods, type PayrollProfile } from "@/modules/commissions/payroll-settings";
import { parse } from "@/server/api/validate";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { centavosToInt64, int64ToCentavos } from "@/server/money";
import { conflict, notFound, nowIso, transact } from "@/server/services/common";

type WireMoney = string | number;
type ProfileRow = Omit<PayrollProfile, "memberId" | "overrides" | "suspensionPeriods"> & {
  member: { id: string };
  suspensionPeriods: unknown;
  baOverride: WireMoney | null;
  paOverride: WireMoney | null;
  pbRateBpOverride: number | null;
};
type PositionRow = { position: PayrollPosition; version: number; pbRateBp: number } & Record<Exclude<keyof AllowanceTerms, "pbRateBp">, WireMoney>;
type PositionSettings = { version: number; terms: AllowanceTerms };
export type PayrollSettings = { profiles: PayrollProfile[]; positionTerms: Record<PayrollPosition, PositionSettings> };

const PROFILE_FIELDS = "member { id } position version appointmentDate engagementEndDate suspensionPeriods baOverride paOverride pbRateBpOverride";
const TERMS_FIELDS = "position version baTarget paTarget pbTarget ba pa pbRateBp";

function fromProfileRow(row: ProfileRow): PayrollProfile {
  return {
    memberId: row.member.id,
    position: PayrollPosition.parse(row.position),
    version: row.version,
    appointmentDate: row.appointmentDate,
    engagementEndDate: row.engagementEndDate,
    suspensionPeriods: PayrollSuspensionPeriods.parse(row.suspensionPeriods),
    overrides: {
      ba: row.baOverride == null ? null : int64ToCentavos(row.baOverride),
      pa: row.paOverride == null ? null : int64ToCentavos(row.paOverride),
      pbRateBp: row.pbRateBpOverride,
    },
  };
}

function fromPositionRow(row: PositionRow): PositionSettings {
  return { version: row.version, terms: {
    baTarget: int64ToCentavos(row.baTarget), paTarget: int64ToCentavos(row.paTarget), pbTarget: int64ToCentavos(row.pbTarget),
    ba: int64ToCentavos(row.ba), pa: int64ToCentavos(row.pa), pbRateBp: row.pbRateBp,
  } };
}

const shipped = (position: PayrollPosition): PositionSettings => ({ version: 0, terms: { ...SHIPPED_ALLOWANCE_TERMS[position] } });

/** Server calculation input for new builds. Closed periods must use their frozen snapshots instead. */
export async function loadPayrollSettings(): Promise<PayrollSettings> {
  const [profiles, { payrollPositionTerms }] = await Promise.all([
    listAll<ProfileRow>("payrollProfiles", PROFILE_FIELDS, { orderBy: "[{ memberId: ASC }]" }),
    dbRead<{ payrollPositionTerms: PositionRow[] }>(`query { payrollPositionTerms { ${TERMS_FIELDS} } }`),
  ]);
  const positionTerms = { SM: shipped("SM"), SSM: shipped("SSM"), SVD: shipped("SVD") };
  for (const row of payrollPositionTerms) positionTerms[PayrollPosition.parse(row.position)] = fromPositionRow(row);
  return { profiles: profiles.map(fromProfileRow), positionTerms };
}

export async function readPayrollSettings(actor: Actor): Promise<PayrollSettings> {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "view");
  return loadPayrollSettings();
}

const staleSettings = () => conflict("stale_payroll_settings", "Payroll settings have changed. Reload and try again.");
const optionalMoney = (amount: number | null) => amount === null ? null : centavosToInt64(amount);

async function saveSetting(actor: Actor, change: {
  table: "payrollProfile" | "payrollPositionTerm";
  key: string;
  version: number;
  columns: Record<string, unknown>;
  audit: { action: string; entityType: string; previous: unknown; next: unknown; reason: string };
}) {
  const { table, key, version, columns, audit } = change;
  const type = table === "payrollProfile" ? "PayrollProfile" : "PayrollPositionTerms";
  const isProfile = table === "payrollProfile";
  const keyColumn = isProfile ? "memberId" : "position";
  const data = { ...columns, version: version + 1, updatedAt: nowIso() };
  try {
    await transact(actor, {
      variableDefinitions: `$data: ${type}_Data!${version > 0 ? `, $key: ${isProfile ? "UUID" : "String"}!, $version: Int!` : ""}`,
      fields: version === 0 ? `setting: ${table}_insert(data: $data)`
        : `setting: ${table}_updateMany(where: { ${keyColumn}: { eq: $key }, version: { eq: $version } }, data: $data) @check(expr: "this == 1", message: "STALE_PAYROLL_SETTINGS")`,
      variables: version === 0 ? { data: { ...data, [keyColumn]: key } } : { data, key, version },
      audit: [{ action: audit.action, entityType: audit.entityType, entityId: key, details: {
        module: "commissions", previousValue: audit.previous === null ? null : JSON.stringify(audit.previous),
        newValue: JSON.stringify(audit.next), reason: audit.reason,
      } }],
      markers: { STALE_PAYROLL_SETTINGS: staleSettings() },
    });
  } catch (error) {
    // Concurrent first saves contend on the primary key, so only one can commit its audit.
    if (version === 0 && uniqueViolation(error)) throw staleSettings();
    throw error;
  }
}

export async function savePayrollSettings(actor: Actor, body: unknown) {
  requireOperation(actor, "commission.rates.manage");
  requireModuleAction(actor, "commissions", "edit");
  const input = parse(PayrollSettingsBody, body);
  if (input.kind === "profile") {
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
    const { memberId, version, appointmentDate, engagementEndDate, suspensionPeriods, overrides, reason } = input;
    const profile = { memberId, version: version + 1, position: position.data, appointmentDate, engagementEndDate, suspensionPeriods, overrides } satisfies PayrollProfile;
    await saveSetting(actor, {
      table: "payrollProfile", key: memberId, version,
      columns: { position: position.data, appointmentDate, engagementEndDate, suspensionPeriods, baOverride: optionalMoney(overrides.ba), paOverride: optionalMoney(overrides.pa), pbRateBpOverride: overrides.pbRateBp },
      audit: { action: "PAYROLL_PROFILE_SAVED", entityType: "member", previous, next: profile, reason },
    });
    return { kind: input.kind, profile };
  }

  const { position, version, terms, reason } = input;
  const { payrollPositionTerms: [row] } = await dbRead<{ payrollPositionTerms: PositionRow[] }>(
    `query($position: String!) { payrollPositionTerms(where: { position: { eq: $position } }, limit: 1) { ${TERMS_FIELDS} } }`, { position },
  );
  const previous = row ? fromPositionRow(row) : shipped(position);
  if (previous.version !== version) throw staleSettings();
  await saveSetting(actor, {
    table: "payrollPositionTerm", key: position, version,
    columns: { baTarget: centavosToInt64(terms.baTarget), paTarget: centavosToInt64(terms.paTarget), pbTarget: centavosToInt64(terms.pbTarget), ba: centavosToInt64(terms.ba), pa: centavosToInt64(terms.pa), pbRateBp: terms.pbRateBp },
    audit: { action: "PAYROLL_POSITION_TERMS_SAVED", entityType: "commission-position-rate", previous: previous.terms, next: terms, reason },
  });
  return { kind: input.kind, position, version: version + 1, terms };
}
