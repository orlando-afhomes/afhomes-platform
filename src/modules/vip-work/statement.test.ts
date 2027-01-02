import { describe, expect, it } from "vitest";
import type { PointsUse } from "@/modules/customer-portal/points-use";
import type { GiftLedgerEntry } from "@/modules/stay-points/types";
import { monthBefore, statementText } from "./statement";

const entry = (change: Partial<GiftLedgerEntry>): GiftLedgerEntry => ({ membershipId: "m", vipNumber: "V", tranche: 1, bucket: "weekday", type: "release", points: 7_000, date: "2026-12-05", reference: null, actorId: "system", ...change });
const use = (change: Partial<PointsUse>): PointsUse => ({ id: "u", date: "2026-12-10", kind: "used", weekday: -1_000, weekend: 0, reference: "VS-1", place: "Front Desk", customerId: "c", ...change });
const input = { month: "2026-12", today: "2027-01-02", customerId: "c", transferDate: null, entries: [] as GiftLedgerEntry[], uses: [] as PointsUse[], balance: { weekday: 6_000, weekend: 3_000 } };

describe("monthly statement", () => {
  it("is about the month that ended", () => {
    expect(monthBefore("2027-01-01")).toBe("2026-12");
    expect(monthBefore("2027-03-07")).toBe("2027-02");
  });

  it("lists the month in English and Filipino, with the balance of the day it is sent and no peso value", () => {
    const text = statementText({
      ...input,
      entries: [entry({}), entry({ bucket: "weekend", points: 3_000 }), entry({ type: "expiry", points: 200, date: "2026-12-20" }), entry({ date: "2026-11-30" })],
      uses: [use({}), use({ kind: "returned", weekday: 500, date: "2026-12-11" }), use({ date: "2027-01-01" })],
    });
    expect(text.split("\n").slice(0, 2)).toEqual(["AFhomes Stay Points statement for December 2026", ""]);
    expect(text).toContain("December 10, 2026: Points used, weekday 1,000, weekend 0 (Front Desk)");
    expect(text).toContain("Points added: weekday 7,000, weekend 3,000");
    expect(text).toContain("Points returned: weekday 500, weekend 0");
    expect(text).toContain("Points lost: weekday 200, weekend 0");
    expect(text).toContain("Balance on January 2, 2027: weekday 6,000, weekend 3,000");
    expect(text).toContain("Mga points na nagamit: weekday 1,000, weekend 0");
    expect(text).toContain("Balanse noong Enero 2, 2027: weekday 6,000, weekend 3,000");
    expect(text).not.toMatch(/₱|peso|PHP|November|Nobyembre/i);
  });

  it("says plainly that nothing happened", () => {
    const text = statementText(input);
    expect(text).toContain("No points movements.");
    expect(text).toContain("Walang galaw ang points.");
  });

  it("never tells the new holder what the former holder did", () => {
    const text = statementText({
      ...input, transferDate: "2026-12-15",
      entries: [entry({}), entry({ type: "transfer", points: 6_000, date: "2026-12-15" }), entry({ date: "2026-12-16", points: 111 })],
      uses: [use({ customerId: "former", date: "2026-12-20", place: "Former Room" }), use({ customerId: null, date: "2026-12-14", place: "Former Spa" }), use({ customerId: "c", date: "2026-12-21", place: "New Room" })],
    });
    expect(text).not.toMatch(/Former|7,000|December 15/);
    expect(text).toContain("Points added: weekday 111, weekend 0");
    expect(text).toContain("New Room");
  });
});
