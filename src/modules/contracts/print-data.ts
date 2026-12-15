import type { Customer, SupplementaryHolder } from "@/modules/customers/types";
import { buildScheduleState, netVerifiedCentavos, outstandingBalanceCentavos, totalVerifiedCentavos } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import type { Contract } from "./types";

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

/** Contract and payment readiness shared by the Grant renderer and the print gate. */
export function grantPrintReady(contract: PrintContract, payments: readonly Payment[]): boolean {
  if (!supportedPrintTier(contract.productCode) || contract.schemeStatus !== "configured") return false;
  const { schedule, priceCentavos, requiredInitialCentavos: required } = contract;
  if (!schedule.length || !Number.isSafeInteger(priceCentavos) || priceCentavos <= 0) return false;
  if (schedule.some((line) => !Number.isSafeInteger(line.amountCentavos) || line.amountCentavos < 0)) return false;
  if (schedule.reduce((sum, line) => sum + line.amountCentavos, 0) !== priceCentavos) return false;
  if (required == null || !Number.isSafeInteger(required) || required <= 0 || required > priceCentavos) return false;
  if (schedule.some((line) => line.purpose === "full") && required !== priceCentavos) return false;
  return contract.status === "finalized" && Boolean(contract.vipNumber && contract.signedAgreementRecordedDate)
    && !contract.replacedByContractId && contract.cancellation?.status !== "requested"
    && totalVerifiedCentavos(payments) >= required;
}

export function canPrintGrant(contract: PrintContract, payments: readonly Payment[]): boolean {
  return grantPrintReady(contract, payments);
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
