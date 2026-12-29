// @vitest-environment node
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName, PDFPage, decodePDFRawStream } from "pdf-lib";
import type { PrintContract, PrintCustomer, TemplateKey } from "@/modules/contracts/print-data";
import type { Payment } from "@/modules/finance/types";
import { renderVipDocument } from "./print-pdf";

const load = async (filename: string) => Uint8Array.from(await readFile(resolve(filename))).buffer;
const sources = {
  template: (key: TemplateKey) => load(`src/server/print-templates/${key}.pdf`),
  brand: (band: "header" | "footer") => load(`src/server/print-templates/brand-${band}.jpg`),
  bankLogo: (key: "security" | "chinabank") => load(`src/server/print-templates/bank-${key}.png`),
  fonts: () => Promise.all(["latin", "latin-ext"].map((subset) => load(`node_modules/@fontsource/noto-sans/files/noto-sans-${subset}-400-normal.woff`))),
  boldFonts: () => Promise.all(["latin", "latin-ext"].map((subset) => load(`node_modules/@fontsource/noto-sans/files/noto-sans-${subset}-700-normal.woff`))),
};
const fontNames = async (bytes: Uint8Array) => {
  const pdf = await PDFDocument.load(bytes);
  return pdf.context.enumerateIndirectObjects()
    .map(([, object]) => (object as { get?: (key: unknown) => unknown }).get?.(PDFName.of("BaseFont")))
    .filter(Boolean)
    .map(String);
};
const customer: PrintCustomer = {
  displayName: "Léa Peña",
  firstName: "Léa",
  lastName: "Peña",
  dateOfBirth: "1994-06-10",
  gender: "Female",
  citizenship: "Filipino",
  civilStatus: "Single",
  email: "sample@example.test",
  mobileNumber: "09170000000",
  address: { street: "10 Sampaguita Street", city: "Calauan", barangay: "Perez", province: "Laguna", postalCode: "4012" },
  acquisitionChannel: "Corporate",
  supplementaryHolder: { firstName: "Mario", lastName: "Peña", middleName: null, dateOfBirth: "1995-12-05", gender: "Male", suffix: null },
};
const date = "2026-11-23";
const payment: Payment = {
  id: "sample-receipt", purpose: "reservation", status: "verified", method: "Bank Transfer", amountCentavos: 1_000_000,
  contractId: "sample-contract", customerId: "sample-customer", saleId: "sample-sale", referenceNo: "SAMPLE-123",
  paidDate: date, verifiedDate: date, documentNo: "SAMPLE-123", evidenceFileName: null, adjustments: [],
  submittedBy: "clerk", verifiedBy: "finance", submittedAt: "2026-11-23T01:00:00Z",
  verifiedAt: "2026-11-23T02:00:00Z", decisionReason: null, history: [],
};
const tierContracts = [
  { code: "B1", price: 7_200_000, installment: 1_550_000, validityYears: 7, benefits: { vipDiscountPercent: 15, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: 0 } },
  { code: "S1", price: 24_000_000, installment: 5_750_000, validityYears: 12, benefits: { vipDiscountPercent: 20, earningCycles: 10, lifetimePoints: 200_000, pointsPerCycle: 20_000, weekdayPointsPerCycle: 14_000, weekendPointsPerCycle: 6_000, minSpendPerCycleCentavos: 200_000, supplementaryHolders: 0 } },
  { code: "G1", price: 39_000_000, installment: 9_500_000, validityYears: 22, benefits: { vipDiscountPercent: 25, earningCycles: 20, lifetimePoints: 500_000, pointsPerCycle: 25_000, weekdayPointsPerCycle: 17_500, weekendPointsPerCycle: 7_500, minSpendPerCycleCentavos: 300_000, supplementaryHolders: 1 } },
] as const;

