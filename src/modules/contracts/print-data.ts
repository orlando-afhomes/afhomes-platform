import type { Customer, SupplementaryHolder } from "@/modules/customers/types";
import { buildScheduleState, netVerifiedCentavos, outstandingBalanceCentavos, totalVerifiedCentavos } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import type { BenefitsSnapshot, Contract } from "./types";

const TIERS = {
  B1: { name: "Bronze", slug: "bronze" },
  S1: { name: "Silver", slug: "silver" },
  G1: { name: "Gold", slug: "gold" },
} as const;

export type TemplateKey = "application" | `${"reservation" | "grant"}-${"bronze" | "silver" | "gold"}`;
export type PrintContract = Pick<Contract, "productCode" | "status" | "classification" | "priceCentavos" | "schemeId" | "schemeLabel" | "schedule" | "vipNumber" | "createdAt" | "customerAccepted" | "validityYears" | "benefits"> & Partial<Pick<Contract, "schemeStatus" | "signedAgreementRecordedDate" | "requiredInitialCentavos" | "replacedByContractId" | "cancellation">>;
export type SaleContacts = {
  director?: string;
  seniorManager?: string;
  manager?: string;
  referrer?: string;
  referrerPhone?: string | null;
  referrerEmail?: string | null;
};

export function supportedPrintTier(code: string) {
  return Object.hasOwn(TIERS, code) ? TIERS[code as keyof typeof TIERS] : null;
}

export function templateKeyFor(kind: "reservation", contract: PrintContract): `reservation-${"bronze" | "silver" | "gold"}` | null {
  const tier = supportedPrintTier(contract.productCode);
  return tier ? `${kind}-${tier.slug}` : null;
}

/** Validate the saved terms that the Grant template can express. */
export function grantSnapshotBlockReason(contract: Pick<Contract, "validityYears" | "benefits">, tierName: string): string | null {
  if (!Number.isInteger(contract.validityYears) || contract.validityYears < 3) {
    return "The Grant validity snapshot is missing or cannot be expressed (need at least three years).";
  }
  const { benefits } = contract;
  if (!benefits) return "The contract has no benefits snapshot for the Grant.";
  const fields: Array<keyof BenefitsSnapshot> = [
    "vipDiscountPercent", "earningCycles", "lifetimePoints", "pointsPerCycle",
    "weekdayPointsPerCycle", "weekendPointsPerCycle", "minSpendPerCycleCentavos", "supplementaryHolders",
  ];
  if (fields.some((key) => !Number.isSafeInteger(benefits[key]) || benefits[key] < 0)) {
    return `The ${tierName} Grant benefits snapshot is incomplete.`;
  }
  if (benefits.earningCycles < 1) return "The Grant benefits snapshot needs at least one annual gift cycle.";
  if (benefits.lifetimePoints !== benefits.earningCycles * benefits.pointsPerCycle) {
    return "The Grant benefits snapshot does not match its annual Welcome Gift tranches.";
  }
  if (benefits.pointsPerCycle !== benefits.weekdayPointsPerCycle + benefits.weekendPointsPerCycle) {
    return "The Grant benefits snapshot weekday and weekend points do not add up to one annual tranche.";
  }
  if (benefits.supplementaryHolders > 1) return "Grant wording supports at most one supplementary cardholder.";
  if (benefits.vipDiscountPercent > 100) return "The Grant discount snapshot is above one hundred percent.";
  return null;
}

/**
 * The printed Grant says "Filipino". It is refused only for a customer clearly recorded as something else; a blank record and a second
 * citizenship next to Filipino print with a warning.
 */
export function grantCitizenship(customer: { citizenship?: string | null; citizenshipCodes?: string[] | null }): { block: boolean; text: string } | null {
  const codes = customer.citizenshipCodes ?? [];
  const text = customer.citizenship?.trim().toLowerCase() ?? "";
  const filipino = codes.length ? codes.includes("PH") : /filipin|philippine/.test(text);
  if (!codes.length && !text) return { block: false, text: "The customer's citizenship is blank. The Grant says Filipino, so check it first." };
  if (!filipino) return { block: true, text: "The Grant says the customer is Filipino, but the customer record says something else. Ask Legal for the right wording." };
  const second = codes.length > 1 || (!codes.length && /[;,/&]| and /.test(text));
  return second ? { block: false, text: "The customer has more than one citizenship. The Grant says Filipino only." } : null;
}

/** The first reason a Grant cannot print, or null when it is ready. */
export function grantPrintBlockReason(contract: PrintContract, payments: readonly Payment[]): string | null {
  if (contract.replacedByContractId) return "This contract has been replaced.";
  if (contract.status === "cancelled") return "This contract has been cancelled.";
  if (contract.cancellation?.status === "requested") return "A cancellation request is awaiting a decision.";
  const tier = supportedPrintTier(contract.productCode);
  if (!tier) return "There is no Grant for this card level.";
  if (contract.schemeStatus !== "configured") return "The payment plan is not approved and set up for printing.";
  if (!contract.vipNumber) return "The VIP Number has not been issued yet.";

  const { schedule, priceCentavos } = contract;
  if (!Number.isSafeInteger(priceCentavos) || priceCentavos <= 0) return "The contract price is missing or invalid.";
  if (!schedule.length) return "The payment schedule is missing.";
  if (schedule.some((line) => !Number.isSafeInteger(line.amountCentavos) || line.amountCentavos < 0)) return "The payment schedule contains an invalid amount.";
  if (schedule.reduce((sum, line) => sum + line.amountCentavos, 0) !== priceCentavos) return "The payment schedule does not match the contract price.";
  const reservation = schedule.reduce((sum, line) => sum + (line.purpose === "reservation" ? line.amountCentavos : 0), 0);
  // Use the same threshold as VIP Number issuance for plans without a reservation fee.
  const required = reservation || contract.requiredInitialCentavos;
  if (required == null || !Number.isSafeInteger(required) || required <= 0 || required > priceCentavos) {
    return "The required payment is missing or invalid.";
  }
  if (totalVerifiedCentavos(payments) < required) {
    return reservation > 0
      ? "Verified payments do not cover the full reservation fee after any refunds or reversals."
      : "Verified payments do not cover the required initial payment after any refunds or reversals.";
  }
  return grantSnapshotBlockReason(contract, tier.name);
}

