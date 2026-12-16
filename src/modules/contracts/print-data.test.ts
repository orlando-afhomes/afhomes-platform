import { describe, expect, it } from "vitest";
import { canPrintGrant, firstPaymentSummary, printCustomerData, raNumberOf, reservationVerifierName, templateKeyFor } from "./print-data";
import type { Contract } from "./types";
import type { Payment } from "@/modules/finance/types";

const contract = {
  productCode: "G1",
  schemeId: "scheme-installment-4m",
  schemeStatus: "configured",
  status: "finalized",
  classification: "S",
  vipNumber: "26112300001G1T04S",
  priceCentavos: 39_000_000,
  validityYears: 22,
  benefits: { vipDiscountPercent: 25, earningCycles: 20, lifetimePoints: 500_000, pointsPerCycle: 25_000, weekdayPointsPerCycle: 17_500, weekendPointsPerCycle: 7_500, minSpendPerCycleCentavos: 300_000, supplementaryHolders: 1 },
  schedule: [
    { seq: 1, label: "Reservation fee", amountCentavos: 1_000_000, purpose: "reservation", dueDate: "2026-11-23" },
    ...Array.from({ length: 4 }, (_, i) => ({ seq: i + 2, label: `MA${i + 1}`, amountCentavos: 9_500_000, purpose: "installment" as const, dueDate: "2026-12-23" })),
  ],
} as Contract;

