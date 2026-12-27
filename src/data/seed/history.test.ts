import { describe, expect, it } from "vitest";
import { buildHistory, buildSamplePeople } from "./history";
import { liveTarget } from "./live-target";
import { isSampleEmail } from "./sample-marker";

describe("live sample data", () => {
  it("touches the live database only when it is named in full", () => {
    expect(liveTarget([])).toEqual({ live: false, project: "demo-afhomes", apply: false, remove: false });
    expect(liveTarget(["--project", "afhomes-platform"])).toMatchObject({ live: true, apply: false });
    expect(() => liveTarget(["--project", "other"])).toThrow();
    expect(() => liveTarget(["--yes"])).toThrow();
  });

  it("marks every person and customer as sample and adds no sign-in, role, rate or number reservation", () => {
    const people = buildSamplePeople("2026-12-27");
    const history = buildHistory({ today: "2026-12-27", members: people.members, staff: people.staff, outletIds: new Map(), taken: { vip: [], customerNumbers: [], paymentReferences: [] }, markNames: true });
    const rows = [...people.rows, ...history.rows];
    for (const row of rows) {
      if (row.type === "Member" || row.type === "Customer") {
        expect(isSampleEmail(row.data.normalizedEmail as string)).toBe(true);
        expect(row.data.displayName).toContain("Sample");
      }
      if (row.type === "UserAccount") {
        expect(isSampleEmail(row.data.email as string)).toBe(true);
        expect(row.data).toMatchObject({ status: "deactivated" });
        expect(row.data.firebaseUid).toBeUndefined();
      }
      if (row.type === "IgpProject") expect(row.data.name).toMatch(/^Sample /);
    }
    const types = new Set(rows.map((row) => row.type));
    for (const type of ["RoleAssignment", "CommissionRatePeriod", "CommissionRateSetting", "AllowanceRatePeriod", "IssuedNumberReservation", "Accreditation", "IgpAccreditation", "CommissionPayoutList", "ClosedMonth"]) {
      expect(types).not.toContain(type);
    }
  });
});
