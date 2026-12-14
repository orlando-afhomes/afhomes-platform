import fontkit from "@pdf-lib/fontkit";
import { LineCapStyle, PDFDocument, rgb, type PDFEmbeddedPage, type PDFFont, type PDFPage } from "pdf-lib";
import { buildCollectionLedger } from "@/modules/finance/rules";
import { firstPaymentSummary, raNumberOf, printHolderName, reservationVerifierName, printHomeAddress, supportedPrintTier, templateKeyFor, canPrintGrant, type PrintCustomer, type PrintDocumentInput, type TemplateKey } from "@/modules/contracts/print-data";
import { TEMPLATE_REVISIONS } from "@/modules/contracts/print-templates";

export { TEMPLATE_REVISIONS };

const ink = rgb(0.08, 0.14, 0.19);
const white = rgb(1, 1, 1);
// Colors taken from the supplied Grant template: its navy headings, dark red accent and light gray table fill.
const navy = rgb(0.122, 0.227, 0.373);
const red = rgb(0.6, 0.106, 0.106);
const green = rgb(0.18, 0.42, 0.23);
const tint = rgb(0.953, 0.957, 0.965);
const muted = rgb(0.36, 0.4, 0.45);
const money = (centavos: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(centavos / 100);
const displayDate = (date: string | null | undefined) => date ? date.replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$2/$3/$1") : "";
const showDate = (date: string | null | undefined) => displayDate(date) || "—";
/** `boldFonts` prints the cardholder names on signature lines; without it those names use the regular font. */
type Sources = { template(key: TemplateKey): Promise<ArrayBuffer>; fonts(): Promise<ArrayBuffer[]>; boldFonts?(): Promise<ArrayBuffer[]> };

async function loadAsset(url: string | URL) {
  // Fetch by address, not a URL object: some browsers hand back altered bytes for a URL object, which breaks the fonts.
  const response = await fetch(typeof url === "string" ? url : url.href);
  if (!response.ok) throw new Error("The print assets are unavailable. Try again.");
  return response.arrayBuffer();
}

const browserSources: Sources = {
  template: (key) => loadAsset(`/print-templates/${key}.pdf`),
  fonts: () => Promise.all([
    loadAsset(new URL("../../../../node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff", import.meta.url)),
    loadAsset(new URL("../../../../node_modules/@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff", import.meta.url)),
  ]),
  boldFonts: () => Promise.all([
    loadAsset(new URL("../../../../node_modules/@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff", import.meta.url)),
    loadAsset(new URL("../../../../node_modules/@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff", import.meta.url)),
  ]),
};

function fontRuns(text: string, fonts: { font: PDFFont; characters: Set<number> }[], label: string) {
  const runs: { font: PDFFont; text: string }[] = [];
  for (const character of text) {
    const font = fonts.find((candidate) => candidate.characters.has(character.codePointAt(0)!))?.font;
    if (!font) throw new Error(`${label} contains a character this template cannot print.`);
    const previous = runs.at(-1);
    if (previous?.font === font) previous.text += character;
    else runs.push({ font, text: character });
  }
  return runs;
}

function pageWriter(fonts: PDFFont[], boldFonts: PDFFont[] = fonts) {
  const toTypefaces = (set: PDFFont[]) => set.map((font) => ({ font, characters: new Set(font.getCharacterSet()) }));
  const regular = toTypefaces(fonts);
  const heavy = boldFonts === fonts ? regular : toTypefaces(boldFonts);
  const widthOf = (text: string, size: number, label: string, bold = false) =>
    fontRuns(text, bold ? heavy : regular, label).reduce((total, run) => total + run.font.widthOfTextAtSize(run.text, size), 0);

  return {
    put(page: PDFPage, x: number, bottom: number, width: number, value: string | null | undefined, label: string, size = 8, color = ink, bold = false) {
      const text = (value ?? "").replace(/\s+/g, " ").trim();
      const runs = fontRuns(text, bold ? heavy : regular, label);
      const widthAtSize = widthOf(text, size, label, bold);
      const fitted = widthAtSize > width ? size * width / widthAtSize : size;
      if (fitted < 6) throw new Error(`${label} is too long for its space on the form. Review the source record before printing.`);
      let left = x;
      for (const run of runs) {
        page.drawText(run.text, { x: left, y: page.getHeight() - bottom, size: fitted, font: run.font, color });
        left += run.font.widthOfTextAtSize(run.text, fitted);
      }
    },
    /**
     * An email that would print below 6pt on one line is split before the "@" onto two lines of the same size
     * (the template's email cells are tall enough for both); `bottom` is the baseline of the second line.
     */
    putEmail(page: PDFPage, x: number, bottom: number, width: number, value: string | null | undefined, label: string, size = 8) {
      const text = (value ?? "").replace(/\s+/g, "").trim();
      const at = text.lastIndexOf("@");
      if (at <= 0 || size * width / Math.max(widthOf(text, size, label), width) >= 6) return this.put(page, x, bottom, width, text, label, size);
      const lines = [text.slice(0, at), text.slice(at)];
      const widest = Math.max(...lines.map((line) => widthOf(line, size, label)));
      const fitted = Math.min(size, size * width / widest);
      if (fitted < 6) throw new Error(`${label} is too long for its space on the form. Review the source record before printing.`);
      this.put(page, x, bottom - fitted - 1, width, lines[0], label, fitted);
      this.put(page, x, bottom, width, lines[1], label, fitted);
    },
    /**
     * Prints a value centered on `center`, for printed names under a signature line. `knockout` first blanks the
     * template's own line behind the name, so a dashed cut line does not strike through the letters. `bold` uses
     * the bold font.
     */
    putCentered(page: PDFPage, center: number, bottom: number, width: number, value: string | null | undefined, label: string, size = 8, knockout = false, bold = false) {
      const text = (value ?? "").replace(/\s+/g, " ").trim();
      const fitted = Math.min(size, size * width / Math.max(widthOf(text, size, label, bold), width));
      const textWidth = widthOf(text, fitted, label, bold);
      if (knockout && text) this.cover(page, center - textWidth / 2 - 3, bottom - fitted - 0.5, textWidth + 6, fitted + 4);
      this.put(page, center - textWidth / 2, bottom, width, text, label, fitted, ink, bold);
    },
    /** Prints a value that ends at `right`, for money columns. */
    putRight(page: PDFPage, right: number, bottom: number, width: number, value: string | null | undefined, label: string, size = 8, color = ink) {
      const text = (value ?? "").replace(/\s+/g, " ").trim();
      const fitted = Math.min(size, size * width / Math.max(widthOf(text, size, label), width));
      this.put(page, right - widthOf(text, fitted, label), bottom, width, text, label, fitted, color);
    },
    /** Draws a thick check mark where a typed "x" used to go: `x` is the left edge and `bottom` the baseline, like `put`. */
    check(page: PDFPage, x: number, bottom: number, size: number) {
      const cx = x + size * 0.3;
      const cy = bottom - size * 0.4;
      const point = (dx: number, dy: number) => ({ x: cx + dx * size, y: page.getHeight() - (cy + dy * size) });
      const options = { thickness: size * 0.24, color: ink, lineCap: LineCapStyle.Round };
      page.drawLine({ start: point(-0.4, 0.05), end: point(-0.1, 0.4), ...options });
      page.drawLine({ start: point(-0.1, 0.4), end: point(0.5, -0.4), ...options });
    },
    /** Fills a rectangle (white by default) given its top-left corner measured from the top of the page. */
    cover(page: PDFPage, x: number, top: number, width: number, height: number, color = white) {
      page.drawRectangle({ x, y: page.getHeight() - top - height, width, height, color });
    },
    wrap(value: string, width: number, maxLines: number, label: string, size = 8) {
      const lines: string[] = [];
      for (const word of value.trim().split(/\s+/)) {
        const line = lines.at(-1);
        if (line && widthOf(`${line} ${word}`, size, label) <= width) lines[lines.length - 1] = `${line} ${word}`;
        else lines.push(word);
      }
      if (lines.length > maxLines) throw new Error(`${label} is too long for its space on the form. Review the source record before printing.`);
      return lines;
    },
  };
}

type Writer = ReturnType<typeof pageWriter>;

function ageAt(birthday: string | null | undefined, date: string): string {
  if (!birthday || birthday > date) return "";
  return String(Number(date.slice(0, 4)) - Number(birthday.slice(0, 4)) - Number(date.slice(5) < birthday.slice(5)));
}

// The card-level row of the supplied application form prints each choice as a small "( )". Measured from that
// template (page 1, points from the left): `blank` starts each parentheses group, and `marker` is where an 8pt
// check sits centered inside it. The check replaces the empty parentheses; they are not drawn over.
const TIER_CHOICES: Record<string, { blank: number; marker: number }> = {
  B1: { blank: 238.4, marker: 240.85 },
  S1: { blank: 358.2, marker: 360.65 },
  G1: { blank: 495.9, marker: 498.3 },
};

function fillApplication(writer: Writer, pages: PDFPage[], input: Extract<PrintDocumentInput, { kind: "application" }>) {
  const { customer, tierCode, contacts, date } = input;
  const page = pages[0];
  // The Secondary table is not a straight copy of the Primary one: its rows below the address are about 3.5pt
  // lower, its last row is taller, and its TIN column starts further right. `shift` carries those differences.
  const fillHolder = (holder: PrintCustomer | NonNullable<PrintCustomer["supplementaryHolder"]>, offset: number, secondary: boolean) => {
    const shift = secondary ? 3.5 : 0;
    const lastRow = secondary ? 515.5 : 296.2;
    const lastSize = secondary ? 8 : 7;
    const put = (x: number, y: number, width: number, text: string | null | undefined, label: string) => writer.put(page, x, y + offset, width, text, label);
    put(24, 136, 556, printHolderName(holder, true), "Cardholder name");
    const demography = [
      [24, 104, displayDate(holder.dateOfBirth), "Date of birth"], [135, 88, ageAt(holder.dateOfBirth, date), "Age"],
      [231, 87, holder.gender, "Sex"], [327, 116, holder.citizenship, "Citizenship"], [454, 130, holder.civilStatus, "Civil status"],
    ] as const;
    for (const [x, width, text, label] of demography) put(x, 163, width, text, label);
    writer.wrap(printHomeAddress(holder), 555, 2, "Permanent address").forEach((line, index) => put(24, index ? 216 : 190, 555, line, "Permanent address"));
    for (const [x, width, text, label] of [
      [24, 198, holder.landline, "Landline"], [231, 86, holder.mobileNumber, "Mobile number"],
    ] as const) put(x, 246 + shift, width, text, label);
    put(secondary ? 459 : 454, 246 + shift, secondary ? 125 : 131, holder.tinNumber, "TIN");
    writer.putEmail(page, 327, 246 + offset + shift, secondary ? 126 : 118, holder.email, "Email");
    put(24, 274 + shift, 198, holder.occupation, "Occupation or business");
    const office = holder.officeAddress;
    put(232, 274 + shift, 352, office ? [office.street, office.municipality, office.province, office.postalCode].filter(Boolean).join(", ") : "", "Office address");
    // The last row of the Primary table is short, so its values sit tight under the label; the cell has no more room.
    writer.put(page, 24, lastRow, 198, holder.businessIndustry, "Business industry", lastSize);
    writer.put(page, 232, lastRow, 352, holder.employedPosition, "Position", lastSize);
  };
  fillHolder(customer, 0, false);
  const secondary = tierCode === "G1" ? customer.supplementaryHolder : null;
  if (secondary) fillHolder(secondary, 212, true);
  const choice = TIER_CHOICES[tierCode];
  if (choice) {
    // Blank the template's own "( )" first, then mark the chosen level with one clean check.
    writer.cover(page, choice.blank, 538.6, 10.4, 12.2);
    writer.check(page, choice.marker, 548.25, 8);
  }
  writer.put(page, 24, 576, 198, input.schemeLabel, "Payment terms");
  writer.put(page, 232, 576, 211, money(input.priceCentavos), "Card price");
  writer.put(page, 24, 621, 105, contacts.manager, "Sales manager");
  // The recommender sits on the label line, right of "VIP RECOMMENDER"; the cell has no room below it.
  writer.put(page, 209, 603, 111, contacts.referrer, "VIP recommender");
  writer.put(page, 327, 621, 118, contacts.referrerPhone, "Recommender phone");
  writer.putEmail(page, 454, 621, 133, contacts.referrerEmail, "Recommender email");
  const marks: Partial<Record<NonNullable<PrintCustomer["acquisitionChannel"]>, [number, number]>> = {
    CMP: [33, 653], Corporate: [153, 653], "Public Servant": [273, 653], "FB Ads": [447, 662],
    DRP: [33, 672], "Walk-In": [153, 672], Referral: [273, 672],
  };
  const channel = customer.acquisitionChannel;
  const mark = channel ? marks[channel] : null;
  if (mark) writer.check(page, ...mark, 9);
  if (channel === "GDP") writer.put(page, 454, 576, 130, "Channel: GDP", "Acquisition channel");
  // Printed names are centered in bold in the template's signature boxes (above the signature line on page 2).
  for (const [signaturePage, baseline, size, primaryCenter, secondaryCenter, knockout] of [[page, 745, 8, 160, 449, false], [pages[1], 586, 8, 157, 447, false]] as const) {
    writer.putCentered(signaturePage, primaryCenter, baseline, 240, printHolderName(customer), "Primary printed name", size, knockout, true);
    if (secondary) writer.putCentered(signaturePage, secondaryCenter, baseline, 240, printHolderName(secondary), "Supplementary printed name", size, knockout, true);
  }
}

type ContractDocument = Extract<PrintDocumentInput, { kind: "reservation" | "grant" }>;

function fillReservation(pdf: PDFDocument, writer: Writer, { contract, customer, contacts, payments, date }: ContractDocument) {
  const [page, terms] = pdf.getPages();
  const fill = writer.put.bind(writer, page);
  const putMoney = (x: number, y: number, width: number, amount: number, label: string) => fill(x, y, width, money(amount), label);
  const summary = firstPaymentSummary(contract, payments, date);
  const reservation = contract.schedule.find((line) => line.purpose === "reservation");
  const down = contract.schedule.find((line) => line.purpose === "down_payment");
  const installments = contract.schedule.filter((line) => line.purpose === "installment");
  const first = installments[0];
  const last = installments.at(-1);
  const consistentAmount = installments.every((line) => line.amountCentavos === first?.amountCentavos);
  const consistentDay = installments.every((line) => line.dueDate?.slice(-2) === first?.dueDate?.slice(-2));
  fill(525, 140, 52, displayDate(date), "Prepared date", 7);
  fill(163, 154, 157, displayDate(reservation?.dueDate ?? contract.createdAt), "Reservation date");
  const ra = raNumberOf(customer.customerNumber);
  const vip = contract.vipNumber ?? "Pending issuance";
  if (ra) {
    // Replace the template's inline VIP label so the RA number sits next to Reservation No.
    writer.cover(page, 378, 146, 187, 14);
    fill(380, 155, 185, ra, "RA No.");
    fill(380, 166, 185, `VIP Number: ${vip}`, "VIP Number");
  } else {
    fill(440, 155, 125, vip, "VIP Number");
  }
  putMoney(162, 202, 108, summary.reservationReceived, "Approved reservation amount");
  putMoney(162, 214, 108, summary.downPaymentReceived, "Approved down payment");
  putMoney(162, 226, 108, summary.received, "Total approved payment");
  if (summary.approved.length === 1) {
    const receipt = summary.approved[0];
    if (summary.reservationReceived) fill(399, 202, 112, displayDate(receipt.paidDate), "Reservation payment date");
    if (summary.downPaymentReceived) fill(399, 214, 112, displayDate(receipt.paidDate), "Down payment date");
    fill(399, 226, 112, receipt.method, "Payment method");
    fill(399, 237, 112, receipt.documentNo ?? receipt.referenceNo, "Receipt reference");
  } else if (summary.approved.length > 1) {
    // Several receipts: print the reference of the latest approved one, with its date and method (owner decision, 2026-12-13).
    const latest = [...summary.approved].sort((a, b) => (a.paidDate < b.paidDate ? 1 : a.paidDate > b.paidDate ? -1 : 0))[0];
    fill(399, 202, 112, displayDate(latest.paidDate), "Payment date");
    fill(399, 226, 112, latest.method, "Payment method");
    fill(399, 237, 140, latest.documentNo ?? latest.referenceNo, "Receipt reference");
  }
  const supplementary = contract.productCode === "G1" ? customer.supplementaryHolder : null;
  const fillHolder = (holder: PrintCustomer | NonNullable<PrintCustomer["supplementaryHolder"]>, offset: number) => {
    fill(164, 278 + offset, 375, printHolderName(holder), "Cardholder name");
    fill(164, 290 + offset, 375, printHomeAddress(holder), "Address");
    fill(164, 301 + offset, 240, holder.mobileNumber ?? holder.landline, "Contact");
    fill(164, 313 + offset, 136, holder.email, "Email");
    fill(354, 313 + offset, 166, holder.tinNumber, "TIN");
  };
  fillHolder(customer, 0);
  if (supplementary) fillHolder(supplementary, 77);
  putMoney(164, 548, 130, contract.priceCentavos, "Total price");
  putMoney(200, 602, 91, contract.priceCentavos, "Scheduled total");
  if (reservation) putMoney(200, 613, 91, reservation.amountCentavos, "Scheduled reservation fee");
  fill(319, 613, 88, displayDate(reservation?.dueDate), "Reservation due date");
  if (down) putMoney(200, 644, 91, down.amountCentavos, "Scheduled down payment");
  fill(319, 644, 88, displayDate(down?.dueDate), "Down payment due date");
  putMoney(200, 671, 91, contract.priceCentavos - (reservation?.amountCentavos ?? 0) - (down?.amountCentavos ?? 0), "Scheduled balance");
  if (first) {
    fill(158, 680, 34, String(installments.length), "Installment count", 7);
    if (consistentAmount) putMoney(200, 686, 91, first.amountCentavos, "Monthly installment");
    else fill(200, 686, 91, "See attached schedule", "Monthly installment");
    fill(533, 681, 43, displayDate(first.dueDate), "First installment due date", 7);
    fill(533, 692, 43, displayDate(last?.dueDate), "Last installment due date", 7);
    if (consistentDay) fill(414, 703, 37, first.dueDate?.slice(-2), "Due day", 7);
    else fill(414, 645, 163, "See attached schedule for due dates", "Due-date schedule");
  }
  const spotCash = contract.schedule.find((line) => line.purpose === "full");
  fill(319, 671, 89, displayDate(spotCash?.dueDate), "Balance due date");
  fill(414, 602, 163, contract.schemeLabel, "Payment plan");
  // Printed names are centered in the template's signature boxes, just above the "PRIMARY CARDHOLDER" line
  // (page 1, then the terms page). The supplementary box is 288pt to the right of the primary one.
  for (const [signaturePage, baseline, primaryCenter] of [[page, 810, 143], [terms, 724, 143]] as const) {
    writer.putCentered(signaturePage, primaryCenter, baseline, 240, printHolderName(customer), "Primary printed name");
    if (supplementary) writer.putCentered(signaturePage, primaryCenter + 288, baseline, 240, printHolderName(supplementary), "Supplementary printed name");
  }
  // The Finance box above "Verified by" carries the name of the person who verified the Reservation Fee.
  writer.putCentered(terms, 351, 788, 100, reservationVerifierName(payments), "Reservation Fee verifier");
  writer.put(terms, 164, 843, 149, contacts.director, "Sales Vice Director");
  writer.put(terms, 164, 854, 149, contacts.seniorManager, "Senior Sales Manager");
  writer.put(terms, 164, 865, 149, contacts.manager, "Sales Manager");
  writer.put(terms, 406, 843, 170, contacts.referrer, "Referrer");
  writer.put(terms, 406, 854, 170, contacts.referrer, "VIP Recommender");
  if (!consistentAmount || !consistentDay) {
    const schedule = pdf.addPage([612, 936]);
    writer.put(schedule, 42, 63, 528, "Reservation Agreement · Payment schedule", "Schedule title", 15);
    writer.put(schedule, 42, 85, 528, printHolderName(customer), "Buyer name", 10);
    writer.put(schedule, 42, 105, 528, `VIP Number: ${contract.vipNumber ?? "Pending issuance"}`, "Schedule VIP Number");
    writer.put(schedule, 42, 134, 200, "Scheduled payment", "Schedule heading", 9);
    writer.put(schedule, 294, 134, 125, "Due date", "Due-date heading", 9);
    writer.put(schedule, 442, 134, 125, "Amount", "Amount heading", 9);
    contract.schedule.forEach((line, index) => {
      const y = 157 + 18 * index;
      writer.put(schedule, 42, y, 235, line.label, "Scheduled payment");
      writer.put(schedule, 294, y, 125, showDate(line.dueDate), "Scheduled date");
      writer.put(schedule, 442, y, 125, money(line.amountCentavos), "Scheduled amount");
    });
  }
}

const grantCoordinates = {
  B1: { acceptance: [4, 546], signature: [6, 587], signingDate: 467, annex: [7, 407] },
  S1: { acceptance: [5, 115], signature: [7, 302], signingDate: 182, annex: [8, 331] },
  G1: { acceptance: [5, 196], signature: [7, 392], signingDate: 272, annex: [8, 331] },
} as const;

function fillGrant(writer: Writer, pages: PDFPage[], { contract, customer }: ContractDocument) {
  const tier = contract.productCode as keyof typeof grantCoordinates;
  const coordinates = grantCoordinates[tier];
  const name = printHolderName(customer);
  const address = printHomeAddress(customer);
  const [acceptance, acceptanceTop] = coordinates.acceptance;
  const [signature, signatureTop] = coordinates.signature;
  const [annex, annexTop] = coordinates.annex;
  const inline = (page: PDFPage, x: number, top: number, width: number, height: number, value: string, label: string) => {
    writer.cover(page, x, top - 1, width, height);
    writer.put(page, x + 1, top + 9, width - 3, value, label, 9);
  };
  const signers = pages[signature];
  writer.put(pages[0], 74, 175, 463, `VIP Number: ${contract.vipNumber}`, "VIP Number", 10);
  writer.put(pages[annex], 73, 118, 440, `VIP Number: ${contract.vipNumber}`, "Annex VIP Number");
  // Replace only the inline placeholders. The surrounding grant language remains on the supplied pages.
  inline(pages[0], 125, 340, 209, 13, name, "Primary cardholder name");
  inline(pages[0], 169, 356, 250, 13, address, "Primary cardholder address");
  inline(pages[acceptance], 81, acceptanceTop, 213, 13, name, "Primary cardholder name");
  inline(pages[acceptance], 121, acceptanceTop + 16, 252, 13, address, "Primary cardholder address");
  // The printed name is centered on the cardholder signature line (the box spans x 319 to 527).
  writer.cover(signers, 319, signatureTop - 1, 208, 14);
  writer.putCentered(signers, 319 + 208 / 2, signatureTop + 9, 208, name, "Primary printed name", 9);
  // Leave execution date blank for the signer and retain the template's signing location.
  inline(signers, 410, coordinates.signingDate, 62, 13, "________", "Signing day");
  inline(signers, 499, coordinates.signingDate, 42, 13, "", "Signing month placeholder");
  inline(signers, 71, coordinates.signingDate + 16, 83, 13, "____________", "Signing month and year");
  if (tier === "G1") inline(signers, 201, 524, 245, 14, customer.supplementaryHolder ? printHolderName(customer.supplementaryHolder) : "Not designated", "Supplementary printed name");
  const dateLeft = tier === "B1" ? 462 : tier === "S1" ? 477 : 491;
  contract.schedule.forEach((line, index) => {
    inline(pages[annex], dateLeft, annexTop + index * 34, 67, 14, showDate(line.dueDate), "Annex payment due date");
  });
}

/** Height of the supplied Grant's header band (logo and rule) and footer band (rule and head office), in points. */
const HEADER_BAND = 86;
const FOOTER_BAND = 90;
type BrandArt = { header: PDFEmbeddedPage; footer: PDFEmbeddedPage };

function financeSummary(pdf: PDFDocument, writer: Writer, input: Extract<PrintDocumentInput, { kind: "finance" }>, art: BrandArt) {
  const { contract, payments, date } = input;
  const rows = buildCollectionLedger(contract, payments);
  const items = new Map(payments.map((payment) => [payment.id, payment]));
  const summary = firstPaymentSummary(contract, payments, date);
  const LEFT = 42;
  const RIGHT = 570;
  const ROW = 22;
  const LAST_ROW_TOP = 826;
  // Every page carries the supplied Grant's header (logo and rule) and footer (rule and head office details).
  const heading = (number: number) => {
    const page = pdf.addPage([612, 936]);
    page.drawPage(art.header, { x: 0, y: 936 - HEADER_BAND });
    page.drawPage(art.footer, { x: 0, y: 0 });
    writer.put(page, LEFT, 836, 300, `Payment summary · Page ${number}`, "Page number", 8, muted);
    let tableTop: number;
    if (number === 1) {
      writer.put(page, LEFT, 122, 360, "Finance Payment Summary", "Summary title", 17, navy);
      writer.putRight(page, RIGHT, 122, 150, `As of ${displayDate(date)}`, "Summary date", 9, muted);
      writer.cover(page, LEFT, 131, RIGHT - LEFT, 1.2, navy);
      // Buyer panel.
      writer.cover(page, LEFT, 146, RIGHT - LEFT, 56, tint);
      for (const [x, width, label, value] of [
        [56, 200, "Buyer", input.customerName],
        [276, 140, "VIP Number", contract.vipNumber ?? "Pending issuance"],
        [436, 124, "Payment plan", contract.schemeLabel],
      ] as const) {
        writer.put(page, x, 166, width, label, `${label} label`, 8, muted);
        writer.put(page, x, 187, width, value, label, 11);
      }
      // Three figures: price, approved payments and what is still owed.
      const owing = summary.balance > 0;
      const tileWidth = (RIGHT - LEFT - 24) / 3;
      [
        ["Agreed price", money(contract.priceCentavos), navy],
        ["Net approved", money(summary.received), green],
        ["Balance", money(summary.balance), owing ? red : green],
      ].forEach(([label, value, accent], index) => {
        const x = LEFT + index * (tileWidth + 12);
        writer.cover(page, x, 218, tileWidth, 58, tint);
        writer.cover(page, x, 218, 4, 58, accent as typeof navy);
        writer.put(page, x + 16, 238, tileWidth - 26, label as string, `${label} label`, 8, muted);
        writer.put(page, x + 16, 262, tileWidth - 26, value as string, label as string, 14, navy);
      });
      tableTop = 296;
    } else {
      writer.put(page, LEFT, 112, 360, "Finance Payment Summary (continued)", "Summary title", 12, navy);
      tableTop = 124;
    }
    writer.cover(page, LEFT, tableTop, RIGHT - LEFT, ROW, navy);
    for (const [x, width, label] of [[52, 70, "Paid / adjusted"], [130, 116, "Event or method"], [254, 130, "Receipt reference"]] as const) {
      writer.put(page, x, tableTop + 15, width, label, "Column label", 8.5, white);
    }
    writer.putRight(page, 482, tableTop + 15, 80, "Amount", "Column label", 8.5, white);
    writer.putRight(page, RIGHT - 10, tableTop + 15, 80, "Balance", "Column label", 8.5, white);
    return { page, firstRowTop: tableTop + ROW };
  };
  let pageNumber = 1;
  let { page, firstRowTop } = heading(pageNumber);
  let top = firstRowTop;
  let shaded = false;
  for (const row of rows) {
    if (top + ROW > LAST_ROW_TOP) {
      ({ page, firstRowTop } = heading(++pageNumber));
      top = firstRowTop;
      shaded = false;
    }
    const receipt = items.get(row.paymentId);
    const baseline = top + 15;
    if (shaded) writer.cover(page, LEFT, top, RIGHT - LEFT, ROW, tint);
    writer.put(page, 52, baseline, 70, showDate(row.kind === "payment" ? receipt?.paidDate ?? row.date : row.date), "Payment date");
    writer.put(page, 130, baseline, 116, row.kind === "payment" ? receipt?.method : row.kind === "reversal" ? "Reversal" : "Refund", "Payment event");
    writer.put(page, 254, baseline, 130, receipt?.documentNo ?? receipt?.referenceNo, "Receipt number");
    writer.putRight(page, 482, baseline, 90, money(row.amountCentavos), "Amount");
    writer.putRight(page, RIGHT - 10, baseline, 90, money(row.balanceCentavos), "Balance");
    shaded = !shaded;
    top += ROW;
  }
  writer.cover(page, LEFT, top, RIGHT - LEFT, 1, navy);
}

/** Copies the header and footer artwork from the supplied Grant, so the Finance summary matches the AFhomes forms. */
async function brandArt(pdf: PDFDocument, sources: Sources): Promise<BrandArt> {
  const grant = await PDFDocument.load(await sources.template("grant-gold"));
  const source = grant.getPages().at(-1)!;
  const { width, height } = source.getSize();
  const [header, footer] = await Promise.all([
    pdf.embedPage(source, { left: 0, bottom: height - HEADER_BAND, right: width, top: height }),
    pdf.embedPage(source, { left: 0, bottom: 0, right: width, top: FOOTER_BAND }),
  ]);
  return { header, footer };
}

export async function renderVipDocument(input: PrintDocumentInput, sources: Sources = browserSources) {
  if (input.kind === "application" && !supportedPrintTier(input.tierCode)) throw new Error("The application form has no selection for this card level.");
  const key = input.kind === "application" ? "application" : input.kind === "finance" ? null : templateKeyFor(input.kind, input.contract);
  if (input.kind === "grant" && !canPrintGrant(input.contract)) throw new Error("A finalized, numbered contract with a matching Grant template is required.");
  if (input.kind !== "finance" && !key) throw new Error("No template matches this contract.");
  const wantsBold = input.kind === "application" && sources.boldFonts;
  const [pdf, fonts, boldFonts] = await Promise.all([
    key ? sources.template(key).then((bytes) => PDFDocument.load(bytes)) : PDFDocument.create(),
    sources.fonts(),
    wantsBold ? sources.boldFonts!() : Promise.resolve([]),
  ]);
  pdf.registerFontkit(fontkit);
  const embed = (set: ArrayBuffer[]) => Promise.all(set.map((font) => pdf.embedFont(font, { subset: true })));
  const [embedded, embeddedBold] = await Promise.all([embed(fonts), embed(boldFonts)]);
  const writer = pageWriter(embedded, embeddedBold.length ? embeddedBold : embedded);
  if (input.kind === "application") fillApplication(writer, pdf.getPages(), input);
  else if (input.kind === "reservation") fillReservation(pdf, writer, input);
  else if (input.kind === "grant") fillGrant(writer, pdf.getPages(), input);
  else if (input.kind === "finance") financeSummary(pdf, writer, input, await brandArt(pdf, sources));
  pdf.setTitle(`AFHomes ${input.kind}`);
  return { bytes: await pdf.save(), revision: key ? TEMPLATE_REVISIONS[key] : "Finance summary 2", label: key ?? "finance-summary" };
}
