import "server-only";
import { parseAaNumberReservation } from "@/modules/identity/issued-reservations";
import { cleanNumber, parseOldNumber, slotOf, type KnownPerson, type OldFacts } from "@/modules/history/entry";
import { isOldSale, rowRef, type OldInput, type OldKind, type OldRow } from "@/modules/history/types";
import { listAll } from "@/server/db";
import { loadPaymentSchemes, loadProducts } from "@/server/repositories/catalog";
import { loadCustomers } from "@/server/repositories/records";
import { loadAccreditations, loadMembers } from "@/server/repositories/sales-network";
import { today } from "@/server/services/common";

/** What is stored of a typed batch, and the facts its rows are checked against. */
export type StoredRow = {
  id: string; kind: OldKind; officialNumber: string; customerName: string; date: string; priceCentavos: string; totalPaidCentavos: string;
  payload: Record<string, unknown> | null; savedRecordId: string | null; enteredByUser: string | null; lastError: string | null;
  followUp: { stage: string; note: string; by: string; at: string }[] | null; batch: { id: string };
};
export const ROW = "id kind officialNumber customerName date priceCentavos totalPaidCentavos payload savedRecordId enteredByUser lastError followUp batch { id }";

export const loadRows = (batchId: string) => listAll<StoredRow>("historyBatchRows", ROW, { where: "{ batch: { id: { eq: $b } } }", orderBy: "[{ createdAt: ASC }, { id: ASC }]", variableDefinitions: "$b: UUID!", variables: { b: batchId } });

export const inputOf = (row: StoredRow) => (row.savedRecordId || !row.payload || !("person" in row.payload) ? null : row.payload as unknown as OldInput);
const savedId = (row: StoredRow) => (row.kind === "sale" ? String(row.payload?.customerId ?? "") : row.savedRecordId ?? "");

/** The records not saved yet, with every reference to a saved record of the batch replaced by the real one. */
export function unsavedRows(rows: readonly StoredRow[]): OldRow[] {
  const saved = new Map(rows.filter((row) => row.savedRecordId).map((row) => [rowRef(row.id), savedId(row)]));
  const real = (reference: string) => saved.get(reference) ?? reference;
  return rows.flatMap((row) => {
    const input = inputOf(row);
    if (!input) return [];
    // "Different person" may have been answered on the record that is saved by now.
    const other = rows.filter((item) => item.savedRecordId && (item.payload?.different as string[] | undefined)?.includes(rowRef(row.id))).map(savedId);
    const different = [...input.different.map(real), ...other];
    return [{ id: row.id, input: isOldSale(input) ? { ...input, different, customerId: real(input.customerId) } : { ...input, different, parentId: real(input.parentId) } }];
  });
}

export type LoadedFacts = Omit<OldFacts, "numbers" | "slots" | "members" | "accreditations" | "sellers" | "customers" | "contracts" | "receipts"> & {
  numbers: Map<string, "held" | "free">; slots: Map<string, string>; members: OldFacts["members"][number][]; accreditations: OldFacts["accreditations"][number][];
  sellers: KnownPerson[]; customers: KnownPerson[]; contracts: OldFacts["contracts"][number][]; receipts: OldFacts["receipts"][number][];
};

/** shortcut: reads whole tables once per request; add filters when a batch page becomes slow. */
export async function loadFacts(): Promise<LoadedFacts> {
  const [members, accreditations, customers, contracts, payments, aaNumbers, reservations, unmatched, igp, spends, products, schemes, closed] = await Promise.all([
    loadMembers(), loadAccreditations(), loadCustomers(),
    listAll<{ vipNumber: string | null; vipMonth: string | null; vipSequence: number | null; productCode: string; priceCentavos: string; customer: { id: string } }>("contracts", "vipNumber vipMonth vipSequence productCode priceCentavos customer { id }"),
    listAll<{ referenceNo: string | null; documentNo: string | null; paidDate: string; amountCentavos: string; status: string; customer: { id: string } }>("payments", "referenceNo documentNo paidDate amountCentavos status customer { id }"),
    listAll<{ aaNumber: string }>("accreditationNumbers", "aaNumber"),
    listAll<{ numberType: string; number: string; month: string; sequence: number; source: string | null }>("issuedNumberReservations", "numberType number month sequence source"),
    listAll<{ orNumber: string }>("unmatchedReceipts", "orNumber", { where: `{ status: { eq: "unmatched" } }` }),
    listAll<{ details: { receipts?: { documentNo: string | null }[] } | null }>("igpSales", "details"),
    listAll<{ verificationRef: string | null }>("resortSpends", "verificationRef"),
    loadProducts(), loadPaymentSchemes(), listAll<{ month: string }>("closedMonths", "month"),
  ]);
  const numbers = new Map<string, "held" | "free">();
  const slots = new Map<string, string>();
  const aa = [...aaNumbers, ...accreditations, ...members].map((row) => row.aaNumber);
  const held = [
    ...aa, ...contracts.map((row) => row.vipNumber), ...payments.flatMap((row) => [row.referenceNo, row.documentNo]), ...unmatched.map((row) => row.orNumber),
    ...igp.flatMap((row) => (row.details?.receipts ?? []).map((receipt) => receipt.documentNo)), ...spends.map((row) => row.verificationRef),
  ];
  for (const number of held) if (number?.trim()) numbers.set(cleanNumber(number), "held");
  for (const number of aa) {
    const parsed = number ? parseOldNumber("AA", number) ?? parseAaNumberReservation(number) : null;
    if (parsed) slots.set(slotOf(parsed), parsed.number);
  }
  for (const row of contracts) if (row.vipNumber && row.vipMonth && row.vipSequence) slots.set(slotOf({ numberType: "VIP", month: row.vipMonth, sequence: row.vipSequence }), cleanNumber(row.vipNumber));
  for (const row of reservations) {
    const number = cleanNumber(row.number);
    slots.set(slotOf(row as Parameters<typeof slotOf>[0]), number);
    // Only a number kept for old records may still be typed; any other reserved number was issued by the system.
    if (!numbers.has(number)) numbers.set(number, row.source === "paper" || row.source === "old-record" ? "free" : "held");
  }
  return {
    today: today(), closedMonths: new Set(closed.map((row) => row.month)), members, accreditations, products, schemes, numbers, slots,
    sellers: members.map((member) => ({ id: member.id, displayName: member.displayName, number: member.aaNumber ?? "", mobile: member.sellerProfile?.mobileNumber ?? "", email: member.sellerProfile?.email ?? "", birthDate: member.sellerProfile?.dateOfBirth ?? "", lastName: member.sellerProfile?.lastName ?? "" })),
    customers: customers.map((item) => ({ id: item.id, displayName: item.displayName, number: item.customerNumber ?? "", mobile: item.mobileNumber ?? "", email: item.email ?? "", birthDate: item.dateOfBirth ?? "", lastName: item.lastName ?? "", status: item.status })),
    contracts: contracts.map((row) => ({ customerId: row.customer.id, productCode: row.productCode, priceCentavos: Number(row.priceCentavos) })),
    receipts: payments.filter((row) => row.status === "verified").map((row) => ({ customerId: row.customer.id, date: row.paidDate, amountCentavos: Number(row.amountCentavos) })),
  };
}
