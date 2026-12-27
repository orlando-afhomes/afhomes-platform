import type { PortalOverview } from "@/modules/customer-portal/types";

/** A working Gold card in its second gift year. Tests change only what they check. */
export function sampleOverview(change: Partial<PortalOverview> = {}): PortalOverview {
  return {
    member: {
      firstName: "Rosa", displayName: "Rosa Maria Santos", vipNumber: "26031500012G1C01S", tier: "gold", tierName: "Gold", activatedOn: "2026-03-15", claimedOn: "2026-03-20",
      validUntil: "2046-03-15", photoUrl: null, appOpenedOn: "2026-12-20", discountPercent: 25,
    },
    notice: null,
    cardCode: `AFH1.${"0A".repeat(16)}.${"1B".repeat(16)}`,
    claim: { weekday: 0, weekend: 0, total: 0, years: [], auto: false },
    points: { state: "ready", weekday: 20000, weekend: 5000, total: 25000, firstPointsOn: null, goalNeeded: false, estimated: false },
    gifts: [
      { year: 1, from: "2026-03-20", to: "2027-03-20", arrivesOn: "2028-03-20", estimated: false, status: "received", goalNeeded: false, minimumCentavos: 5_000_000, approvedCentavos: 5_200_000, pendingCentavos: 0, weekdayPoints: 20000, weekendPoints: 5000 },
      { year: 2, from: "2027-03-21", to: "2028-03-20", arrivesOn: "2029-03-20", estimated: true, status: "current", goalNeeded: true, minimumCentavos: 5_000_000, approvedCentavos: 2_000_000, pendingCentavos: 550_050, weekdayPoints: 20000, weekendPoints: 5000 },
      { year: 3, from: "2028-03-21", to: "2029-03-20", arrivesOn: "2030-03-20", estimated: true, status: "later", goalNeeded: true, minimumCentavos: 5_000_000, approvedCentavos: 0, pendingCentavos: 0, weekdayPoints: 20000, weekendPoints: 5000 },
    ],
    currentYear: 2,
    events: [{ id: "e1", date: "2028-03-20", kind: "received", weekday: 20000, weekend: 5000, year: 1 }],
    purchases: [
      { id: "p1", date: "2027-05-02", place: "ALM Japanese Restaurant", reference: "SPB-20270502-0001", grossCentavos: 600_050, excludedCentavos: 50_000, amountCentavos: 550_050, refundedCentavos: 0, status: "checking" },
      { id: "p2", date: "2027-04-10", place: null, reference: "SPB-20270410-0001", grossCentavos: 2_000_000, excludedCentavos: 0, amountCentavos: 2_000_000, refundedCentavos: 100_000, status: "counted" },
      { id: "p3", date: "2027-04-01", place: "Resort", reference: null, grossCentavos: 90_000, excludedCentavos: 0, amountCentavos: 90_000, refundedCentavos: 0, status: "not_counted" },
    ],
    receipts: [],
    ...change,
  };
}
