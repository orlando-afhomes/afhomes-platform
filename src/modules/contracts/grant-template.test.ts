import { describe, expect, it } from "vitest";
import { buildGrantTemplate, grantNumberWords, grantPesoFigure } from "./grant-template";
import type { PrintContract, PrintCustomer } from "./print-data";

const date = "2026-12-01";
const baseCustomer: PrintCustomer = {
  displayName: "Ana Santos", firstName: "Ana", lastName: "Santos", email: "ana@example.test", mobileNumber: "09170000000",
  address: { street: "10 Sample Street", barangay: "Perez", city: "Calauan", province: "Laguna", postalCode: "4012" },
};
const schedule = (count: number, each: number, reservation = 1_000_000) => [
  { seq: 1, label: "Reservation fee", purpose: "reservation" as const, amountCentavos: reservation, dueDate: date },
  ...Array.from({ length: count }, (_, index) => ({ seq: index + 2, label: `MA${index + 1}`, purpose: "installment" as const, amountCentavos: each, dueDate: "2026-12-23" })),
];
const contract = (overrides: Partial<PrintContract> = {}): PrintContract => ({
  productCode: "B1", schemeId: "scheme-installment-4m", schemeLabel: "4-Month Installment", classification: "S", status: "finalized",
  priceCentavos: 7_200_000, vipNumber: "26112300001B1T04S", customerAccepted: true, createdAt: date, signedAgreementRecordedDate: date,
  requiredInitialCentavos: 2_550_000, validityYears: 7, benefits: { vipDiscountPercent: 15, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: 0 },
  schedule: schedule(4, 1_550_000), ...overrides,
});

