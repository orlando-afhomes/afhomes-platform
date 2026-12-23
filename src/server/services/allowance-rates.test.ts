// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDevIdentity } from "@/data/seed/dev-identities";
import type { Actor } from "@/server/auth/actor";
import { dbRead, dbWrite, listAll } from "@/server/db";
import { readAllowanceRates, saveAllowanceRate } from "./allowance-rates";

vi.mock("@/server/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/server/db")>(), dbRead: vi.fn(), dbWrite: vi.fn(), listAll: vi.fn(),
}));

const memberId = "bf060ab848614993af55593db866a0ad";
const actor = (identityId: string): Actor => ({ userId: memberId, identity: getDevIdentity(identityId), portal: "admin", accountStatus: "active" });
const admin = actor("dev-admin");
const terms = { baTarget: 100, paTarget: 200, pbTarget: 300, ba: 10, pa: 20, pbRateBp: 100 };
const stored = (startMonth: string, version = 1) => ({ position: "SM", startMonth, version, ...terms });
const add = { action: "add", kind: "position", position: "SM", startMonth: "2027-06", terms, reason: "Approved" };

function periods(rows: unknown[], overrides: unknown[] = []) {
  vi.mocked(listAll).mockImplementation(async (name: string) => (name === "allowanceRatePeriods" ? rows : name === "members" ? [] : overrides));
}
const written = () => vi.mocked(dbWrite).mock.calls.at(-1) as [string, Record<string, any>]; // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(() => { vi.resetAllMocks(); vi.useFakeTimers({ now: new Date("2027-05-15T04:00:00Z"), toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });

describe("allowance rates", () => {
  it("needs the rates permission", async () => {
    await expect(readAllowanceRates(actor("dev-finance"))).rejects.toMatchObject({ status: 403 });
    await expect(saveAllowanceRate(actor("dev-finance"), add)).rejects.toMatchObject({ status: 403 });
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("lists each position with its baseline and status", async () => {
    periods([stored("2027-04"), stored("2027-07")]);
    const view = await readAllowanceRates(admin);
    expect(view.positions.filter((row) => row.position === "SM").map((row) => [row.startMonth, row.status, row.canDelete])).toEqual([
      [null, "expired", false], ["2027-04", "active", true], ["2027-07", "scheduled", true],
    ]);
    expect(view.positions.filter((row) => row.position === "SVD")).toMatchObject([{ startMonth: null, status: "active", canDelete: false }]);
  });

  it("adds a period and its audit in one transaction", async () => {
    periods([]);
    await saveAllowanceRate(admin, add);
    const [query, vars] = written();
    expect(query).toContain("allowanceRatePeriod_insert");
    expect(query).toContain("auditEvent_insert");
    expect(vars.data).toMatchObject({ position: "SM", startMonth: "2027-06", ba: "10" });
    // Versions of new rows come from the clock, and every change moves the payroll guard.
    expect(vars.data.version).toBe(Math.floor(Date.now() / 1000));
    expect(query).toContain('scheduleKey: { eq: "allowance-rates" }');
    expect(vars.audit0).toMatchObject({ action: "PAYROLL_POSITION_TERMS_SAVED", details: { reason: "Approved" } });
  });

  it("saves the first baseline edit as a new row", async () => {
    periods([]);
    await saveAllowanceRate(admin, { action: "edit", kind: "position", position: "SM", startMonth: null, version: 0, terms, reason: "Approved" });
    expect(written()[1].data).toMatchObject({ startMonth: "0000-00" });
  });

  it("guards edits and deletes with the version", async () => {
    periods([stored("2027-04", 2)]);
    await saveAllowanceRate(admin, { action: "delete", kind: "position", position: "SM", startMonth: "2027-04", version: 2, reason: "Wrong entry" });
    const [query, vars] = written();
    expect(query).toMatch(/allowanceRatePeriod_deleteMany\(where: .*version: \{ eq: \$version \}.*@check/);
    expect(vars).toMatchObject({ key: "SM", start: "2027-04", version: 2 });
  });

  it.each([
    ["a stale version", { action: "edit", startMonth: "2027-04", version: 1, terms }, 409],
    ["an ended period", { action: "edit", startMonth: null, version: 0, terms }, 409],
    ["moving a started period", { action: "edit", startMonth: "2027-04", version: 2, newStartMonth: "2027-08", terms }, 422],
    ["a past start month", { action: "add", startMonth: "2027-04", terms }, 422],
    ["a taken start month", { action: "add", startMonth: "2027-07", terms }, 422],
  ])("refuses %s", async (_name, patch, status) => {
    periods([stored("2027-04", 2), stored("2027-07")]);
    await expect(saveAllowanceRate(admin, { kind: "position", position: "SM", reason: "Approved", ...patch })).rejects.toMatchObject({ status });
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it("reports a start month taken at the same moment as a conflict, also for a move", async () => {
    periods([stored("2027-07")]);
    vi.mocked(dbWrite).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("violates SQL unique constraint: allowanceRatePeriods_pkey"));
    await expect(saveAllowanceRate(admin, { action: "edit", kind: "position", position: "SM", startMonth: "2027-07", version: 1, newStartMonth: "2027-08", terms, reason: "Approved" }))
      .rejects.toMatchObject({ status: 409, code: "stale_allowance_rate" });
  });

  it("keeps the baseline from being deleted", async () => {
    periods([]);
    await expect(saveAllowanceRate(admin, { action: "delete", kind: "position", position: "SM", startMonth: null, version: 0, reason: "x" }))
      .rejects.toMatchObject({ status: 409, code: "baseline_period" });
  });

  it("adds a blank override to return a leader to the position rate, for IST leaders only", async () => {
    periods([]);
    const body = { action: "add", kind: "override", memberId, startMonth: "2027-05", ba: null, pa: null, pbRateBp: null, reason: "Ended" };
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "OST" } });
    await expect(saveAllowanceRate(admin, body)).rejects.toMatchObject({ status: 409 });
    vi.mocked(dbRead).mockResolvedValueOnce({ member: { designation: "SM" } });
    await saveAllowanceRate(admin, body);
    expect(written()[1].data).toMatchObject({ memberId, startMonth: "2027-05", ba: null });
  });
});