export function canPrintGrant(contract: PrintContract, payments: readonly Payment[]): boolean {
  return grantPrintBlockReason(contract, payments) === null;
}

export function firstPaymentSummary(contract: PrintContract, payments: readonly Payment[], date: string) {
  const approved = payments.filter((payment) => netVerifiedCentavos(payment) > 0);
  const lines = buildScheduleState(contract, approved, date);
  const allocated = (purpose: "reservation" | "down_payment") =>
    contract.schedule.filter((item) => item.purpose === purpose).reduce(
      (sum, item) => sum + (lines.find((line) => line.seq === item.seq)?.allocatedCentavos ?? 0), 0,
    );
  return {
    approved,
    received: totalVerifiedCentavos(approved),
    balance: outstandingBalanceCentavos(contract, approved),
    reservationReceived: allocated("reservation"),
    downPaymentReceived: allocated("down_payment"),
  };
}

/** A receipt that may carry the name of the person who verified it. */
export type PrintPayment = Payment & { verifierName?: string | null };

/**
 * Who verified the Reservation Fee: the verifier of the earliest approved reservation receipt that is
 * still net-positive after any reversal. Empty when no reservation receipt is verified yet, so the
 * printed form never names someone who did not verify it.
 */
export function reservationVerifierName(payments: readonly PrintPayment[]): string {
  const verified = payments
    .filter((payment) => payment.purpose === "reservation" && netVerifiedCentavos(payment) > 0 && payment.verifierName?.trim())
    .sort((a, b) => (a.verifiedAt ?? "").localeCompare(b.verifiedAt ?? ""));
  return verified[0]?.verifierName?.trim() ?? "";
}

export type PrintCustomer = Pick<Customer, "displayName" | "firstName" | "middleName" | "lastName" | "noMiddleName" | "suffix" | "dateOfBirth" | "gender" | "citizenship" | "civilStatus" | "address" | "landline" | "mobileNumber" | "email" | "tinNumber" | "occupation" | "businessIndustry" | "employedPosition" | "officeAddress" | "supplementaryHolder" | "acquisitionChannel" | "customerNumber">;

/** The RA No. printed on the Reservation Agreement is the NNNN part of the customer ID `YYYY-NNNN` (owner decision, 2026-12-13). */
export function raNumberOf(customerNumber: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{4})$/.exec((customerNumber ?? "").trim());
  return match ? `RA No. ${match[2]}` : null;
}
type PrintHolder = Omit<PrintCustomer, "displayName" | "supplementaryHolder" | "acquisitionChannel"> & { displayName?: string };

export function printCustomerData(customer: PrintCustomer): PrintCustomer {
  const holder = (input: PrintHolder) => {
    const { firstName, middleName, lastName, noMiddleName, suffix, dateOfBirth, gender, citizenship, civilStatus, address, landline, mobileNumber, email, tinNumber, occupation, businessIndustry, employedPosition, officeAddress } = input;
    return { firstName, middleName, lastName, noMiddleName, suffix, dateOfBirth, gender, citizenship, civilStatus, address, landline, mobileNumber, email, tinNumber, occupation, businessIndustry, employedPosition, officeAddress };
  };
  const secondary = customer.supplementaryHolder;
  return {
    ...holder(customer), displayName: customer.displayName, acquisitionChannel: customer.acquisitionChannel, customerNumber: customer.customerNumber,
    supplementaryHolder: secondary ? {
      ...holder(secondary), firstName: secondary.firstName, lastName: secondary.lastName,
      middleName: secondary.middleName, suffix: secondary.suffix, gender: secondary.gender, dateOfBirth: secondary.dateOfBirth,
    } : secondary,
  };
}

export function printHolderName(holder: PrintHolder | SupplementaryHolder, surnameFirst = false) {
  const given = [holder.firstName, holder.noMiddleName ? null : holder.middleName, surnameFirst ? null : holder.lastName, holder.suffix].filter(Boolean).join(" ");
  if (surnameFirst && holder.lastName && given) return `${holder.lastName}, ${given}`;
  return given || holder.lastName || ("displayName" in holder ? holder.displayName ?? "" : "");
}

export function printHomeAddress(holder: PrintHolder) {
  const address = holder.address;
  return address ? [address.street, address.barangay, address.city, address.province, address.postalCode].filter(Boolean).join(", ") : "";
}

export type PrintDocumentInput =
  | { kind: "application"; customer: PrintCustomer; tierCode: string; priceCentavos: number; schemeLabel: string; vipNumber?: string | null; contacts: SaleContacts; date: string }
  | { kind: "reservation" | "grant"; contract: PrintContract; customer: PrintCustomer; contacts: SaleContacts; payments: readonly PrintPayment[]; date: string }
  | { kind: "finance"; contract: PrintContract; customerName: string; payments: readonly Payment[]; date: string };
