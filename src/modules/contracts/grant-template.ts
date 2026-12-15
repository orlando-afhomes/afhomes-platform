import type { BenefitsSnapshot, Contract, ScheduleItem } from "./types";
import type { PrintCustomer } from "./print-data";
import { printHolderName, printHomeAddress } from "./print-data";

type GrantContract = Pick<Contract, "productCode" | "validityYears" | "benefits" | "schedule" | "priceCentavos" | "vipNumber">;
import { GRANT_DOCUMENT_REFERENCES, GRANT_SUPPLEMENTARY_REGISTRATION, GRANT_TEXT_BLOCKS, type GrantTextStyle } from "./grant-wording";

/** Staff-facing label/revision for the one generated Grant layout. Legal document references remain per tier below. */
export const GRANT_TEMPLATE_REVISION = "VIP Grant · dynamic contract template";

export type GrantParagraph = { style: GrantTextStyle; text: string; indent: number };
export type GrantSignature = {
  cardholderName: string;
  supplementaryEnabled: boolean;
  supplementaryName: string;
  designationTitle: string;
};
export type GrantAnnexRow = { label: string; amountCentavos: number; dateText: string };
export type GrantAnnex = {
  cardName: string;
  reservationFeeCentavos: number | null;
  remainingBalanceCentavos: number;
  totalPriceCentavos: number;
  rows: GrantAnnexRow[];
};
export type GrantTemplate = {
  vipNumber: string;
  tierCode: string;
  paragraphs: GrantParagraph[];
  signature: GrantSignature;
  annex: GrantAnnex;
  documentReference?: string;
};

const TIERS: Record<string, { name: string; upper: string }> = {
  B1: { name: "Bronze", upper: "BRONZE" },
  S1: { name: "Silver", upper: "SILVER" },
  G1: { name: "Gold", upper: "GOLD" },
};

const ONES = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN"];
const TENS = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];