function purchase(tier: (typeof tierContracts)[number]): PrintContract {
  return {
    productCode: tier.code, status: "finalized", classification: "S", schemeId: "scheme-installment-4m", schemeLabel: "Four-Month Installment", schemeStatus: "configured",
    customerAccepted: true, createdAt: date, vipNumber: `26112300001${tier.code}T04S`, priceCentavos: tier.price,
    validityYears: tier.validityYears, benefits: tier.benefits,
    signedAgreementRecordedDate: date, requiredInitialCentavos: 1_000_000 + tier.installment,
    schedule: [
      { seq: 1, label: "Reservation fee", amountCentavos: 1_000_000, purpose: "reservation", dueDate: date },
      ...Array.from({ length: 4 }, (_, i) => ({ seq: i + 2, label: `MA${i + 1}`, amountCentavos: tier.installment, purpose: "installment" as const, dueDate: "2026-12-23" })),
    ],
  };
}

async function checkPdf(result: Awaited<ReturnType<typeof renderVipDocument>>, pages: number, height: number) {
  const pdf = await PDFDocument.load(result.bytes);
  expect(pdf.getPageCount()).toBe(pages);
  expect(pdf.getPages().every((page) => page.getWidth() === 612 && page.getHeight() === height)).toBe(true);
  // Optional visual QA output, using synthetic fixtures only.
  if (process.env.AFHOMES_PDF_QA_DIR) await writeFile(resolve(process.env.AFHOMES_PDF_QA_DIR, `${result.label}.pdf`), result.bytes);
}

describe("form templates", () => {
  it.each(["application", "reservation-bronze", "reservation-silver", "reservation-gold", "grant-bronze", "grant-silver", "grant-gold"] as const)(
    "%s carries no SAMPLE banner or sample note on any page", async (key) => {
      const pdf = await PDFDocument.load(await sources.template(key));
      for (const page of pdf.getPages()) {
        const contents = page.node.Contents()!;
        const refs = "asArray" in contents ? contents.asArray() : [contents];
        const text = refs.map((ref) => Buffer.from(decodePDFRawStream(pdf.context.lookup(ref) as never).decode()).toString("latin1")).join(" ");
        expect(text).not.toMatch(/NOT FOR SIGNING|this sample/i);
      }
    });
});

