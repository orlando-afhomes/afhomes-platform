/**
 * Rules for typing old sellers and VIP sales into the system (owner decisions 2026-12-13 and 2026-12-14). Old numbers keep their exact
 * value, old sales make no commission, and every receipt is listed. Pure rules only; the server loads the facts.
 */
import type { AccreditationRecord } from "@/modules/accreditation/types";
import type { ScheduleItem } from "@/modules/contracts/types";
import { buildSchedule, paymentCodeOf } from "@/modules/contracts/rules";
import { CUSTOMER_ID_PATTERN } from "@/modules/customers/customer-number";
import { PAYMENT_METHODS, PAYMENT_PURPOSES } from "@/modules/finance/types";
import { parseAaNumberReservation, parseVipNumberReservation, type IssuedNumberReservation } from "@/modules/identity/issued-reservations";
import { computeValidityEnd, vipNumberIssueDate } from "@/modules/membership/rules";
import type { OrgMember } from "@/modules/organization/types";
import { evaluateSaleParties } from "@/modules/sales/accreditation-standing";
import { calculateApprovedExpiry } from "@/modules/sales-network/accredited-seller";
import { validateSalesParent } from "@/modules/sales-network/genealogy";
import type { PaymentScheme, VipProduct } from "@/modules/vip/types";
import { addYearsToDate, parseManilaDateOnly } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import { isValidPhilippineMobile, normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";
import { historySaleErrors, sumCentavos } from "./batch";
import { normalizeName } from "./matching";
import { isOldSale, METHOD_UNKNOWN, rowOf, rowRef, type OldAsk, type OldCheck, type OldInput, type OldMatch, type OldOfficial, type OldPerson, type OldRow, type OldSale, type OldSeller, type OldTotals } from "./types";

export const HISTORY_START = "2025-01-01";
export const MOST_ROWS = 50;
export const MOST_RECEIPTS = 60;
/** From this month receipts also count in the leader payroll. */
const PAYROLL_START = "2027-01";
const LAST_SEQUENCE = 99_999;

export type KnownPerson = { id: string; displayName: string; number: string; mobile: string; email: string; birthDate: string; lastName: string; status?: string };

/** What the system already holds, read once for a whole batch. */
export type OldFacts = {
  today: string;
  /** YYYY-MM. */
  closedMonths: ReadonlySet<string>;
  members: readonly OrgMember[];
  accreditations: readonly AccreditationRecord[];
  sellers: readonly KnownPerson[];
  customers: readonly KnownPerson[];
  contracts: readonly { customerId: string; productCode: string; priceCentavos: number }[];
  receipts: readonly { customerId: string; date: string; amountCentavos: number }[];
  /** Every number on record in capitals. "free" is kept for an old record and no record holds it now. */
  numbers: ReadonlyMap<string, "held" | "free">;
  /** The number that holds a sequence, by `slotOf`. */
  slots: ReadonlyMap<string, string>;
  products: readonly VipProduct[];
  schemes: readonly PaymentScheme[];
};

export const slotOf = (item: Pick<IssuedNumberReservation, "numberType" | "month" | "sequence">) => `${item.numberType}:${item.month}:${item.sequence}`;
export const cleanNumber = (value: string) => value.trim().toUpperCase();
const real = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Boolean(parseManilaDateOnly(date));
const yymm = (date: string) => date.slice(2, 4) + date.slice(5, 7);
export const personName = (person: OldPerson) => [person.firstName, person.middleName, person.lastName, person.suffix].map((part) => part.trim()).filter(Boolean).join(" ");

/** AAI and AAO numbers, and the older AI form. */
export function parseOldAaNumber(value: string): IssuedNumberReservation | null {
  const found = parseAaNumberReservation(value);
  if (found) return found;
  const number = cleanNumber(value);
  const match = /^AI(\d{2}(?:0[1-9]|1[0-2]))(\d{4})$/.exec(number);
  return match && Number(match[2]) > 0 ? { numberType: "AA", number, month: match[1], sequence: Number(match[2]) } : null;
}

export const parseOldNumber = (type: "AA" | "VIP", value: string) => (type === "AA" ? parseOldAaNumber(value) : parseVipNumberReservation(value));

/** The number that stops the same record from being typed in two batches; null until it can be read. */
export const openKeyOf = (input: OldInput): string | null => {
  const number = isOldSale(input) ? parseVipNumberReservation(input.vipNumber)?.number : parseOldAaNumber(input.aaNumber)?.number;
  return number ? `${isOldSale(input) ? "sale" : "accreditation"}:${number}` : null;
};

// ---------------------------------------------------------------- same people

const nameKey = (name: string) => normalizeName(name).split(" ").filter(Boolean).sort().join(" ");
const mobileKey = (mobile: string) => (isValidPhilippineMobile(mobile) ? normalizePhilippineMobile(mobile) : "");

/** A look-alike in the same batch needs one answer, given on either of the two records. */
const answered = (row: OldRow, rows: readonly OldRow[], id: string) => row.input.different.includes(id)
  || Boolean(rows.find((item) => item.id === rowOf(id))?.input.different.includes(rowRef(row.id)));

/** People who may be the same as the one typed. Staff decide; nothing is chosen for them. */
export function findMatches(person: OldPerson, known: readonly KnownPerson[]): Omit<OldMatch, "answered">[] {
  const name = nameKey(personName(person));
  const mobile = mobileKey(person.mobile);
  const email = person.email.trim().toLowerCase();
  const last = normalizeName(person.lastName);
  return known.flatMap((item) => {
    const fields = [
      name && nameKey(item.displayName) === name ? "name" : "",
      mobile && mobileKey(item.mobile) === mobile ? "mobile number" : "",
      email && item.email.trim().toLowerCase() === email ? "email" : "",
      person.birthDate && last && item.birthDate === person.birthDate && normalizeName(item.lastName) === last ? "birth date and last name" : "",
    ].filter(Boolean);
    return fields.length ? [{ id: item.id, name: item.displayName, number: item.number, fields }] : [];
  });
}

const personOf = (row: OldRow): KnownPerson => {
  const { person } = row.input;
  return { id: rowRef(row.id), displayName: personName(person), number: cleanNumber(isOldSale(row.input) ? row.input.vipNumber : row.input.aaNumber), mobile: person.mobile, email: person.email, birthDate: person.birthDate, lastName: person.lastName };
};

function personErrors({ firstName, lastName, mobile, email, birthDate }: OldPerson, today: string): string[] {
  return [
    !firstName.trim() || !lastName.trim() ? "Enter the first and last name." : "",
    mobile.trim() && !isValidPhilippineMobile(mobile) ? "Enter a mobile number that starts with 09, or leave it empty." : "",
    email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "Enter a correct email, or leave it empty." : "",
    birthDate && (!real(birthDate) || birthDate >= today) ? "Check the birth date." : "",
  ].filter(Boolean);
}

// ---------------------------------------------------------------- numbers

const ask = (answers: { confirmed: string[] }, key: string, text: string, answer: string): OldAsk => ({ key, text, answer, confirmed: answers.confirmed.includes(key) });

/** Problems of an old number: already used, typed twice, or a sequence that two numbers share. */
function numberProblems(parsed: IssuedNumberReservation, date: string, others: readonly string[], facts: OldFacts) {
  const errors: string[] = [];
  const { number, month, sequence } = parsed;
  if (facts.numbers.get(number) === "held") errors.push(`${number} is already in the system.`);
  if (others.includes(number)) errors.push(`${number} is typed more than once in this batch.`);
  const current = yymm(facts.today);
  if (month > current) errors.push(`${number} is for a month that has not started.`);
  if (month === current && sequence >= LAST_SEQUENCE) errors.push(`${number} uses the last sequence, so no new number could be given this month.`);
  const holder = facts.slots.get(slotOf(parsed)) ?? others.find((other) => {
    const item = parseOldNumber(parsed.numberType as "AA" | "VIP", other);
    return item && slotOf(item) === slotOf(parsed) && other !== number;
  });
  return { errors, holder: holder && holder !== number ? holder : null, current: month === current, far: real(date) && yymm(date) !== month };
}

// ---------------------------------------------------------------- sellers

const aaNumbersOf = (input: OldInput): string[] => (isOldSale(input) ? [] : [input.aaNumber, ...input.previous.map((item) => item.number)].map(cleanNumber).filter(Boolean));

/** The upline as the rules read it: a saved member, or another seller of this batch. */
function parentOf(parentId: string, rows: readonly OldRow[], facts: OldFacts): { parent: OrgMember | null; inBatch: boolean } {
  const rowId = rowOf(parentId);
  const sibling = rowId ? rows.find((row) => row.id === rowId)?.input : undefined;
  if (sibling && !isOldSale(sibling) && sibling.designation) {
    return { parent: { id: parentId, displayName: personName(sibling.person), designation: sibling.designation, branchId: "", parentId: null, status: "active" }, inBatch: true };
  }
  return { parent: facts.members.find((member) => member.id === parentId) ?? null, inBatch: false };
}

function checkSeller(row: OldRow, input: OldSeller, rows: readonly OldRow[], facts: OldFacts): OldCheck {
  const { today } = facts;
  const errors: string[] = [];
  const warnings: string[] = [];
  const asks: OldAsk[] = [];
  const existing = input.memberId ? facts.members.find((member) => member.id === input.memberId) : null;
  if (input.memberId) {
    const current = facts.accreditations.find((item) => item.memberId === input.memberId);
    if (!existing) errors.push("The chosen person is no longer in the system.");
    else if (current) errors.push(`This seller already has accreditation${current.aaNumber ? ` ${current.aaNumber}` : ""}. Correct that record instead.`);
    else if (existing.designation !== input.designation) errors.push("The position is different from the one on record.");
  } else {
    errors.push(...personErrors(input.person, today));
  }
  if (!input.designation) errors.push("Choose the position.");
  else if (!existing) {
    const { parent, inBatch } = parentOf(input.parentId, rows, facts);
    const result = validateSalesParent(input.designation, input.designation === "SVD" && !input.parentId ? null : parent, facts.members, undefined, facts.accreditations);
    if (!result.ok && result.code !== "INELIGIBLE_PARENT") errors.push(result.message);
    else if (!result.ok && !inBatch) warnings.push("The upline is not active or accredited now. Check that this was the upline.");
    if (rowOf(input.parentId) === row.id) errors.push("A seller cannot be their own upline.");
  }

  const others = rows.filter((item) => item.id !== row.id).flatMap((item) => aaNumbersOf(item.input));
  const own = aaNumbersOf(input);
  const check = (number: string, date: string, label: string) => {
    const parsed = parseOldAaNumber(number);
    if (!parsed) {
      errors.push(`${label} "${number.trim()}" is not a correct AA Number.`);
      return;
    }
    const prefix = parsed.number.slice(0, 3);
    if (prefix === "AAO" ? input.designation !== "OST" : input.designation === "OST") errors.push(`${parsed.number} does not fit the position ${input.designation || "chosen"}.`);
    const rest = [...own];
    rest.splice(rest.indexOf(parsed.number), 1);
    const found = numberProblems(parsed, date, [...others, ...rest], facts);
    errors.push(...found.errors);
    if (found.holder) warnings.push(`${parsed.number} has the same sequence as ${found.holder}. Both are kept and neither is given again.`);
    if (found.far) warnings.push(`The month in ${parsed.number} is not the month of its date.`);
    if (found.current) asks.push(ask(input, "month", `${parsed.number} is from this month. New AA Numbers will skip it.`, "The number is right"));
  };
  check(input.aaNumber, input.startDate, "AA Number");
  if (!real(input.startDate) || input.startDate < HISTORY_START || input.startDate > today) errors.push("The accreditation date must be from January 1, 2025 to today.");
  const computed = real(input.startDate) ? calculateApprovedExpiry(input.startDate) : null;
  if (!real(input.validUntil) || input.validUntil <= input.startDate) errors.push("Enter the Valid Until date.");
  else if (computed && computed !== input.validUntil) warnings.push(`Valid Until on paper differs from the computed ${formatDate(computed)}. The paper date is kept.`);
  for (const item of input.previous) {
    check(item.number, item.date, "Previous AA Number");
    if (!real(item.date) || !real(item.replacedOn) || item.replacedOn < item.date || item.date >= input.startDate) errors.push(`Check the dates of the previous number ${cleanNumber(item.number)}.`);
  }
  if (input.endedOn) {
    if (!real(input.endedOn) || input.endedOn < input.startDate || input.endedOn > today) errors.push("The Ended On date must be from the accreditation date to today.");
    if (!input.endReason.trim()) errors.push("Write why the accreditation ended.");
  }
  const matches = existing ? [] : findMatches(input.person, [...facts.sellers, ...rows.filter((item) => item.id !== row.id).map(personOf)])
    .map((item) => ({ ...item, answered: answered(row, rows, item.id) }));
  for (const match of matches) if (match.answered && match.fields.includes("email")) errors.push(`This email belongs to ${match.name}. Two sellers cannot share one email.`);
  return { errors: unique(errors), warnings: unique(warnings), matches, asks: uniqueAsks(asks) };
}

// ---------------------------------------------------------------- VIP sales

/** The payment lines of an old contract. They always add up to the signed price, and no due date is made up. */
export function oldSchedule(input: Pick<OldSale, "priceCentavos" | "reservationCentavos" | "downCentavos" | "months" | "classification" | "schemeId" | "productCode" | "dueDates">, facts: Pick<OldFacts, "products" | "schemes">): { schedule: ScheduleItem[]; requiredInitialCentavos: number; error?: string } {
  const { priceCentavos: price, reservationCentavos: reservation, downCentavos: down, months } = input;
  const fail = (error: string) => ({ schedule: [], requiredInitialCentavos: 0, error });
  if (![price, reservation, down].every((amount) => Number.isSafeInteger(amount) && amount >= 0) || !Number.isInteger(months) || months < 0 || months > 60) return fail("Check the price and the payment amounts.");
  const withDates = (lines: ScheduleItem[]) => lines.map((line) => ({ ...line, dueDate: real(input.dueDates[String(line.seq)] ?? "") ? input.dueDates[String(line.seq)] : null }));
  const lines: ScheduleItem[] = [];
  const add = (label: string, purpose: ScheduleItem["purpose"], amountCentavos: number) => lines.push({ seq: lines.length + 1, label, purpose, amountCentavos, dueDate: null });
  if (reservation) add("Reservation fee", "reservation", reservation);
  const rest = price - reservation - down;
  if (months === 0) {
    if (down) return fail("A cash sale has no down payment.");
    if (rest <= 0) return fail("The reservation fee must be less than the price.");
    add(reservation ? "Balance" : "Full payment", "full", rest);
    return { schedule: withDates(lines), requiredInitialCentavos: price };
  }
  if (down) add("Down payment", "down_payment", down);
  if (rest < months) return fail("The reservation fee and down payment must be less than the price.");
  const each = Math.floor(rest / months);
  for (let index = 1; index <= months; index += 1) add(`MA${index}`, "installment", index === months ? rest - each * (months - 1) : each);
  const built = lines.slice(0, reservation ? 2 : 1).reduce((sum, line) => sum + line.amountCentavos, 0);
  // The same terms as today's plan use the plan's own lines.
  const product = facts.products.find((item) => item.code === input.productCode);
  const scheme = facts.schemes.find((item) => item.id === input.schemeId);
  const plan = input.classification === "S" && product && scheme ? buildSchedule(product, scheme) : null;
  const same = plan && !plan.errors.length && plan.priceCentavos === price && plan.schedule.length === lines.length;
  return same ? { schedule: withDates(plan.schedule), requiredInitialCentavos: plan.requiredInitialCentavos ?? built } : { schedule: withDates(lines), requiredInitialCentavos: built };
}

export const paidOf = (input: OldSale) => input.receipts.reduce((sum, item) => sum + (Number.isSafeInteger(item.amountCentavos) ? item.amountCentavos : 0), 0);

/** The day the receipts reached the whole price; null while there is a balance. */
export function settledOn(input: OldSale): string | null {
  let sum = 0;
  for (const receipt of [...input.receipts].sort((a, b) => a.date.localeCompare(b.date))) {
    sum += receipt.amountCentavos;
    if (sum >= input.priceCentavos && input.priceCentavos > 0) return receipt.date;
  }
  return null;
}

/** The due dates of the gift years that have passed: on first use, or two years after the claim, then every year. */
export function dueGifts(input: Pick<OldSale, "padDate" | "claimDate" | "productCode">, products: readonly VipProduct[], today: string): string[] {
  const product = products.find((item) => item.code === input.productCode);
  const start = input.padDate || (real(input.claimDate) ? addYearsToDate(input.claimDate, 2) : null);
  if (!product || !start || !real(start)) return [];
  return Array.from({ length: product.earningCycles }, (_, index) => addYearsToDate(start, index)!).filter((date) => date <= today);
}

/** Level, payment code and S/N as the number itself says; null for an older layout. */
function readVipNumber(number: string) {
  return vipNumberIssueDate(number) ? { level: number.slice(11, 13), code: number.slice(13, 16), classification: number.slice(16) } : null;
}

function checkSale(row: OldRow, input: OldSale, rows: readonly OldRow[], facts: OldFacts): OldCheck {
  const { today } = facts;
  const errors: string[] = [];
  const warnings: string[] = [];
  const asks: OldAsk[] = [];
  const others = rows.filter((item) => item.id !== row.id);
  const sales = others.map((item) => item.input).filter(isOldSale);

  const sameAs = rowOf(input.customerId);
  if (sameAs) {
    const target = others.find((item) => item.id === sameAs)?.input;
    if (!target || !isOldSale(target)) errors.push("The record of the same customer is no longer in this batch.");
    else if (rowOf(target.customerId)) errors.push("Choose the first record of this customer, where the name is typed.");
  } else if (input.customerId) {
    const customer = facts.customers.find((item) => item.id === input.customerId);
    if (!customer) errors.push("The chosen customer is no longer in the system.");
    else if (customer.status !== "approved" && customer.status !== "active_member") errors.push("The chosen customer is not approved yet. Finish that customer record first.");
  } else {
    errors.push(...personErrors(input.person, today));
    const number = input.customerNumber.trim();
    if (number && !CUSTOMER_ID_PATTERN.test(number)) errors.push("The Customer ID must look like 2025-0001, or leave it empty.");
    else if (number && (facts.customers.some((item) => item.number === number) || sales.some((item) => !item.customerId && item.customerNumber.trim() === number))) errors.push(`Customer ID ${number} is already used.`);
  }

  const product = facts.products.find((item) => item.code === input.productCode);
  const scheme = facts.schemes.find((item) => item.id === input.schemeId);
  if (!product) errors.push("Choose the card level.");
  if (!scheme) errors.push("Choose the payment plan.");
  const parsed = parseVipNumberReservation(input.vipNumber);
  if (!parsed) errors.push("Enter the VIP Number exactly as on the card.");
  else {
    const found = numberProblems(parsed, "", others.flatMap((item) => (isOldSale(item.input) ? [cleanNumber(item.input.vipNumber)] : [])), facts);
    errors.push(...found.errors);
    if (found.holder) asks.push(ask(input, "sequence", `${parsed.number} has the same sequence as ${found.holder}. It may be a typing mistake.`, "This is a different card"));
    if (found.current) asks.push(ask(input, "month", `${parsed.number} is from this month. The next new VIP Number will start after it.`, "The number is right"));
    const read = readVipNumber(parsed.number);
    const issued = `20${parsed.number.slice(0, 2)}-${parsed.number.slice(2, 4)}-${parsed.number.slice(4, 6)}`;
    if (!real(issued)) errors.push("The date inside the VIP Number is not a real date.");
    else if (issued > today) errors.push("The date inside the VIP Number has not happened yet.");
    else if (real(input.contractDate) && Math.abs(Date.parse(issued) - Date.parse(input.contractDate)) > 45 * 86_400_000) warnings.push(`The VIP Number says ${formatDate(issued)}, far from the contract date.`);
    if (!read) warnings.push("This VIP Number has an older form, so its card level and payment plan are not compared.");
    else {
      if (product && read.level !== product.code) errors.push(`The VIP Number says card level ${read.level}.`);
      if (read.classification !== input.classification) errors.push(`The VIP Number says ${read.classification === "S" ? "Standard" : "Non-Standard"}.`);
      if (product && scheme && input.classification === "S" && paymentCodeOf(scheme, product.code) !== read.code) errors.push(`The VIP Number says ${read.code}. Choose the payment plan with that code.`);
    }
  }

  errors.push(...historySaleErrors({ priceCentavos: input.priceCentavos, totalPaidCentavos: paidOf(input), date: input.contractDate }));
  if (!real(input.contractDate)) errors.push("Enter the contract date.");
  else if (input.contractDate > today) errors.push("The contract date has not happened yet.");
  const terms = oldSchedule(input, facts);
  if (terms.error) errors.push(terms.error);
  if (!Number.isInteger(input.validityYears) || input.validityYears < 1 || input.validityYears > 50) errors.push("Enter the years the card is valid.");

  if (!facts.members.some((member) => member.id === input.sellerId)) errors.push("Choose the seller. Save old sellers first.");
  if (input.referrerId && !facts.members.some((member) => member.id === input.referrerId)) errors.push("The referrer is no longer in the system.");
  if (real(input.contractDate)) {
    const standing = evaluateSaleParties([{ role: "seller", memberId: input.sellerId }, { role: "referrer", memberId: input.referrerId || null }], facts.accreditations, input.contractDate);
    for (const party of [...standing.blocked, ...standing.reminders]) warnings.push(`The ${party.role} was not accredited on the contract date. Check that the name is right.`);
  }

  // Receipts
  if (input.receipts.length > MOST_RECEIPTS) errors.push(`One sale can have at most ${MOST_RECEIPTS} receipts.`);
  const used = new Set(sales.flatMap((item) => item.receipts.map((receipt) => cleanNumber(receipt.number))));
  input.receipts.forEach((receipt, index) => {
    const label = `Receipt ${index + 1}`;
    const number = cleanNumber(receipt.number);
    if (!Number.isSafeInteger(receipt.amountCentavos) || receipt.amountCentavos <= 0) errors.push(`${label}: enter the amount.`);
    if (!real(receipt.date) || receipt.date < HISTORY_START || receipt.date > today) errors.push(`${label}: the date must be from January 1, 2025 to today.`);
    else if (facts.closedMonths.has(receipt.date.slice(0, 7))) errors.push(`${label}: ${formatDate(`${receipt.date.slice(0, 7)}-01`).replace(/ \d+,/, "")} is already closed. This old record cannot be added to it.`);
    if (!(PAYMENT_METHODS as readonly string[]).includes(receipt.method) && receipt.method !== METHOD_UNKNOWN) errors.push(`${label}: choose how it was paid.`);
    if (!PAYMENT_PURPOSES.includes(receipt.purpose)) errors.push(`${label}: choose what it paid.`);
    if (receipt.noNumber) {
      if (number) errors.push(`${label}: remove the number, or untick "No number on record".`);
      return;
    }
    if (!number) errors.push(`${label}: enter the receipt number, or tick "No number on record".`);
    else if (facts.numbers.get(number) === "held" || used.has(number)) errors.push(`${label}: the number ${number} is already used.`);
    used.add(number);
  });
  if (input.receipts.some((item) => item.noNumber) && !input.receiptNote.trim()) errors.push("Write why some receipts have no number.");
  const payroll = [...new Set(input.receipts.map((item) => item.date.slice(0, 7)).filter((month) => month >= PAYROLL_START))].sort();
  if (payroll.length) warnings.push(`Receipts from ${payroll.join(", ")} also count in Leader Allowances. A sale that first reached its 25% in one of these months counts there as a Closed Deal.`);

  errors.push(...cardErrors(input, facts, warnings));

  // Look-alikes
  const matches = input.customerId ? [] : findMatches(input.person, [...facts.customers, ...others.filter((item) => isOldSale(item.input) && !item.input.customerId).map(personOf)])
    .map((item) => ({ ...item, answered: answered(row, rows, item.id) }));
  if (input.customerId) {
    // The same customer in this batch: the records that name them, and the record they were typed in.
    const family = others.filter((item) => isOldSale(item.input) && (item.input.customerId === input.customerId || rowRef(item.id) === input.customerId)).map((item) => item.input as OldSale);
    const twice = [...facts.contracts.filter((item) => item.customerId === input.customerId), ...family].some((item) => item.productCode === input.productCode && item.priceCentavos === input.priceCentavos)
      || [...facts.receipts.filter((item) => item.customerId === input.customerId), ...family.flatMap((item) => item.receipts)].some((item) => input.receipts.some((receipt) => receipt.date === item.date && receipt.amountCentavos === item.amountCentavos));
    if (twice) asks.push(ask(input, "sale", "This customer already has a sale with the same card level and price, or the same receipt. It may already be in the system.", "This is a different sale"));
  }
  return { errors: unique(errors), warnings: unique(warnings), matches, asks: uniqueAsks(asks) };
}

function cardErrors(input: OldSale, facts: OldFacts, warnings: string[]): string[] {
  const settled = settledOn(input);
  if (input.card === "none") return settled ? ["This sale is fully paid. Choose whether the card is active."] : [];
  if (!settled) return ["Only a fully paid sale can have a card."];
  if (input.card === "pending") return [];
  const { today } = facts;
  const errors: string[] = [];
  if (!real(input.activationDate) || input.activationDate < settled || input.activationDate > today) errors.push("The activation date must be from the full payment to today.");
  if (input.claimDate && (!real(input.claimDate) || input.claimDate < settled || input.claimDate > today)) errors.push("The claim date must be from the full payment to today.");
  const computed = real(input.claimDate) ? computeValidityEnd(input.claimDate, input.validityYears) : null;
  if (input.claimDate && (!real(input.endDate) || input.endDate <= input.claimDate)) errors.push("Enter the last valid day of the card.");
  else if (input.claimDate && computed && computed !== input.endDate) warnings.push(`The last valid day on the card differs from the computed ${formatDate(computed)}. The card's date is kept.`);
  if (!input.claimDate && input.endDate) errors.push("Enter the claim date, or remove the last valid day.");
  if (input.padDate) {
    const latest = input.claimDate && real(input.claimDate) ? addYearsToDate(input.claimDate, 2)! : today;
    if (!real(input.padDate) || input.padDate < settled || input.padDate > today || input.padDate > latest) errors.push("The first use must be from the full payment to today, and at most two years after the claim.");
  }
  const product = facts.products.find((item) => item.code === input.productCode);
  const due = dueGifts(input, facts.products, today);
  if (input.gifts.slice(due.length).some(Boolean)) errors.push("A gift year is marked as given before it was due.");
  for (const gift of input.gifts.slice(0, due.length)) {
    if (!gift || !product) continue;
    const fits = (left: number, whole: number) => Number.isInteger(left) && left >= 0 && left <= whole;
    if (!fits(gift.weekday, product.weekdayPointsPerCycle) || !fits(gift.weekend, product.weekendPointsPerCycle)) errors.push("The points left must be from 0 to the points of one year.");
  }
  if (due.length && !input.gifts.some(Boolean)) warnings.push("No gift year is marked as given. The normal Stay Points rule then applies to this card.");
  return errors;
}

// ---------------------------------------------------------------- whole batch

const unique = (items: string[]) => [...new Set(items)];
const uniqueAsks = (items: OldAsk[]) => items.filter((item, index) => items.findIndex((other) => other.key === item.key) === index);

export const checkRow = (row: OldRow, rows: readonly OldRow[], facts: OldFacts): OldCheck => (isOldSale(row.input) ? checkSale(row, row.input, rows, facts) : checkSeller(row, row.input, rows, facts));
export const isReady = (check: OldCheck) => !check.errors.length && check.matches.every((item) => item.answered) && check.asks.every((item) => item.confirmed);
export const firstProblem = (check: OldCheck) => check.errors[0] ?? (check.matches.some((item) => !item.answered) ? "Answer the possible match." : check.asks.find((item) => !item.confirmed)?.text) ?? null;

export function oldTotals(rows: readonly { input: OldInput }[]): OldTotals {
  const sales = rows.map((row) => row.input).filter(isOldSale);
  const receipts = sales.flatMap((item) => item.receipts);
  const months = new Map<string, number>();
  for (const { date, amountCentavos } of receipts) months.set(date.slice(0, 7), (months.get(date.slice(0, 7)) ?? 0) + amountCentavos);
  return {
    rows: rows.length, receipts: receipts.length, priceCentavos: sumCentavos(sales.map((item) => item.priceCentavos)), paidCentavos: sumCentavos(sales.map(paidOf)),
    withoutNumber: receipts.filter((item) => item.noNumber).length,
    months: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, centavos]) => ({ month, centavos })),
  };
}