/** Uppercase English words for a non-negative whole number, up to billions. */
export function grantNumberWords(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("The Grant number in words needs a whole non-negative number.");
  if (value === 0) return "ZERO";
  const belowHundred = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`);
  const belowThousand = (n: number) => {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    return [hundreds ? `${ONES[hundreds]} HUNDRED` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
  };
  const words: string[] = [];
  for (const [scale, label] of [[1_000_000_000, "BILLION"], [1_000_000, "MILLION"], [1_000, "THOUSAND"]] as const) {
    const group = Math.floor(value / scale) % 1000;
    if (group) words.push(`${belowThousand(group)} ${label}`);
  }
  const rest = value % 1000;
  if (rest) words.push(belowThousand(rest));
  return words.join(" ");
}

/** Exact pesos-and-centavos figure with thousands separators, without a currency prefix. */
export function grantPesoFigure(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new Error("The Grant money amount is not a valid centavo value.");
  const whole = Math.floor(centavos / 100);
  const fraction = String(centavos % 100).padStart(2, "0");
  return `${whole.toLocaleString("en-US")}.${fraction}`;
}

function grantAmountWords(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new Error("The Grant amount in words needs a valid centavo value.");
  const whole = `${grantNumberWords(Math.floor(centavos / 100))} PESOS`;
  const fraction = centavos % 100;
  return fraction ? `${whole} AND ${grantNumberWords(fraction)} CENTAVOS` : whole;
}

function grantDisplayDate(date: string | null | undefined): string {
  return date ? date.replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$2/$3/$1") : "";
}

function grantScheduleLabel(line: ScheduleItem): string {
  if (line.purpose === "reservation") return "Reservation Fee";
  if (line.purpose === "down_payment") return "Down Payment";
  if (line.purpose === "full") return line.label === "Full payment" ? "Full Payment" : line.label;
  return line.label;
}

function validateSnapshot(contract: GrantContract, tier: { name: string }): BenefitsSnapshot {
  if (!Number.isInteger(contract.validityYears) || contract.validityYears < 3) {
    throw new Error("The Grant validity snapshot is missing or cannot be expressed (need at least three years).");
  }
  const benefits = contract.benefits;
  if (!benefits) throw new Error("The finalized contract has no benefits snapshot for the Grant.");
  const fields: Array<keyof BenefitsSnapshot> = [
    "vipDiscountPercent", "earningCycles", "lifetimePoints", "pointsPerCycle",
    "weekdayPointsPerCycle", "weekendPointsPerCycle", "minSpendPerCycleCentavos", "supplementaryHolders",
  ];
  if (fields.some((key) => !Number.isSafeInteger(benefits[key]) || benefits[key] < 0)) {
    throw new Error(`The ${tier.name} Grant benefits snapshot is incomplete.`);
  }
  if (benefits.earningCycles < 1) throw new Error("The Grant benefits snapshot needs at least one annual gift cycle.");
  if (benefits.lifetimePoints !== benefits.earningCycles * benefits.pointsPerCycle) {
    throw new Error("The Grant benefits snapshot does not match its annual Welcome Gift tranches.");
  }
  if (benefits.pointsPerCycle !== benefits.weekdayPointsPerCycle + benefits.weekendPointsPerCycle) {
    throw new Error("The Grant benefits snapshot weekday and weekend points do not add up to one annual tranche.");
  }
  if (benefits.supplementaryHolders > 1) throw new Error("Grant wording supports at most one supplementary cardholder.");
  if (benefits.vipDiscountPercent > 100) throw new Error("The Grant discount snapshot is above one hundred percent.");
  return benefits;
}

function validateSchedule(contract: GrantContract) {
  if (!contract.schedule.length) throw new Error("The Grant needs a finalized payment schedule.");
  let total = 0;
  for (const line of contract.schedule) {
    if (!Number.isSafeInteger(line.amountCentavos) || line.amountCentavos < 0) throw new Error("The Grant payment schedule contains an invalid amount.");
    total += line.amountCentavos;
  }
  if (total !== contract.priceCentavos) throw new Error("The Grant payment schedule does not add up to the contract price.");
}

function replaceTokens(text: string, tokens: Record<string, string>): string {
  return text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key: string) => {
    const value = tokens[key];
    if (value === undefined) throw new Error(`The Grant wording token ${key} has no value.`);
    return value;
  });
}

export function buildGrantTemplate(contract: GrantContract, customer: PrintCustomer): GrantTemplate {
  const tier = TIERS[contract.productCode];
  if (!tier) throw new Error(`No Grant wording exists for card level ${contract.productCode}.`);
  const benefits = validateSnapshot(contract, tier);
  validateSchedule(contract);
  const price = contract.priceCentavos;
  if (!Number.isSafeInteger(price) || price <= 0) throw new Error("The Grant needs a positive contract price.");
  const validityYears = contract.validityYears;
  const baseYears = validityYears - 2;
  const tierCard = `${tier.upper} VIP PRIVILEGE CARD`;
  const reservation = contract.schedule.reduce((sum, line) => sum + (line.purpose === "reservation" ? line.amountCentavos : 0), 0);
  const reservationClause = reservation > 0
    ? `The non-refundable reservation fee of ${grantAmountWords(reservation)} (Php ${grantPesoFigure(reservation)}) forms part of the total purchase price.`
    : "";
  const priceClause = `The total purchase price is ${grantAmountWords(price)} (Php ${grantPesoFigure(price)}). The Primary Cardholder shall pay this amount in accordance with Annex A — Schedule of Payments, which forms part of this Agreement. No interest shall be charged.`;
  const tokens: Record<string, string> = {
    primaryName: printHolderName(customer),
    primaryAddress: printHomeAddress(customer),
    tierCard,
    tierCardholders: `${tier.upper} VIP Privilege Cardholders`,
    discount: `${grantNumberWords(benefits.vipDiscountPercent)} PERCENT (${benefits.vipDiscountPercent}%)`,
    validityYears: `${grantNumberWords(validityYears)} (${validityYears}) YEARS`,
    baseYearsLower: `${grantNumberWords(baseYears).toLowerCase()} (${baseYears})`,
    cardholderRegistration: benefits.supplementaryHolders > 0 ? GRANT_SUPPLEMENTARY_REGISTRATION : "One (1) Primary Cardholder registration;",
    lifetimePoints: benefits.lifetimePoints.toLocaleString("en-US"),
    cyclesLower: `${grantNumberWords(benefits.earningCycles).toLowerCase()} (${benefits.earningCycles})`,
    pointsPerCycle: benefits.pointsPerCycle.toLocaleString("en-US"),
    weekdayPoints: benefits.weekdayPointsPerCycle.toLocaleString("en-US"),
    weekendPoints: benefits.weekendPointsPerCycle.toLocaleString("en-US"),
    succeedingAnniversaries: String(benefits.earningCycles - 1),
    finalCycleYear: String(benefits.earningCycles),
    minSpendAmount: `${grantAmountWords(benefits.minSpendPerCycleCentavos)} (₱${grantPesoFigure(benefits.minSpendPerCycleCentavos)})`,
    priceFigure: grantPesoFigure(price),
    reservationClause,
    priceClause,
  };
  const paragraphs: GrantParagraph[] = GRANT_TEXT_BLOCKS.map((block) => ({
    style: block.style,
    indent: block.indent,
    text: replaceTokens(block.text, tokens),
  })).filter((block) => block.text.trim().length > 0);
  const supplementaryEnabled = benefits.supplementaryHolders > 0;
  const signature: GrantSignature = {
    cardholderName: printHolderName(customer),
    supplementaryEnabled,
    supplementaryName: customer.supplementaryHolder ? printHolderName(customer.supplementaryHolder) : "Not designated",
    designationTitle: `Supplementary Cardholder Designation (${tier.name} Tier):`,
  };
  const rows = contract.schedule.map((line) => ({
    label: grantScheduleLabel(line),
    amountCentavos: line.amountCentavos,
    dateText: grantDisplayDate(line.dueDate),
  }));
  const annex: GrantAnnex = {
    cardName: `VIP ${tier.name} Privilege Card`,
    reservationFeeCentavos: reservation || null,
    remainingBalanceCentavos: price - reservation,
    totalPriceCentavos: price,
    rows,
  };
  return { vipNumber: contract.vipNumber ?? "", tierCode: contract.productCode, paragraphs, signature, annex, documentReference: GRANT_DOCUMENT_REFERENCES[contract.productCode] };
}