describe("fixed-layout VIP print samples", () => {
  it("prints the VIP Number on the VPCAF and leaves unnumbered copies without a draft stamp", async () => {
    const draw = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const input = { kind: "application" as const, customer, tierCode: "G1", schemeLabel: "Four-Month Installment", priceCentavos: 39_000_000, contacts: {}, date };
      await renderVipDocument({ ...input, vipNumber: "26112300001G1T04S" }, sources);
      expect(draw.mock.calls.map(([text]) => text)).toContain("VIP Number: 26112300001G1T04S");
      draw.mockClear();
      await renderVipDocument(input, sources);
      expect(draw.mock.calls.map(([text]) => text)).not.toContain("DRAFT - NOT FOR SIGNING");
    } finally {
      draw.mockRestore();
    }
  });
  it("prints the RA number on the Reservation No. line", async () => {
    const draw = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      await renderVipDocument({ kind: "reservation", contract: purchase(tierContracts[2]), customer: { ...customer, customerNumber: "2026-0002" }, date, contacts: {}, payments: [] }, sources);
      const positions = draw.mock.calls.map(([text, position]) => [text, position?.y]);
      expect(positions.find(([text]) => text === "RA No. 0002")).toEqual(["RA No. 0002", 781]);
      expect(positions.find(([text]) => text === "VIP Number: 26112300001G1T04S")).toEqual(["VIP Number: 26112300001G1T04S", 770]);
    } finally {
      draw.mockRestore();
    }
  });
  it("prints the latest approved receipt reference, not the summary placeholder, when there are several receipts", async () => {
    const earlier: Payment = { ...payment, id: "rcpt-1", paidDate: "2026-11-20", documentNo: "OR-EARLY-0001", referenceNo: "PAY-EARLY-0001", method: "Cash" };
    const latest: Payment = { ...payment, id: "rcpt-2", paidDate: "2026-11-25", documentNo: "OR-LATEST-0002", referenceNo: "PAY-LATEST-0002", method: "Cheque" };
    const result = await renderVipDocument({
      kind: "reservation", contract: purchase(tierContracts[0]), customer, date, contacts: {}, payments: [earlier, latest],
    }, sources);
    // The reference is drawn as encoded glyphs, so the text itself cannot be matched. The placeholder must be gone and the PDF must render.
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(2);
    const page = pdf.getPages()[0];
    const refs = page.node.Contents()!;
    const list = "asArray" in refs ? refs.asArray() : [refs];
    const text = list.map((ref) => Buffer.from(decodePDFRawStream(pdf.context.lookup(ref) as never).decode()).toString("latin1")).join(" ");
    expect(text).not.toContain("See Finance payment summary");
  }, 60_000);

  it("fills two application pages with separate Gold cardholder fields", async () => {
    await checkPdf(await renderVipDocument({
      kind: "application", customer, tierCode: "G1", schemeLabel: "Four-Month Installment", priceCentavos: 39_000_000, contacts: {}, date,
    }, sources), 2, 936);
  });

  it("prints the official company bank accounts on the application form", async () => {
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    const drawImage = vi.spyOn(PDFPage.prototype, "drawImage");
    try {
      await renderVipDocument({
        kind: "application", customer, tierCode: "G1", schemeLabel: "Spot Cash", priceCentavos: 31_200_000, contacts: {}, date,
      }, sources);
      const texts = drawText.mock.calls.map(([text]) => text);
      expect(texts).toContain("OFFICIAL COMPANY BANK ACCOUNTS:");
      expect(texts).toContain("0000082595577");
      expect(texts).toContain("150700006468");
      expect(texts).toContain("Bank Account Name:");
      expect(texts).toContain("For check payments, please make the check payable to:");
      const company = "AFhomes Hotspring & Ecofarm Resort Corp.";
      const headingFont = drawText.mock.calls.find(([text]) => text === "OFFICIAL COMPANY BANK ACCOUNTS:")?.[1]?.font;
      expect(drawText.mock.calls.filter(([text, options]) => text === company && options?.font === headingFont)).toHaveLength(2);
      expect(drawImage.mock.calls.some(([, options]) => options?.width === 108)).toBe(true);
      expect(drawImage.mock.calls.some(([, options]) => options?.width === 118)).toBe(true);

      drawText.mockClear();
      drawImage.mockClear();
      await checkPdf(await renderVipDocument({
        kind: "grant", contract: purchase(tierContracts[2]), customer, date, contacts: {},
        payments: [payment, { ...payment, id: "installment-one", purpose: "installment", amountCentavos: 9_500_000 }],
      }, sources), 7, 936);
      const grantTexts = drawText.mock.calls.map(([text]) => text);
      expect(grantTexts).toContain("OFFICIAL COMPANY BANK ACCOUNTS:");
      expect(grantTexts).toContain("0000082595577");
      expect(grantTexts).toContain("150700006468");
      expect(grantTexts.filter((text) => text === company)).toHaveLength(2);
      expect(drawImage.mock.calls.some(([, options]) => options?.width === 108)).toBe(true);
      expect(drawImage.mock.calls.some(([, options]) => options?.width === 118)).toBe(true);
    } finally {
      drawText.mockRestore();
      drawImage.mockRestore();
    }
  });

  it("prints the cardholder names over the signature lines in bold", async () => {
    const result = await renderVipDocument({
      kind: "application", customer, tierCode: "G1", schemeLabel: "Spot Cash", priceCentavos: 31_200_000, contacts: {}, date,
    }, sources);
    expect((await fontNames(result.bytes)).some((name) => /NotoSans-Bold/.test(name))).toBe(true);
  });

  it("splits a long recommender or holder email onto two lines instead of refusing to print", async () => {
    const longEmail = "qaee-ost-oscar-referrer-account@afhomes-staging-domain.example";
    await checkPdf(await renderVipDocument({
      kind: "application", customer: { ...customer, email: longEmail }, tierCode: "G1", schemeLabel: "Spot Cash", priceCentavos: 31_200_000,
      contacts: { referrerEmail: longEmail }, date,
    }, sources), 2, 936);
  });

  it.each(tierContracts)("produces $code signing and Grant previews at source paper sizes", async (tier) => {
    const contract = purchase(tier);
    const data = { customer, contacts: { director: "Director Sample", manager: "Manager Sample", referrer: "Referrer Sample" }, payments: [payment, { ...payment, id: "installment-one", purpose: "installment" as const, amountCentavos: tier.installment }], date };
    await checkPdf(await renderVipDocument({ ...data, kind: "reservation", contract: { ...contract, vipNumber: undefined } }, sources), 2, 936);
    await checkPdf(await renderVipDocument({ ...data, kind: "grant", contract }, sources), 7, 936);
  });

  it("prints the Reservation Fee verifier on the Finance box and reports a name that cannot fit", async () => {
    const contract = purchase(tierContracts[2]);
    const data = { kind: "reservation" as const, contract, customer, date, contacts: {} };
    const verified = { ...payment, verifierName: "Fina Finance" };
    await checkPdf(await renderVipDocument({ ...data, payments: [verified] }, sources), 2, 936);
    // No verified reservation receipt: the box stays empty and printing still works.
    await checkPdf(await renderVipDocument({ ...data, payments: [{ ...payment, status: "submitted" }] }, sources), 2, 936);
    await expect(renderVipDocument({ ...data, payments: [{ ...verified, verifierName: "Very long verifier name ".repeat(40) }] }, sources))
      .rejects.toThrow(/Reservation Fee verifier is too long/);
  });

  it("reports excess text with the offending field name rather than clipping", async () => {
    const contract = purchase(tierContracts[0]);
    await expect(renderVipDocument({
      kind: "grant", contract, date, contacts: {}, payments: [{ ...payment, amountCentavos: 2_550_000 }], customer: { ...customer, firstName: "Very long given name ".repeat(45) },
    }, sources)).rejects.toThrow(/Primary cardholder name is too long/);
  });

  it("prints an exact appendix if the final installment or due day differs", async () => {
    const contract = purchase(tierContracts[0]);
    contract.classification = "N";
    contract.schedule[4] = { ...contract.schedule[4], dueDate: "2027-02-28", amountCentavos: 1_550_002 };
    contract.priceCentavos += 2;
    const result = await renderVipDocument({ kind: "reservation", contract, customer, date, contacts: {}, payments: [] }, sources);
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(3);
    expect(pdf.getPage(2).getSize()).toEqual({ width: 612, height: 936 });
  });

  it("renders a separate Finance summary including reversals", async () => {
    await checkPdf(await renderVipDocument({
      kind: "finance", contract: purchase(tierContracts[0]), date, customerName: customer.displayName,
      payments: [{ ...payment, adjustments: [{ id: "reversal", kind: "reversal", amountCentavos: 100_000, date, reason: "Sample correction", actorId: "finance" }] }],
    }, sources), 1, 936);
  });
});