describe("printable VIP documents", () => {
  it("selects the tier agreement and requires a numbered Grant with verified payment", () => {
    expect(templateKeyFor("reservation", contract)).toBe("reservation-gold");
    expect(canPrintGrant({ ...contract, vipNumber: undefined }, [])).toBe(false);
    expect(canPrintGrant({ ...contract, status: "submitted" }, [])).toBe(false);
  });

  it("unlocks the Grant before signing or finalization and pauses Grant reprints below the net reservation fee", () => {
    const unsigned = { ...contract, status: "submitted" as const, requiredInitialCentavos: 10_500_000 };
    const reservation = { status: "verified", amountCentavos: 1_000_000, adjustments: [] } as unknown as Payment;
    expect(canPrintGrant(unsigned, [reservation])).toBe(true);
    const reversed = [{ ...reservation, adjustments: [{ amountCentavos: 100 }] } as Payment];
    expect(canPrintGrant(unsigned, reversed)).toBe(false);
    expect(canPrintGrant(unsigned, [{ ...reservation, status: "submitted" }])).toBe(false);
  });

  it("allows Spot Cash at the verified reservation fee and retains plan safeguards", () => {
    const spot = { ...contract, schemeId: "scheme-spot-cash", schemeStatus: "configured" as const,
      priceCentavos: 31_200_000, requiredInitialCentavos: 31_200_000, signedAgreementRecordedDate: "2026-11-23",
      schedule: [contract.schedule[0], { seq: 2, label: "Balance", purpose: "full" as const, amountCentavos: 30_200_000, dueDate: "2026-11-30" }] };
    const receipt = { status: "verified", amountCentavos: 31_200_000, adjustments: [] } as unknown as Payment;
    expect(canPrintGrant(spot, [{ ...receipt, amountCentavos: 1_000_000 }])).toBe(true);
    expect(canPrintGrant(spot, [receipt])).toBe(true);
    expect(canPrintGrant({ ...spot, schemeStatus: "pending_owner_decision" }, [receipt])).toBe(false);
    expect(canPrintGrant({ ...spot, schedule: [spot.schedule[0]] }, [receipt])).toBe(false);
    expect(canPrintGrant({ ...spot, replacedByContractId: "replacement" }, [receipt])).toBe(false);
    expect(canPrintGrant({ ...spot, cancellation: { status: "requested" } as Contract["cancellation"] }, [receipt])).toBe(false);
  });

  it("keeps the existing Grant safeguards for every plan", () => {
    const signed = { ...contract, signedAgreementRecordedDate: "2026-11-23", requiredInitialCentavos: 10_500_000, schemeStatus: "configured" as const };
    const verified = [{ status: "verified", amountCentavos: 10_500_000, adjustments: [] } as unknown as Payment];
    expect(canPrintGrant(signed, verified)).toBe(true);
    expect(canPrintGrant({ ...signed, status: "cancelled" }, verified)).toBe(false);
    expect(canPrintGrant({ ...signed, vipNumber: undefined }, verified)).toBe(false);
    expect(canPrintGrant({ ...signed, replacedByContractId: "replacement" }, verified)).toBe(false);
    expect(canPrintGrant({ ...signed, cancellation: { status: "requested" } as Contract["cancellation"] }, verified)).toBe(false);
    const withoutReservation = { ...signed, schedule: [{ ...signed.schedule[1], purpose: "full" as const, amountCentavos: signed.priceCentavos }], requiredInitialCentavos: signed.priceCentavos };
    expect(canPrintGrant(withoutReservation, verified)).toBe(false);
    expect(canPrintGrant(withoutReservation, [{ ...verified[0], amountCentavos: signed.priceCentavos }])).toBe(true);
    expect(canPrintGrant({ ...withoutReservation, requiredInitialCentavos: null }, verified)).toBe(false);
    expect(canPrintGrant({ ...signed, schemeStatus: undefined }, verified)).toBe(false);
    expect(canPrintGrant({ ...signed, schedule: [{ ...signed.schedule[0], amountCentavos: -100 }, { ...signed.schedule[1], amountCentavos: signed.priceCentavos + 100 }] }, verified)).toBe(false);
    expect(canPrintGrant(signed, [{ ...verified[0], status: "submitted" } as Payment])).toBe(false);
  });

  it("prints only approved, net receipts and keeps the remaining schedule separate", () => {
    const payments = [
      { contractId: "ctr-1", status: "verified", amountCentavos: 1_000_000, purpose: "reservation", adjustments: [{ amountCentavos: 100_000 }] },
      { contractId: "ctr-1", status: "submitted", amountCentavos: 9_500_000, purpose: "installment", adjustments: [] },
    ] as Payment[];
    expect(firstPaymentSummary(contract, payments, "2026-11-23")).toMatchObject({
      received: 900_000, reservationReceived: 900_000, downPaymentReceived: 0, balance: 38_100_000,
    });
  });
  it("names the person who verified the Reservation Fee, and nobody when it is not verified", () => {
    const reservation = { contractId: "ctr-1", status: "verified", amountCentavos: 1_000_000, purpose: "reservation", adjustments: [], verifiedAt: "2026-11-02T01:00:00Z", verifierName: "Fina Finance" };
    const later = { ...reservation, verifiedAt: "2026-11-05T01:00:00Z", verifierName: "Later Verifier" };
    const installment = { ...reservation, purpose: "installment", verifierName: "Not The Reservation" };
    expect(reservationVerifierName([later, installment, reservation] as never)).toBe("Fina Finance");
    expect(reservationVerifierName([{ ...reservation, status: "submitted" }] as never)).toBe("");
    expect(reservationVerifierName([{ ...reservation, adjustments: [{ amountCentavos: 1_000_000 }] }] as never)).toBe("");
    expect(reservationVerifierName([{ ...reservation, verifierName: null }] as never)).toBe("");
  });
});

describe("RA No. on the reservation", () => {
  it("prints the NNNN part of the customer ID (YYYY-NNNN)", () => {
    expect(raNumberOf("2026-0001")).toBe("RA No. 0001");
    expect(raNumberOf(" 2026-0042 ")).toBe("RA No. 0042");
  });
  it("prints nothing when the customer ID is missing or malformed", () => {
    expect(raNumberOf(null)).toBeNull();
    expect(raNumberOf("0001")).toBeNull();
  });
  it("keeps the customer ID in the print snapshot, so the RA No. reaches the PDF", () => {
    const snapshot = printCustomerData({ displayName: "Sample", firstName: "Sample", lastName: "Customer", customerNumber: "2026-0002" } as never);
    expect(raNumberOf(snapshot.customerNumber)).toBe("RA No. 0002");
  });
});
