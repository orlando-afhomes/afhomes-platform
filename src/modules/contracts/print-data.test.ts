import { describe, expect, it } from "vitest";
import { canPrintGrant, firstPaymentSummary, printCustomerData, raNumberOf, reservationVerifierName, supportedPrintTier, templateKeyFor } from "./print-data";
import { createSeedStore } from "@/data/seed/store";
import { displayPriceFor } from "@/modules/vip/pricing";
import type { Contract } from "./types";
import type { Payment } from "@/modules/finance/types";

const contract = {
  productCode: "G1",
  schemeId: "scheme-installment-4m",
  status: "finalized",
  classification: "S",
  vipNumber: "26112300001G1T04S",
  priceCentavos: 39_000_000,
  schedule: [
    { seq: 1, label: "Reservation fee", amountCentavos: 1_000_000, purpose: "reservation", dueDate: "2026-11-23" },
    ...Array.from({ length: 4 }, (_, i) => ({ seq: i + 2, label: `MA${i + 1}`, amountCentavos: 9_500_000, purpose: "installment" as const, dueDate: "2026-12-23" })),
  ],
} as Contract;

describe("printable VIP documents", () => {
  it("selects the tier agreement and requires a finalized, numbered Grant", () => {
    expect(templateKeyFor("reservation", contract)).toBe("reservation-gold");
    expect(templateKeyFor("grant", contract)).toBe("grant-gold");
    expect(canPrintGrant({ ...contract, vipNumber: undefined }, [])).toBe(false);
    expect(canPrintGrant({ ...contract, status: "submitted" }, [])).toBe(false);
  });

  it("withholds the Grant until signing and net verification of reservation plus installment one", () => {
    const signed = { ...contract, signedAgreementRecordedDate: "2026-11-23", requiredInitialCentavos: 10_500_000 };
    const reservation = { status: "verified", amountCentavos: 1_000_000, adjustments: [] } as unknown as Payment;
    const installment = { ...reservation, amountCentavos: 9_500_000 };
    expect(canPrintGrant(signed, [reservation])).toBe(false);
    expect(canPrintGrant(contract, [reservation, installment])).toBe(false);
    expect(canPrintGrant(signed, [reservation, { ...installment, status: "submitted" }])).toBe(false);
    expect(canPrintGrant(signed, [reservation, installment])).toBe(true);
    expect(canPrintGrant(signed, [reservation, { ...installment, adjustments: [{ amountCentavos: 100 }] } as Payment])).toBe(false);
  });

  it("withholds fixed-price Grants when their schedule does not match the source", () => {
    expect(templateKeyFor("grant", { ...contract, schemeId: "scheme-move-b" })).toBeNull();
    expect(templateKeyFor("grant", { ...contract, classification: "N" })).toBeNull();
    expect(templateKeyFor("grant", { ...contract, priceCentavos: 78_000_000 })).toBeNull();
  });

  it("keeps the Grant template prices equal to the configured four-month prices", () => {
    const store = createSeedStore();
    const scheme = store.paymentSchemes.find((item) => item.id === "scheme-installment-4m")!;
    for (const code of ["B1", "S1", "G1"]) {
      const product = store.products.find((item) => item.code === code)!;
      expect(displayPriceFor(product, scheme)).toBe(supportedPrintTier(code)!.grantPrice);
    }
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