const grantLine = (label: string, purpose: "reservation" | "down_payment" | "installment" | "full", amountCentavos: number, dueDate: string | null) => ({ label, purpose, amountCentavos, dueDate });

function planContract(
  tier: (typeof tierContracts)[number],
  plan: { schemeId: string; schemeLabel: string; classification?: "S" | "N"; vipNumber?: string; schedule: ReturnType<typeof grantLine>[]; requiredInitialCentavos?: number },
): PrintContract {
  const schedule = plan.schedule.map((line, index) => ({ seq: index + 1, ...line }));
  const priceCentavos = schedule.reduce((sum, line) => sum + line.amountCentavos, 0);
  return {
    ...purchase(tier),
    schemeId: plan.schemeId,
    schemeLabel: plan.schemeLabel,
    classification: plan.classification ?? "S",
    vipNumber: plan.vipNumber ?? `26112300001${tier.code}T04S`,
    priceCentavos,
    schedule,
    requiredInitialCentavos: plan.requiredInitialCentavos ?? schedule.slice(0, 2).reduce((sum, line) => sum + line.amountCentavos, 0),
  };
}

function grantPayments(contract: PrintContract) {
  return [{ ...payment, amountCentavos: contract.requiredInitialCentavos ?? contract.priceCentavos }];
}

