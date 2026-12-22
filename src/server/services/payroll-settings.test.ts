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
};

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
    { overrides: { ba: 0, pa: null, pbRateBp: null } },
    { suspensionPeriods: [{ startDate: "2026-10-20", endDate: "2026-10-19" }] },
    { suspensionPeriods: [{ startDate: "2026-10-16", endDate: "2026-10-20" }, { startDate: "2026-10-20", endDate: null }] },
    { suspensionPeriods: [{ startDate: "2026-10-16", endDate: null }, { startDate: "2026-11-10", endDate: null }] },
  ])("rejects invalid or unsupported profile input: %j", async (patch) => {
    await expect(savePayrollSettings(admin, { ...profile, ...patch })).rejects.toMatchObject({ status: 422 });
    expect(dbRead).not.toHaveBeenCalled();
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("rejects non-leader profiles", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "OST" }, payrollProfiles: [] });
    await expect(savePayrollSettings(admin, profile)).rejects.toMatchObject({ status: 409 });
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("resolves one month's rates from the dated periods, with shipped figures as the baseline", async () => {
    vi.mocked(listAll).mockImplementation(async (name: string) => (name === "payrollProfiles"
      ? [{ ...profile, member: { id: memberId }, position: "SM", version: 3 }]
      : name === "allowanceRatePeriods"
        ? [{ position: "SM", startMonth: "2027-04", version: 1, baTarget: "23000000", paTarget: "104000000", pbTarget: "202000000", ba: "1600000", pa: "1800000", pbRateBp: 110 }]
        : [{ member: { id: memberId, displayName: "Leader", designation: "SM" }, startMonth: "2027-02", version: 1, ba: "0", pa: "12345678901234", pbRateBp: null }]));
    const march = await loadPayrollSettings("2027-03");
    expect(march.positionTerms.SM.terms).toMatchObject({ baTarget: 20_000_000, ba: 1_500_000 });
    expect(march.profiles[0].overrides).toEqual({ ba: 0, pa: 12_345_678_901_234, pbRateBp: null });
    expect(march.effectiveDate(memberId, "SM")).toBe("2027-02-01");
    const april = await loadPayrollSettings("2027-04");
    expect(april.positionTerms.SM.terms).toMatchObject({ baTarget: 23_000_000, ba: 1_600_000 });
    expect(april.effectiveDate(memberId, "SM")).toBe("2027-04-01");
    const before = await loadPayrollSettings("2026-12");
    expect(before.profiles[0].overrides).toEqual({ ba: null, pa: null, pbRateBp: null });
    expect(before.effectiveDate(memberId, "SM")).toBeNull();
  });

  it("inserts a profile and its audit in one transaction", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "SM" }, payrollProfiles: [] });
    const saved = await savePayrollSettings(admin, profile);
    expect(saved).toMatchObject({ kind: "profile", profile: { version: 1, position: "SM" } });
    const [[query, vars]] = vi.mocked(dbWrite).mock.calls;
    expect(query).toContain("@transaction");
    expect(query).toContain("payrollProfile_insert");
    expect(query).toContain("auditEvent_insert");
    expect(vars?.data).toMatchObject({ memberId, version: 1, appointmentDate: profile.appointmentDate });
    expect(vars?.audit0).toMatchObject({ actorId: admin.userId, action: "PAYROLL_PROFILE_SAVED", entityId: memberId, details: { module: "commissions", previousValue: null, reason: profile.reason } });
  });

  it("does not write for a stale client version", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "SM" }, payrollProfiles: [{ ...profile, member: { id: memberId }, position: "SM", version: 3 }] });
    await expect(savePayrollSettings(admin, profile)).rejects.toMatchObject({ status: 409, code: "stale_payroll_settings" });
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("reports a racing first write as a conflict", async () => {
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "SM" }, payrollProfiles: [] });
    vi.mocked(dbWrite).mockRejectedValueOnce(new Error("violates SQL unique constraint: payrollProfiles_pkey"));
    await expect(savePayrollSettings(admin, profile)).rejects.toMatchObject({ status: 409, code: "stale_payroll_settings" });
  });
});