/** What differs from the official record, in plain words. Empty when everything agrees. */
export function officialDifferences(totals: OldTotals, official: OldOfficial): string[] {
  const count = (label: string, entered: number, wanted: number) => (entered === wanted ? "" : `${label}: ${entered} entered, ${wanted} on the official record.`);
  const money = (label: string, entered: number, wanted: number) => (entered === wanted ? "" : `${label}: ${formatPeso(entered)} entered, ${formatPeso(wanted)} on the official record.`);
  return [count("Records", totals.rows, official.rows), count("Receipts", totals.receipts, official.receipts), money("Total Price", totals.priceCentavos, official.priceCentavos), money("Total Paid", totals.paidCentavos, official.paidCentavos)].filter(Boolean);
}

/** The order records are saved in: uplines before their sellers, and a customer before their next sale. */
export function saveOrder<T extends OldRow>(rows: readonly T[]): T[] {
  const rank = ({ input }: OldRow) => (isOldSale(input) ? (rowOf(input.customerId) ? 1 : 0) : ["SVD", "SSM", "SM", "OST"].indexOf(input.designation));
  const date = ({ input }: OldRow) => (isOldSale(input) ? input.contractDate : input.startDate);
  return [...rows].sort((a, b) => rank(a) - rank(b) || date(a).localeCompare(date(b)));
}

