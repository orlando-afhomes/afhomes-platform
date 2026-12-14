// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDevIdentity } from "@/data/seed/dev-identities";
import type { Actor } from "@/server/auth/actor";
import { dbRead, dbWrite, listAll } from "@/server/db";
import { loadPayrollSettings, readPayrollSettings, savePayrollSettings } from "./payroll-settings";

// Keep authorization, payload parsing, and the real transaction/audit builder in the test.
vi.mock("@/server/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/server/db")>(), dbRead: vi.fn(), dbWrite: vi.fn(), listAll: vi.fn(),
}));

const memberId = "bf060ab848614993af55593db866a0ad";
const actor = (identityId: string): Actor => ({ userId: memberId, identity: getDevIdentity(identityId), portal: "admin", accountStatus: "active" });
const admin = actor("dev-admin");
const finance = actor("dev-finance");
const profile = {
  kind: "profile", memberId, version: 0, reason: "Approved service terms",
  appointmentDate: "2026-09-01", engagementEndDate: "2026-11-30",
  suspensionPeriods: [{ startDate: "2026-10-16", endDate: "2026-10-20" }],
  overrides: { ba: 0, pa: null, pbRateBp: 125 },
};
const terms = { baTarget: 23_000_000, paTarget: 104_000_000, pbTarget: 202_000_000, ba: 1_600_000, pa: 1_800_000, pbRateBp: 110 };
const position = { kind: "position", position: "SM", version: 0, reason: "Approved position terms", terms };

beforeEach(() => { vi.resetAllMocks(); });

describe("payroll settings", () => {
  it("denies payroll settings reads and writes without rates management", async () => {
    await expect(readPayrollSettings(finance)).rejects.toMatchObject({ status: 403 });
    await expect(savePayrollSettings(finance, profile)).rejects.toMatchObject({ status: 403 });
    expect(dbRead).not.toHaveBeenCalled();
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it.each([
    { appointmentDate: "2026-02-30" },
    { engagementEndDate: "2026-08-31" },
    { reason: "  " },
    { version: -1 },
    { totals: { ba: 5 } },
    { overrides: { ba: 1.1, pa: null, pbRateBp: null } },
    { overrides: { ba: null, pa: null, pbRateBp: 10_001 } },
    { overrides: { ba: null, pa: null, pbRateBp: null, baTarget: 0 } },
    { suspensionPeriods: [{ startDate: "2026-10-20", endDate: "2026-10-19" }] },
    { suspensionPeriods: [{ startDate: "2026-10-16", endDate: "2026-10-20" }, { startDate: "2026-10-20", endDate: null }] },
    { suspensionPeriods: [{ startDate: "2026-10-16", endDate: null }, { startDate: "2026-11-10", endDate: null }] },
  ])("rejects invalid or unsupported profile input: %j", async (patch) => {
    await expect(savePayrollSettings(admin, { ...profile, ...patch })).rejects.toMatchObject({ status: 422 });
    expect(dbRead).not.toHaveBeenCalled();
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("rejects custom payroll totals and OST position terms", async () => {
    await expect(savePayrollSettings(admin, { ...position, terms: { ...terms, total: 1000 } })).rejects.toMatchObject({ status: 422 });
    await expect(savePayrollSettings(admin, { ...position, position: "OST" })).rejects.toMatchObject({ status: 422 });
  });

  it("rejects non-leader profiles", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "OST" }, payrollProfiles: [] });
    await expect(savePayrollSettings(admin, profile)).rejects.toMatchObject({ status: 409 });
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("returns shipped defaults and combines stored terms and explicit zero overrides without losing precision", async () => {
    vi.mocked(listAll).mockResolvedValueOnce([
      { ...profile, member: { id: memberId }, position: "SSM", version: 3, baOverride: "0", paOverride: "12345678901234", pbRateBpOverride: null },
    ]);
    vi.mocked(dbRead).mockResolvedValueOnce({
      payrollPositionTerms: [{ ...terms, position: "SM", version: 4, baTarget: "23000000", paTarget: "104000000", pbTarget: "202000000", ba: "1600000", pa: "1800000" }],
    });
    const result = await loadPayrollSettings();
    expect(result.profiles).toEqual([{ memberId, position: "SSM", version: 3, appointmentDate: profile.appointmentDate, engagementEndDate: profile.engagementEndDate, suspensionPeriods: profile.suspensionPeriods, overrides: { ba: 0, pa: 12_345_678_901_234, pbRateBp: null } }]);
    expect(result.positionTerms.SM).toEqual({ version: 4, terms });
    expect(result.positionTerms.SVD).toEqual({ version: 0, terms: { baTarget: 180_000_000, paTarget: 500_000_000, pbTarget: 1_000_000_000, ba: 5_000_000, pa: 5_000_000, pbRateBp: 200 } });
  });

  it("inserts a profile and its audit in one transaction", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "SM" }, payrollProfiles: [] });
    const saved = await savePayrollSettings(admin, profile);
    expect(saved).toMatchObject({ kind: "profile", profile: { version: 1, position: "SM", overrides: profile.overrides } });
    const [[query, vars]] = vi.mocked(dbWrite).mock.calls;
    expect(query).toContain("@transaction");
    expect(query).toContain("payrollProfile_insert");
    expect(query).toContain("auditEvent_insert");
    expect(vars?.data).toMatchObject({ memberId, version: 1, appointmentDate: profile.appointmentDate, baOverride: "0", paOverride: null });
    expect(vars?.audit0).toMatchObject({ actorId: admin.userId, action: "PAYROLL_PROFILE_SAVED", entityId: memberId, details: { module: "commissions", previousValue: null, reason: profile.reason } });
  });

  it("does not write for a stale client version", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ payrollPositionTerms: [{ ...terms, position: "SM", version: 3 }] });
    await expect(savePayrollSettings(admin, position)).rejects.toMatchObject({ status: 409, code: "stale_payroll_settings" });
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("uses a checked version update so a racing save cannot write the audit either", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ payrollPositionTerms: [{ ...terms, position: "SM", version: 3 }] });
    vi.mocked(dbWrite).mockRejectedValueOnce(new Error("STALE_PAYROLL_SETTINGS (aborted)"));
    await expect(savePayrollSettings(admin, { ...position, version: 3, terms: { ...terms, ba: 1_750_000 } })).rejects.toMatchObject({ status: 409, code: "stale_payroll_settings" });
    const [[query, vars]] = vi.mocked(dbWrite).mock.calls;
    expect(query).toMatch(/payrollPositionTerm_updateMany.*version: \{ eq: \$version \}.*@check\(expr: "this == 1"/);
    expect(vars?.version).toBe(3);
    expect(vars?.data).toMatchObject({ version: 4, ba: "1750000" });
    expect(vars?.audit0).toMatchObject({ action: "PAYROLL_POSITION_TERMS_SAVED", details: { previousValue: expect.stringContaining('"ba":1600000'), newValue: expect.stringContaining('"ba":1750000') } });
  });

  it("reports a racing first write as a conflict", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ payrollPositionTerms: [] });
    vi.mocked(dbWrite).mockRejectedValueOnce(new Error("violates SQL unique constraint: payrollPositionTerms_pkey"));
    await expect(savePayrollSettings(admin, position)).rejects.toMatchObject({ status: 409, code: "stale_payroll_settings" });
  });
});