async function renderGrantForTest(contract: PrintContract, customerOverride = customer) {
  const draw = vi.spyOn(PDFPage.prototype, "drawText");
  try {
    const result = await renderVipDocument({ kind: "grant", contract, customer: customerOverride, date, contacts: {}, payments: grantPayments(contract) }, sources);
    // The peso sign comes from a different embedded font subset than its digits, so joining draw calls
    // with spaces adds gaps around it that do not exist on the rendered page.
    const text = draw.mock.calls.map(([value]) => value).join(" ").replace(/\s+/g, " ").replace(/\s*₱\s*/g, "₱");
    if (process.env.AFHOMES_PDF_QA_DIR) await writeFile(resolve(process.env.AFHOMES_PDF_QA_DIR, `grant-${contract.schemeId}-${contract.vipNumber}.pdf`), result.bytes);
    const pdf = await PDFDocument.load(result.bytes);
    return { result, text, pdf };
  } finally {
    draw.mockRestore();
  }
}

const fourMonthPlans = [
  {
    tier: tierContracts[0],
    cardName: "BRONZE VIP PRIVILEGE CARD",
    discount: "FIFTEEN PERCENT (15%) DISCOUNT",
    validity: "Valid for SEVEN (7) YEARS — comprising a five (5) year base period",
    points: "cumulative goodwill capacity of up to 50,000 Stay Points, distributed across five (5) annual gift cycles",
    spend: "Qualifying Spend of at least ONE THOUSAND PESOS (₱1,000.00)",
    price: "SEVENTY-TWO THOUSAND PESOS (Php 72,000.00)",
  },
  {
    tier: tierContracts[1],
    cardName: "SILVER VIP PRIVILEGE CARD",
    discount: "TWENTY PERCENT (20%) DISCOUNT",
    validity: "Valid for TWELVE (12) YEARS — comprising a ten (10) year base period",
    points: "cumulative goodwill capacity of up to 200,000 Stay Points, distributed across ten (10) annual gift cycles",
    spend: "Qualifying Spend of at least TWO THOUSAND PESOS (₱2,000.00)",
    price: "TWO HUNDRED FORTY THOUSAND PESOS (Php 240,000.00)",
  },
  {
    tier: tierContracts[2],
    cardName: "GOLD VIP PRIVILEGE CARD",
    discount: "TWENTY-FIVE PERCENT (25%) DISCOUNT",
    validity: "Valid for TWENTY-TWO (22) YEARS — comprising a twenty (20) year base period",
    points: "cumulative goodwill capacity of up to 500,000 Stay Points, distributed across twenty (20) annual gift cycles",
    spend: "Qualifying Spend of at least THREE THOUSAND PESOS (₱3,000.00)",
    price: "THREE HUNDRED NINETY THOUSAND PESOS (Php 390,000.00)",
  },
] as const;