/** The stages of an old sale the company must decide about, by what was collected at entry and now. */
export function oldSaleStages(input: { saleStatus: string; atEntryBp: number; nowBp: number; endedOn: string | null; reached40: string | null; reached100: string | null }): { stage: string; text: string }[] {
  const { atEntryBp, nowBp } = input;
  const on = (date: string | null) => (date ? ` on ${formatDate(date)}` : "");
  const check = "The system did not make a commission. Check if it was already paid on paper, then decide with the company.";
  if (["cancelled", "rescinded", "downgraded", "defaulted"].includes(input.saleStatus)) return [{ stage: "ended", text: `This old sale ended${on(input.endedOn)}. If commission was paid on paper, it must be paid back. Check with the company.` }];
  if (atEntryBp >= 4_000 && nowBp < 4_000) return [{ stage: "below40", text: "Payments of this old sale fell below 40%. If commission was paid on paper, it must be paid back. Check with the company." }];
  return [
    ...(atEntryBp < 4_000 && nowBp >= 4_000 ? [{ stage: "40", text: `This old sale reached 40%${on(input.reached40)}. ${check}` }] : []),
    ...(atEntryBp < 10_000 && nowBp >= 10_000 ? [{ stage: "100", text: `This old sale reached 100%${on(input.reached100)}. ${check}` }] : []),
  ];
}

/** A record after saving: no name, contact data, birth date or receipt stays in the batch. */
export const keptAnswers = ({ different, confirmed }: OldInput) => ({ different, confirmed });
