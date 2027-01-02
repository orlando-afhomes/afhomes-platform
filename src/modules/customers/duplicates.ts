import { humanize } from "@/shared/lib/humanize";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";
import type { Customer } from "./types";

/** Customers with some of the same details (doc 04 sections 10 and 14). A warning only: never a block, never a merge, never on a name alone. */
export type DuplicateFields = Partial<Pick<Customer, "firstName" | "lastName" | "dateOfBirth" | "mobileNumber" | "email" | "governmentIdType" | "governmentIdNumber">>;
/** A saved customer, or what is typed so far (`customerId` then leaves the record itself out). */
export type DuplicateInput = { customerId?: string; fields?: DuplicateFields };
export type DuplicateMatch = { id: string; displayName: string; customerNumber: string | null; status: Customer["status"]; reasons: string[] };
export type DuplicateResult = { items: DuplicateMatch[]; more: number };

const LIMIT = 10;
const plain = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const code = (value: string | null | undefined) => (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const mobile = (value: string | null | undefined) => normalizePhilippineMobile(value ?? "");
const same = (left: string, right: string) => left !== "" && left === right;

function reasonsFor(a: DuplicateFields, b: DuplicateFields): string[] {
  const idTypes = [plain(a.governmentIdType), plain(b.governmentIdType)];
  return [
    same(mobile(a.mobileNumber), mobile(b.mobileNumber)) && "same mobile number",
    same(plain(a.email), plain(b.email)) && "same email",
    same(code(a.governmentIdNumber), code(b.governmentIdNumber)) && (idTypes.includes("") || idTypes[0] === idTypes[1]) && "same government ID",
    same(plain(a.firstName), plain(b.firstName)) && same(plain(a.lastName), plain(b.lastName)) && same(a.dateOfBirth ?? "", b.dateOfBirth ?? "") && "same name and birth date",
  ].filter((reason): reason is string => Boolean(reason));
}

/** Drafts and the customer itself are left out; rejected and inactive customers are shown with their status. */
export function findDuplicates(candidate: DuplicateFields, customers: readonly Customer[], selfId?: string): DuplicateResult {
  const found = customers.filter((item) => item.id !== selfId && item.status !== "draft")
    .map((item) => ({ id: item.id, displayName: item.displayName, customerNumber: item.customerNumber ?? null, status: item.status, reasons: reasonsFor(candidate, item) }))
    .filter((item) => item.reasons.length)
    .sort((a, b) => b.reasons.length - a.reasons.length || a.displayName.localeCompare(b.displayName));
  return { items: found.slice(0, LIMIT), more: Math.max(0, found.length - LIMIT) };
}

export function duplicateText({ items, more }: DuplicateResult): string | undefined {
  if (!items.length) return undefined;
  const shown = items.slice(0, 3).map((item) => `${item.displayName} (${[item.customerNumber, humanize(item.status)].filter(Boolean).join(", ")}): ${item.reasons.join(", ")}`);
  const rest = items.length - shown.length + more;
  return `Possible duplicate customer. ${shown.join(". ")}.${rest ? ` ${rest} more.` : ""}`;
}