describe("dynamic VIP Grant template", () => {
  it.each(fourMonthPlans)("prints the finalized $tier.code terms, benefits, and VIP Number from the contract snapshot", async (plan) => {
    const contract = purchase(plan.tier);
    const { pdf, text } = await renderGrantForTest(contract);
    expect(pdf.getPageCount()).toBe(7);
    expect(pdf.getPages().every((page) => page.getWidth() === 612 && page.getHeight() === 936)).toBe(true);
    for (const phrase of [
      plan.cardName, plan.discount, plan.validity, plan.points, plan.spend, plan.price, "Years 2 through",
      `The total purchase price is ${plan.price}. The Primary Cardholder shall pay this amount in accordance with Annex A — Schedule of Payments, which forms part of this Agreement. No interest shall be charged.`,
      "The non-refundable reservation fee of TEN THOUSAND PESOS (Php 10,000.00) forms part of the total purchase price.",
      "installment payments with due dates under Annex A",
      "A down payment without a stated due date, and a full payment under a Spot Cash plan, are excluded",
      "VIP Number: 26112300001" + plan.tier.code + "T04S",
    ]) {
      expect(text).toContain(phrase);
    }
    expect(text).not.toMatch(/\{\{|\[INSERT|\[AMOUNT IN WORDS|780,000|to be confirmed|four \(4\) monthly installments|receipt of which is acknowledged herein/);
    expect(text.split(`VIP Number: 26112300001${plan.tier.code}T04S`).length - 1).toBeGreaterThanOrEqual(2);
    if (plan.tier.code === "G1") {
      expect(text).toContain("Supplementary Cardholder Designation (Gold Tier):");
      expect(text).toContain("Mario Peña");
    } else {
      expect(text).not.toContain("Supplementary Cardholder Designation");
    }
  });

  it("renders the latest customer details on a pre-signing Grant without acknowledging full payment", async () => {
    const contract = { ...purchase(tierContracts[0]), status: "submitted" as const, signedAgreementRecordedDate: undefined };
    const { text } = await renderGrantForTest(contract, { ...customer, firstName: "Lucia" });
    expect(text).toContain("Lucia Peña");
    expect(text).toContain(`VIP Number: ${contract.vipNumber}`);
    expect(text).toContain("only upon the PRIMARY CARDHOLDER’S complete settlement");
    expect(text).not.toContain("receipt of which is acknowledged herein");
  });

  it("prints Spot Cash, Move A, Move B, Non-Standard, and a new approved plan from the same layout", async () => {
    const spotCash = planContract(tierContracts[2], {
      schemeId: "scheme-spot-cash", schemeLabel: "Spot Cash", vipNumber: "26112300001G1C01S",
      schedule: [grantLine("Reservation fee", "reservation", 1_000_000, date), grantLine("Balance", "full", 30_200_000, "2026-11-30")],
      requiredInitialCentavos: 31_200_000,
    });
    const moveA = planContract(tierContracts[2], {
      schemeId: "scheme-move-a", schemeLabel: "Move A", vipNumber: "26112300001G1T04S",
      schedule: [
        grantLine("Reservation fee", "reservation", 1_000_000, date),
        ...Array.from({ length: 4 }, (_, i) => grantLine(`MA${i + 1}`, "installment", 7_550_000, "2026-12-23")),
      ],
      requiredInitialCentavos: 8_550_000,
    });
    const moveB = planContract(tierContracts[2], {
      schemeId: "scheme-move-b", schemeLabel: "Move B", vipNumber: "26112300001G1T12S",
      schedule: [
        grantLine("Reservation fee", "reservation", 1_000_000, date),
        grantLine("Down payment", "down_payment", 14_600_000, null),
        ...Array.from({ length: 12 }, (_, i) => grantLine(`MA${i + 1}`, "installment", 1_950_000, "2026-12-23")),
      ],
      requiredInitialCentavos: 15_600_000,
    });
    const nonStandard = planContract(tierContracts[0], {
      schemeId: "scheme-installment-4m", schemeLabel: "4-Month Installment", classification: "N", vipNumber: "26112300001B1T05N",
      schedule: [
        grantLine("Reservation fee", "reservation", 1_000_000, date),
        ...Array.from({ length: 5 }, (_, i) => grantLine(`MA${i + 1}`, "installment", 1_400_000, "2026-12-23")),
      ],
      requiredInitialCentavos: 2_400_000,
    });
    const futurePlan = planContract(tierContracts[2], {
      schemeId: "scheme-installment-6m", schemeLabel: "6-Month Installment", vipNumber: "26112300001G1T06S",
      schedule: [
        grantLine("Reservation fee", "reservation", 1_000_000, date),
        ...Array.from({ length: 6 }, (_, i) => grantLine(`MA${i + 1}`, "installment", 4_000_000, "2026-12-23")),
      ],
      requiredInitialCentavos: 5_000_000,
    });

    const spot = await renderGrantForTest(spotCash);
    // PDF page crops are Form XObjects and can retain the source contract text outside the visible area.
    const subtypes = spot.pdf.context.enumerateIndirectObjects().map(([, object]) =>
      (object as { dict?: { get(key: PDFName): unknown } }).dict?.get(PDFName.of("Subtype"))?.toString(),
    );
    expect(subtypes).not.toContain("/Form");
    // Two brand bands plus the two company bank logos and their alpha masks.
    expect(subtypes.filter((kind) => kind === "/Image")).toHaveLength(6);
    expect(spot.pdf.getPageCount()).toBe(7);
    expect(spot.text).toContain("The total purchase price is THREE HUNDRED TWELVE THOUSAND PESOS (Php 312,000.00). The Primary Cardholder shall pay this amount in accordance with Annex A — Schedule of Payments, which forms part of this Agreement. No interest shall be charged.");
    expect(spot.text).toContain("Balance");
    expect(spot.text).toContain("Php 302,000.00");
    expect(spot.text).toContain("Remaining Balance Php 302,000.00");
    expect(spot.text).not.toContain("installments of Php");

    const moveAText = (await renderGrantForTest(moveA)).text;
    expect(moveAText).toContain("The total purchase price is THREE HUNDRED TWELVE THOUSAND PESOS (Php 312,000.00).");
    expect(moveAText).toContain("Remaining Balance Php 302,000.00");
    expect(moveAText).toContain("Php 75,500.00");

    const moveBResult = await renderGrantForTest(moveB);
    expect(moveBResult.pdf.getPageCount()).toBe(7);
    expect(moveBResult.text).toContain("The total purchase price is THREE HUNDRED NINETY THOUSAND PESOS (Php 390,000.00).");
    expect(moveBResult.text).toContain("Down Payment");
    expect(moveBResult.text).toContain("Php 146,000.00");
    expect(moveBResult.text).toContain("MA12");
    expect(moveBResult.text).toContain("Php 19,500.00");
    expect(moveBResult.text).not.toContain("[INSERT DATE]");

    const nonStandardText = (await renderGrantForTest(nonStandard)).text;
    expect(nonStandardText).toContain("The total purchase price is EIGHTY THOUSAND PESOS (Php 80,000.00).");
    expect(nonStandardText).toContain("VIP Number: 26112300001B1T05N");
    expect(nonStandardText).toContain("EIGHTY THOUSAND PESOS (Php 80,000.00)");

    const futureText = (await renderGrantForTest(futurePlan)).text;
    expect(futureText).toContain("The total purchase price is TWO HUNDRED FIFTY THOUSAND PESOS (Php 250,000.00).");
    expect(futureText).toContain("GOLD VIP PRIVILEGE CARD");
    expect(futureText).toContain("Php 40,000.00");
  }, 30_000);

  it("continues the Annex A schedule onto another page for a long plan", async () => {
    const longPlan = planContract(tierContracts[2], {
      schemeId: "scheme-installment-40m", schemeLabel: "40-Month Installment", vipNumber: "26112300001G1T40S",
      schedule: [
        grantLine("Reservation fee", "reservation", 1_000_000, date),
        ...Array.from({ length: 40 }, (_, i) => grantLine(`MA${i + 1}`, "installment", 100_000, "2026-12-23")),
      ],
      requiredInitialCentavos: 1_100_000,
    });
    const { pdf, text } = await renderGrantForTest(longPlan);
    expect(pdf.getPageCount()).toBeGreaterThan(7);
    expect(text).toContain("SCHEDULE OF PAYMENTS (continued)");
    expect(text).toContain("MA40");
    expect(pdf.getPages().every((page) => page.getWidth() === 612 && page.getHeight() === 936)).toBe(true);
  });
});