describe("dynamic Grant template builder", () => {
  it("formats whole-number words and exact peso figures", () => {
    expect(grantNumberWords(0)).toBe("ZERO");
    expect(grantNumberWords(15)).toBe("FIFTEEN");
    expect(grantNumberWords(21)).toBe("TWENTY-ONE");
    expect(grantNumberWords(72_000)).toBe("SEVENTY-TWO THOUSAND");
    expect(grantNumberWords(390_000)).toBe("THREE HUNDRED NINETY THOUSAND");
    expect(grantNumberWords(500_000)).toBe("FIVE HUNDRED THOUSAND");
    expect(grantPesoFigure(39_000_000)).toBe("390,000.00");
    expect(grantPesoFigure(15_500)).toBe("155.00");
  });

  it("builds every approved tier from the contract snapshot without leaving tokens", () => {
    const bronze = buildGrantTemplate(contract(), baseCustomer);
    const bronzeText = bronze.paragraphs.map((block) => block.text).join(" ");
    expect(bronzeText).not.toContain("{{");
    expect(bronzeText).toContain("FIFTEEN PERCENT (15%) DISCOUNT");
    expect(bronzeText).toContain("The total purchase price is SEVENTY-TWO THOUSAND PESOS (Php 72,000.00). The Primary Cardholder shall pay this amount in accordance with Annex A — Schedule of Payments, which forms part of this Agreement. No interest shall be charged.");
    expect(bronzeText).toContain("The non-refundable reservation fee of TEN THOUSAND PESOS (Php 10,000.00) forms part of the total purchase price.");
    expect(bronzeText).not.toContain("four (4) monthly installments");
    expect(bronzeText).not.toContain("receipt of which is acknowledged herein");
    expect(bronzeText).toContain("installment payments with due dates under Annex A");
    expect(bronzeText).toContain("A down payment without a stated due date, and a full payment under a Spot Cash plan, are excluded");
    expect(bronzeText).not.toContain("regardless of whether any Stay Points have been redeemed");
    expect(bronze.signature.supplementaryEnabled).toBe(false);

    const gold = buildGrantTemplate(contract({
      productCode: "G1", priceCentavos: 39_000_000, vipNumber: "26112300001G1T04S", validityYears: 22,
      benefits: { vipDiscountPercent: 25, earningCycles: 20, lifetimePoints: 500_000, pointsPerCycle: 25_000, weekdayPointsPerCycle: 17_500, weekendPointsPerCycle: 7_500, minSpendPerCycleCentavos: 300_000, supplementaryHolders: 1 },
      schedule: schedule(4, 9_500_000),
    }), { ...baseCustomer, supplementaryHolder: { firstName: "Mario", middleName: null, lastName: "Peña", suffix: null, gender: "Male", dateOfBirth: "1995-12-05" } });
    const goldText = gold.paragraphs.map((block) => block.text).join(" ");
    expect(goldText).toContain("TWENTY-FIVE PERCENT (25%) DISCOUNT");
    expect(goldText).toContain("TWENTY-TWO (22) YEARS");
    expect(goldText).toContain("THREE HUNDRED NINETY THOUSAND PESOS (Php 390,000.00)");
    expect(gold.signature.supplementaryEnabled).toBe(true);
    expect(gold.signature.supplementaryName).toBe("Mario Peña");
    expect(gold.annex.cardName).toBe("VIP Gold Privilege Card");
  });

  it("uses the finalized contract terms rather than a four-month fixed shape", () => {
    const cash = buildGrantTemplate(contract({
      priceCentavos: 3_120_000, vipNumber: "26112300001B1C01S",
      schedule: [
        { seq: 1, label: "Reservation fee", purpose: "reservation", amountCentavos: 1_000_000, dueDate: date },
        { seq: 2, label: "Balance", purpose: "full", amountCentavos: 2_120_000, dueDate: "2026-12-08" },
      ],
      requiredInitialCentavos: 3_120_000,
    }), baseCustomer);
    const cashText = cash.paragraphs.map((block) => block.text).join(" ");
    expect(cashText).toContain("The total purchase price is THIRTY-ONE THOUSAND TWO HUNDRED PESOS (Php 31,200.00).");
    expect(cashText).toContain("No interest shall be charged.");
    expect(cash.annex.rows.map((row) => row.label)).toEqual(["Reservation Fee", "Balance"]);
    expect(cash.annex.rows[1].dateText).toBe("12/08/2026");

    const moveB = buildGrantTemplate(contract({
      priceCentavos: 39_000_000, vipNumber: "26112300001G1T12S", productCode: "G1", validityYears: 22,
      benefits: { vipDiscountPercent: 25, earningCycles: 20, lifetimePoints: 500_000, pointsPerCycle: 25_000, weekdayPointsPerCycle: 17_500, weekendPointsPerCycle: 7_500, minSpendPerCycleCentavos: 300_000, supplementaryHolders: 1 },
      schedule: [
        { seq: 1, label: "Reservation fee", purpose: "reservation", amountCentavos: 1_000_000, dueDate: date },
        { seq: 2, label: "Down payment", purpose: "down_payment", amountCentavos: 14_600_000, dueDate: null },
        ...Array.from({ length: 12 }, (_, index) => ({ seq: index + 3, label: `MA${index + 1}`, purpose: "installment" as const, amountCentavos: 1_950_000, dueDate: "2026-12-23" })),
      ],
      requiredInitialCentavos: 15_600_000,
    }), baseCustomer);
    const moveBText = moveB.paragraphs.map((block) => block.text).join(" ");
    expect(moveBText).toContain("The total purchase price is THREE HUNDRED NINETY THOUSAND PESOS (Php 390,000.00).");
    expect(moveBText).not.toContain("installments of Php");
    expect(moveB.annex.rows).toHaveLength(14);
    expect(moveB.annex.rows[1]).toMatchObject({ label: "Down Payment", dateText: "" });
  });

  it("accepts a future approved plan without a template change", () => {
    const future = buildGrantTemplate(contract({
      schemeId: "scheme-installment-6m", schemeLabel: "6-Month Installment", vipNumber: "26112300001B1T06S",
      priceCentavos: 7_600_000, schedule: schedule(6, 1_100_000), requiredInitialCentavos: 2_100_000,
    }), baseCustomer);
    const futureText = future.paragraphs.map((block) => block.text).join(" ");
    expect(futureText).toContain("The total purchase price is SEVENTY-SIX THOUSAND PESOS (Php 76,000.00).");
    expect(future.annex.rows).toHaveLength(7);

    const noFee = buildGrantTemplate(contract({
      schedule: [{ ...contract().schedule[0], amountCentavos: 0 }, ...schedule(4, 1_800_000).slice(1)],
    }), baseCustomer);
    expect(noFee.paragraphs.map((block) => block.text).join(" ")).not.toContain("non-refundable reservation fee");
    expect(noFee.annex.reservationFeeCentavos).toBeNull();
  });

  it("rejects inconsistent snapshots and unsupported tiers, and writes centavo amounts", () => {
    expect(() => buildGrantTemplate(contract({ validityYears: 2 }), baseCustomer)).toThrow(/at least three years/);
    expect(() => buildGrantTemplate(contract({ benefits: { ...contract().benefits, lifetimePoints: 49_000 } }), baseCustomer)).toThrow(/annual Welcome Gift tranches/);
    expect(() => buildGrantTemplate(contract({ schedule: schedule(4, 1_550_001) }), baseCustomer)).toThrow(/add up to the contract price/);
    expect(() => buildGrantTemplate(contract({ productCode: "B2" as PrintContract["productCode"] }), baseCustomer)).toThrow(/No Grant wording exists/);
    const centavoLines = schedule(4, 1_550_000).map((line, index, all) => index === all.length - 1 ? { ...line, amountCentavos: line.amountCentavos + 50 } : line);
    const text = buildGrantTemplate(contract({ priceCentavos: 7_200_050, schedule: centavoLines }), baseCustomer).paragraphs.map((block) => block.text).join(" ");
    expect(text).toContain("The total purchase price is SEVENTY-TWO THOUSAND PESOS AND FIFTY CENTAVOS (Php 72,000.50). The Primary Cardholder shall pay this amount in accordance with Annex A — Schedule of Payments, which forms part of this Agreement. No interest shall be charged.");
    expect(text).not.toContain("receipt of which is acknowledged herein");
  });
});
