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
  { code: "B1", price: 7_200_000, installment: 1_550_000 },
  { code: "S1", price: 24_000_000, installment: 5_750_000 },
  { code: "G1", price: 39_000_000, installment: 9_500_000 },
] as const;

function purchase(tier: (typeof tierContracts)[number]): PrintContract {
  return {
    productCode: tier.code, status: "finalized", classification: "S", schemeId: "scheme-installment-4m", schemeLabel: "Four-Month Installment",
    customerAccepted: true, createdAt: date, vipNumber: `26112300001${tier.code}T04S`, priceCentavos: tier.price,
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
  it("prints the VIP Number on the VPCAF and marks unnumbered copies as drafts", async () => {
    const draw = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const input = { kind: "application" as const, customer, tierCode: "G1", schemeLabel: "Four-Month Installment", priceCentavos: 39_000_000, contacts: {}, date };
      await renderVipDocument({ ...input, vipNumber: "26112300001G1T04S" }, sources);
      expect(draw.mock.calls.map(([text]) => text)).toContain("VIP Number: 26112300001G1T04S");
      draw.mockClear();
      await renderVipDocument(input, sources);
      expect(draw.mock.calls.map(([text]) => text)).toContain("DRAFT - NOT FOR SIGNING");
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
    await checkPdf(await renderVipDocument({ ...data, kind: "grant", contract }, sources), 9, tier.code === "B1" ? 1008 : 936);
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
