import fontkit from "@pdf-lib/fontkit";
import { LineCapStyle, PDFDocument, rgb, type PDFImage, type PDFFont, type PDFPage } from "pdf-lib";
import { buildCollectionLedger } from "@/modules/finance/rules";
import { firstPaymentSummary, raNumberOf, printHolderName, reservationVerifierName, printHomeAddress, supportedPrintTier, templateKeyFor, grantPrintBlockReason, type PrintCustomer, type PrintDocumentInput, type TemplateKey } from "@/modules/contracts/print-data";
import { buildGrantTemplate, GRANT_TEMPLATE_REVISION, grantPesoFigure, type GrantSignature } from "@/modules/contracts/grant-template";
import type { GrantTextStyle } from "@/modules/contracts/grant-wording";
import { TEMPLATE_REVISIONS } from "@/modules/contracts/print-templates";

export { TEMPLATE_REVISIONS };

const ink = rgb(0.08, 0.14, 0.19);
const white = rgb(1, 1, 1);
// Colors taken from the supplied Grant template: its navy headings, dark red accent and light gray table fill.
const navy = rgb(0.122, 0.227, 0.373);
const brandBlue = rgb(0.05, 0.39, 0.71);
const red = rgb(0.6, 0.106, 0.106);
const green = rgb(0.18, 0.42, 0.23);
const tint = rgb(0.953, 0.957, 0.965);
const muted = rgb(0.36, 0.4, 0.45);
const money = (centavos: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(centavos / 100);
const displayDate = (date: string | null | undefined) => date ? date.replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$2/$3/$1") : "";
const showDate = (date: string | null | undefined) => displayDate(date) || "—";
/** `boldFonts` prints the cardholder names on signature lines; without it those names use the regular font. */
export type BankLogoKey = "security" | "chinabank";

export type PrintSources = {
  template(key: TemplateKey): Promise<ArrayBuffer>;
  brand(band: "header" | "footer"): Promise<ArrayBuffer>;
  fonts(): Promise<ArrayBuffer[]>;
  boldFonts?(): Promise<ArrayBuffer[]>;
  /** Official bank logos printed with the application form's company bank account block. */
  bankLogo?(key: BankLogoKey): Promise<ArrayBuffer>;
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
      const lines = this.wrapLines(value, width, label, size);
      if (lines.length > maxLines) throw new Error(`${label} is too long for its space on the form. Review the source record before printing.`);
      return lines;
    },
    /** Fitted width of one line of text, so a bold value can follow a label on the same line. */
    width(value: string, label: string, size = 8, bold = false) {
      return widthOf((value ?? "").replace(/\s+/g, " ").trim(), size, label, bold);
    },
    wrapLines(value: string, width: number, label: string, size = 8, bold = false) {
      const lines: string[] = [];
      for (const word of value.trim().split(/\s+/)) {
        const line = lines.at(-1);
        if (line && widthOf(`${line} ${word}`, size, label, bold) <= width) lines[lines.length - 1] = `${line} ${word}`;
        else lines.push(word);
      }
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

type BankLogos = { securityBank: PDFImage; chinabank: PDFImage } | null;

type BankBlockLayout = { left: number; right: number; top: number };

/** Draws the official company bank account block; `top` is the heading baseline measured from the page top. */
function drawBankAccounts(writer: Writer, page: PDFPage, logos: BankLogos, { left, right, top }: BankBlockLayout) {
  const pageHeight = page.getHeight();
  const width = right - left;
  const center = left + width / 2;
  writer.put(page, left, top, width, "OFFICIAL COMPANY BANK ACCOUNTS:", "Bank accounts heading", 10, brandBlue, true);
  const accountLabel = "Bank Account Name:";
  const accountLabelSize = 8.6;
  writer.put(page, left, top + 14, width, accountLabel, "Bank account name label", accountLabelSize);
  const accountX = left + writer.width(accountLabel, "Bank account name label", accountLabelSize) + 4;
  writer.put(page, accountX, top + 14, right - accountX, "AFhomes Hotspring & Ecofarm Resort Corp.", "Bank account name", accountLabelSize, ink, true);
  const columns = [
    { center: left + width * 0.25, logo: logos?.securityBank, logoWidth: 108, accountNumber: "0000082595577" },
    { center: left + width * 0.75, logo: logos?.chinabank, logoWidth: 118, accountNumber: "150700006468" },
  ] as const;
  for (const column of columns) {
    if (column.logo) {
      const logoHeight = column.logoWidth * column.logo.height / column.logo.width;
      page.drawImage(column.logo, {
        x: column.center - column.logoWidth / 2,
        y: pageHeight - (top + 20) - logoHeight,
        width: column.logoWidth,
        height: logoHeight,
      });
    }
    const boxWidth = 160;
    const boxTop = top + 46;
    const boxHeight = 34;
    page.drawRectangle({
      x: column.center - boxWidth / 2,
      y: pageHeight - boxTop - boxHeight,
      width: boxWidth,
      height: boxHeight,
      borderColor: ink,
      borderWidth: 0.8,
    });
    writer.put(page, column.center - boxWidth / 2 + 10, boxTop + 13, boxWidth - 20, "Account No.:", "Bank account label", 7.5);
    writer.put(page, column.center - boxWidth / 2 + 10, boxTop + 28, boxWidth - 20, column.accountNumber, "Bank account number", 10.5, ink, true);
  }
  const payeeLabel = "For check payments, please make the check payable to:";
  const payeeSize = 8.3;
  writer.put(page, left, top + 98, width, payeeLabel, "Bank check payee label", payeeSize);
  const payeeX = left + writer.width(payeeLabel, "Bank check payee label", payeeSize) + 4;
  writer.put(page, payeeX, top + 98, right - payeeX, "AFhomes Hotspring & Ecofarm Resort Corp.", "Bank check payee", payeeSize, ink, true);
  writer.putCentered(page, center, top + 118, width, "Please double-check the provided company bank account details before sending any payment. Thank you!", "Bank reminder", 7.6);
}

function fillBankAccounts(writer: Writer, page: PDFPage, logos: BankLogos) {
  drawBankAccounts(writer, page, logos, { left: 30, right: 582, top: 640 });
}

function fillApplication(writer: Writer, pages: PDFPage[], input: Extract<PrintDocumentInput, { kind: "application" }>, bankLogos: BankLogos = null) {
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
  if (pages[1]) fillBankAccounts(writer, pages[1], bankLogos);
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

const GRANT_PAGE_WIDTH = 612;
const GRANT_PAGE_HEIGHT = 936;
const GRANT_LEFT = 54;
const GRANT_RIGHT = 558;
const GRANT_WIDTH = GRANT_RIGHT - GRANT_LEFT;
const GRANT_CENTER = GRANT_LEFT + GRANT_WIDTH / 2;
const GRANT_TOP = 118;
const GRANT_BOTTOM = 828;

const GRANT_STYLES: Record<GrantTextStyle, { size: number; bold: boolean; center: boolean; lineHeight: number; before: number; after: number }> = {
  title: { size: 16, bold: true, center: true, lineHeight: 20, before: 0, after: 8 },
  subtitle: { size: 13, bold: true, center: true, lineHeight: 17, before: 0, after: 4 },
  tagline: { size: 8.5, bold: false, center: true, lineHeight: 11, before: 0, after: 14 },
  strong: { size: 10, bold: true, center: false, lineHeight: 13, before: 2, after: 6 },
  heading: { size: 11, bold: true, center: false, lineHeight: 14, before: 12, after: 5 },
  tierHeading: { size: 11, bold: true, center: true, lineHeight: 14, before: 0, after: 5 },
  centeredStrong: { size: 10, bold: true, center: true, lineHeight: 13, before: 3, after: 5 },
  body: { size: 9.3, bold: false, center: false, lineHeight: 12.4, before: 0, after: 6 },
  bullet: { size: 9.3, bold: false, center: false, lineHeight: 12.4, before: 0, after: 5 },
};

/**
 * One generated Grant layout for every approved payment plan. It flows the approved legal wording from
 * `grant-wording.ts` onto branded pages, then draws the contract snapshot, signature block, and a
 * row-based Annex A that continues onto another page when a plan has more scheduled lines.
 */
function renderGrantPdf(pdf: PDFDocument, writer: Writer, { contract, customer }: ContractDocument, art: BrandArt, bankLogos: BankLogos = null) {
  const model = buildGrantTemplate(contract, customer);
  const addPage = () => {
    const next = pdf.addPage([GRANT_PAGE_WIDTH, GRANT_PAGE_HEIGHT]);
    drawBrand(next, art);
    return next;
  };
  let page = addPage();
  let cursor = GRANT_TOP;
  const ensure = (height: number) => {
    if (cursor + height > GRANT_BOTTOM) {
      page = addPage();
      cursor = GRANT_TOP;
    }
  };
  const centeredLine = (text: string, label: string, size: number, bold: boolean, after: number) => {
    ensure(size * 0.82 + after);
    writer.putCentered(page, GRANT_CENTER, cursor + size * 0.82, GRANT_WIDTH, text, label, size, false, bold);
    cursor += after;
  };

  for (const [index, block] of model.paragraphs.entries()) {
    const style = GRANT_STYLES[block.style];
    const before = cursor > GRANT_TOP ? style.before : 0;
    ensure(before + style.lineHeight);
    cursor += before;
    const indent = style.center ? 0 : block.indent;
    const width = GRANT_WIDTH - indent;
    const x = GRANT_LEFT + indent;
    for (const line of writer.wrapLines(block.text, width, "Grant wording", style.size, style.bold)) {
      if (cursor + style.lineHeight > GRANT_BOTTOM) {
        page = addPage();
        cursor = GRANT_TOP;
      }
      const baseline = cursor + style.size * 0.82;
      if (style.center) writer.putCentered(page, GRANT_CENTER, baseline, GRANT_WIDTH, line, "Grant wording", style.size, false, style.bold);
      else writer.put(page, x, baseline, width, line, "Grant wording", style.size, ink, style.bold);
      cursor += style.lineHeight;
    }
    cursor += style.after;
    // The VIP Number sits under the title block on page 1 and repeats in Annex A.
    if (index === 2 && block.style === "tagline") {
      ensure(18);
      writer.putCentered(page, GRANT_CENTER, cursor + 9, GRANT_WIDTH, `VIP Number: ${model.vipNumber}`, "VIP Number", 10, false, true);
      cursor += 20;
    }
  }

  const drawSignature = (signature: GrantSignature) => {
    ensure(150);
    cursor += 8;
    writer.put(page, GRANT_LEFT, cursor + 7, 200, "Represented By:", "Grant signature label", 10, ink, true);
    cursor += 17;
    const gap = 16;
    const colWidth = (GRANT_WIDTH - gap) / 2;
    const leftCenter = GRANT_LEFT + colWidth / 2;
    const rightCenter = GRANT_LEFT + colWidth + gap + colWidth / 2;
    writer.putCentered(page, leftCenter, cursor + 9, colWidth, "MARK ANTHONY R. SIOSON", "Grantor printed name", 9.5, false, true);
    // Label matches the existing overlong-name error expected by the print tests.
    writer.putCentered(page, rightCenter, cursor + 9, colWidth, signature.cardholderName, "Primary cardholder name", 9.5, false, true);
    cursor += 15;
    writer.putCentered(page, leftCenter, cursor + 8, colWidth, "Grantor", "Grantor label", 9);
    writer.putCentered(page, rightCenter, cursor + 8, colWidth, "Cardholder", "Cardholder label", 9);
    cursor += 19;
    if (signature.supplementaryEnabled) {
      ensure(62);
      writer.put(page, GRANT_LEFT, cursor + 8, GRANT_WIDTH, signature.designationTitle, "Grant supplementary label", 9.5, ink, true);
      cursor += 15;
      writer.putCentered(page, GRANT_CENTER, cursor + 9, GRANT_WIDTH, signature.supplementaryName, "Supplementary cardholder name", 9.5);
      cursor += 15;
      writer.put(page, GRANT_LEFT, cursor + 8, GRANT_WIDTH, "Supplementary Cardholder (Relationship: ___________________)", "Grant supplementary relationship", 9);
      cursor += 18;
    }
    ensure(40);
    writer.put(page, GRANT_LEFT, cursor + 8, 200, "SIGNED IN THE PRESENCE OF:", "Grant witness label", 9.5, ink, true);
    cursor += 15;
    writer.putCentered(page, leftCenter, cursor + 8, colWidth, "Witness", "Grant witness", 9);
    writer.putCentered(page, rightCenter, cursor + 8, colWidth, "Witness", "Grant witness", 9);
    cursor += 18;
  };
  drawSignature(model.signature);

  page = addPage();
  cursor = GRANT_TOP + 16;
  const annex = model.annex;
  centeredLine("ANNEX A", "Annex title", 14, true, 20);
  centeredLine("SCHEDULE OF PAYMENTS", "Annex subtitle", 12, true, 18);
  centeredLine(`VIP Number: ${model.vipNumber}`, "Annex VIP Number", 9.5, false, 20);
  if (annex.reservationFeeCentavos != null) {
    writer.put(page, GRANT_LEFT, cursor + 9, 250, `Reservation Fee Php ${grantPesoFigure(annex.reservationFeeCentavos)}`, "Annex reservation fee", 9.5);
    writer.putRight(page, GRANT_RIGHT, cursor + 9, 250, annex.cardName, "Annex card name", 9.5);
    cursor += 20;
  }
  writer.put(page, GRANT_LEFT, cursor + 9, 250, `Remaining Balance Php ${grantPesoFigure(annex.remainingBalanceCentavos)}`, "Annex remaining balance", 9.5);
  writer.putRight(page, GRANT_RIGHT, cursor + 9, 250, `Total Price Php ${grantPesoFigure(annex.totalPriceCentavos)}`, "Annex total price", 9.5);
  cursor += 28;
  const annexHeader = () => {
    writer.put(page, GRANT_LEFT, cursor + 9, 180, "Amortization", "Annex column header", 9.5, ink, true);
    writer.put(page, GRANT_LEFT + 195, cursor + 9, 120, "Amount", "Annex column header", 9.5, ink, true);
    writer.put(page, GRANT_LEFT + 320, cursor + 9, 90, "Check Number", "Annex column header", 9.5, ink, true);
    writer.put(page, GRANT_LEFT + 420, cursor + 9, 84, "Payment Date", "Annex column header", 9.5, ink, true);
    cursor += 16;
    page.drawLine({ start: { x: GRANT_LEFT, y: GRANT_PAGE_HEIGHT - (cursor - 2) }, end: { x: GRANT_RIGHT, y: GRANT_PAGE_HEIGHT - (cursor - 2) }, thickness: 0.7, color: navy });
    cursor += 6;
  };
  annexHeader();
  for (const row of annex.rows) {
    if (cursor + 19 > GRANT_BOTTOM) {
      page = addPage();
      cursor = GRANT_TOP + 12;
      centeredLine("SCHEDULE OF PAYMENTS (continued)", "Annex subtitle", 12, true, 20);
      annexHeader();
    }
    writer.put(page, GRANT_LEFT, cursor + 9, 185, row.label, "Annex payment", 9.2);
    writer.put(page, GRANT_LEFT + 195, cursor + 9, 120, `Php ${grantPesoFigure(row.amountCentavos)}`, "Annex amount", 9.2);
    if (row.dateText) writer.put(page, GRANT_LEFT + 420, cursor + 9, 84, row.dateText, "Annex payment date", 9.2);
    cursor += 19;
  }
  if (model.documentReference) {
    cursor += 12;
    for (const line of writer.wrapLines(model.documentReference, GRANT_WIDTH, "Document reference", 8)) {
      if (cursor + 11 > GRANT_BOTTOM) {
        page = addPage();
        cursor = GRANT_TOP;
      }
      writer.put(page, GRANT_LEFT, cursor + 6, GRANT_WIDTH, line, "Document reference", 8, muted);
      cursor += 11;
    }
  }
  let bankTop = cursor + 28;
  if (bankTop + 118 > GRANT_BOTTOM) {
    page = addPage();
    bankTop = GRANT_TOP + 16;
  }
  drawBankAccounts(writer, page, bankLogos, { left: GRANT_LEFT, right: GRANT_RIGHT, top: bankTop });
}

/** Height of the supplied Grant's header band (logo and rule) and footer band (rule and head office), in points. */
const HEADER_BAND = 86;
const FOOTER_BAND = 90;
type BrandArt = { header: PDFImage; footer: PDFImage };

function drawBrand(page: PDFPage, { header, footer }: BrandArt) {
  const width = page.getWidth();
  page.drawImage(header, { x: 0, y: page.getHeight() - HEADER_BAND, width, height: HEADER_BAND });
  page.drawImage(footer, { x: 0, y: 0, width, height: FOOTER_BAND });
}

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
    drawBrand(page, art);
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

/** Use artwork-only images: cropping an embedded PDF page leaves its hidden text in the output. */
async function brandArt(pdf: PDFDocument, sources: PrintSources): Promise<BrandArt> {
  const [header, footer] = await Promise.all([
    sources.brand("header").then((bytes) => pdf.embedJpg(bytes)),
    sources.brand("footer").then((bytes) => pdf.embedJpg(bytes)),
  ]);
  return { header, footer };
}

export async function renderVipDocument(input: PrintDocumentInput, sources: PrintSources) {
  if (input.kind === "application" && !supportedPrintTier(input.tierCode)) throw new Error("The application form has no selection for this card level.");
  const key: TemplateKey | null = input.kind === "application" ? "application" : input.kind === "reservation" ? templateKeyFor("reservation", input.contract) : null;
  if (input.kind === "grant") {
    const reason = grantPrintBlockReason(input.contract, input.payments);
    if (reason) throw new Error(reason);
  }
  if (input.kind !== "finance" && input.kind !== "grant" && !key) throw new Error("No template matches this contract.");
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
  const bankLogos: BankLogos = (input.kind === "application" || input.kind === "grant") && sources.bankLogo
    ? {
        securityBank: await sources.bankLogo("security").then((bytes) => pdf.embedPng(bytes)),
        chinabank: await sources.bankLogo("chinabank").then((bytes) => pdf.embedPng(bytes)),
      }
    : null;
  if (input.kind === "application") fillApplication(writer, pdf.getPages(), input, bankLogos);
  else if (input.kind === "reservation") fillReservation(pdf, writer, input);
  else if (input.kind === "grant") renderGrantPdf(pdf, writer, input, await brandArt(pdf, sources), bankLogos);
  else if (input.kind === "finance") financeSummary(pdf, writer, input, await brandArt(pdf, sources));
  if (input.kind === "application" && input.vipNumber) {
    for (const page of pdf.getPages()) writer.put(page, 25, page.getHeight() - 12, 560, `VIP Number: ${input.vipNumber}`, "VIP Number", 9);
  }
  if ((input.kind === "application" && !input.vipNumber) || (input.kind === "reservation" && !input.contract.vipNumber)) {
    for (const page of pdf.getPages()) writer.put(page, 365, 16, 220, "DRAFT - NOT FOR SIGNING", "Draft marker", 11, red, true);
  }
  pdf.setTitle(`AFHomes ${input.kind}`);
  if (input.kind === "grant") return { bytes: await pdf.save(), revision: GRANT_TEMPLATE_REVISION, label: "grant" };
  return { bytes: await pdf.save(), revision: key ? TEMPLATE_REVISIONS[key] : "Finance summary 2", label: key ?? "finance-summary" };
}
