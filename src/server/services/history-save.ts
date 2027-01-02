import "server-only";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { snapshotBenefits, paymentCodeOf } from "@/modules/contracts/rules";
import type { Contract } from "@/modules/contracts/types";
import { currentManilaYear, nextCustomerId } from "@/modules/customers/customer-number";
import type { Customer } from "@/modules/customers/types";
import { collectionState } from "@/modules/finance/application/collection-state";
import type { Payment } from "@/modules/finance/types";
import { checkRow, cleanNumber, dueGifts, firstProblem, isReady, keptAnswers, oldSchedule, paidOf, parseOldNumber, personName, saveOrder, settledOn, slotOf } from "@/modules/history/entry";
import { isOldSale, rowOf, type OldRecordsResult, type OldSale, type OldSeller } from "@/modules/history/types";
import type { IssuedNumberReservation } from "@/modules/identity/issued-reservations";
import type { OrgMember, SellerProfile } from "@/modules/organization/types";
import { evaluateSaleParties } from "@/modules/sales/accreditation-standing";
import type { VipTierCode } from "@/modules/vip/types";
import { centavosToInt64 } from "@/server/money";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { dbWrite, uniqueViolation } from "@/server/db";
import { contractColumns, customerColumns, highestCustomerNumberForYear } from "@/server/repositories/records";
import { accreditationColumns, memberColumns } from "@/server/repositories/sales-network";
import { conflict, newId, nowIso, transact, type AuditSpec } from "@/server/services/common";
import { genealogyOf } from "@/server/services/contracts";
import { loadFacts, loadRows, unsavedRows, type LoadedFacts, type StoredRow } from "@/server/services/history-rows";
import { paperNumberClaim, paperNumberSequenceConflict } from "@/server/services/paper-numbers";
import { createHistoryEntry, newBranchId } from "@/server/services/sales-network";

/**
 * Saves the records of an approved batch, each in its own transaction that first claims the record, so nothing is saved twice. An old
 * sale gets no commission rates; every later receipt then follows the normal rules without making a commission.
 */
const TIME_LIMIT = 20_000;
const ATTEMPTS = 5;
const MARKERS = {
  ALREADY_SAVED: conflict("already_saved", "This record was already saved."),
  NUMBER_TAKEN: conflict("number_taken", "A number of this record was just used. Try again."),
  MONTH_CLOSED: conflict("month_closed", "A month of these receipts was just closed. This old record cannot be added to it."),
};

type Work = { actor: Actor; approver: string; batchId: string; row: StoredRow; facts: LoadedFacts };
type Fx = { definitions: string[]; fields: string[]; variables: Record<string, unknown>; audits: AuditSpec[] };

export async function saveRemaining(actor: Actor, batchId: string, approver: string): Promise<OldRecordsResult> {
  const started = Date.now();
  const [rows, facts] = await Promise.all([loadRows(batchId), loadFacts()]);
  const queue = saveOrder(unsavedRows(rows));
  let saved = 0;
  let failed = 0;
  let tried = 0;
  for (const { id } of queue) {
    if (Date.now() - started > TIME_LIMIT) break;
    tried += 1;
    const row = rows.find((item) => item.id === id)!;
    try {
      const open = unsavedRows(rows);
      const { input } = open.find((item) => item.id === id)!;
      const waitsFor = rowOf(isOldSale(input) ? input.customerId : input.parentId);
      if (waitsFor) throw conflict("save_first", `Save ${rows.find((item) => item.id === waitsFor)?.customerName ?? "the other record"} first.`);
      const check = checkRow({ id, input }, open, facts);
      if (!isReady(check)) throw conflict("not_ready", firstProblem(check)!);
      const work = { actor, approver, batchId, row, facts };
      row.payload = isOldSale(input) ? await saveSale(work, input) : await saveSeller(work, input);
      row.savedRecordId = String(row.payload.contractId ?? row.payload.memberId);
      saved += 1;
    } catch (error) {
      if (error instanceof ApiError && error.code === "already_saved") continue;
      failed += 1;
      const known = error instanceof ApiError;
      if (!known) console.error("[old-records] a record was not saved:", error instanceof Error ? error.name : "unknown");
      await dbWrite("mutation($id: UUID!, $text: String!) { historyBatchRow_updateMany(where: { id: { eq: $id }, savedRecordId: { isNull: true } }, data: { lastError: $text }) }",
        { id, text: known ? error.message : uniqueViolation(error) ? "A number of this record is already used. Check it, then try again." : "This record could not be saved. Try again." });
    }
  }
  return { saved, failed, remaining: queue.length - tried };
}

/** The first write of every record: two people, or a repeat after a crash, can never save it twice. */
function claim({ batchId, row }: Work, savedRecordId: string, payload: Record<string, unknown>): Fx {
  return {
    definitions: ["$row: UUID!", "$saved: String!", "$savedAt: Timestamp!", "$payload: Any!", "$inBatch: UUID!"],
    fields: ['claim: historyBatchRow_updateMany(where: { id: { eq: $row }, savedRecordId: { isNull: true }, batch: { id: { eq: $inBatch }, status: { eq: "approved" } } }, data: { savedRecordId: $saved, savedAt: $savedAt, lastError: null, payload: $payload }) @check(expr: "this == 1", message: "ALREADY_SAVED")'],
    variables: { row: row.id, saved: savedRecordId, savedAt: nowIso(), payload, inBatch: batchId },
    audits: [],
  };
}

function add(fx: Fx, name: string, type: string, field: string, value: unknown): void {
  fx.definitions.push(`$${name}: ${type}`);
  fx.fields.push(`${name}: ${field}(data: $${name})`);
  fx.variables[name] = value;
}

/** Keeps an old number for good: it takes over a number kept earlier, or reserves a free one. */
function keepNumber(fx: Fx, { actor, facts }: Work, index: number, data: Omit<IssuedNumberReservation, "numberType"> & { numberType: string }): void {
  const name = `number${index}`;
  const by = { source: "old-record", reservedByUser: actor.userId, reservedAt: nowIso() };
  if (facts.numbers.get(data.number) === "free") {
    fx.definitions.push(`$${name}: String!`, `$${name}By: IssuedNumberReservation_Data!`);
    fx.fields.push(`${name}: issuedNumberReservation_updateMany(where: { number: { eq: $${name} }, source: { in: ["paper", "old-record"] } }, data: $${name}By) @check(expr: "this == 1", message: "NUMBER_TAKEN")`);
    Object.assign(fx.variables, { [name]: data.number, [`${name}By`]: by });
  } else add(fx, name, "IssuedNumberReservation_Data!", "issuedNumberReservation_insert", { ...data, ...by });
}

const commit = (actor: Actor, fx: Fx) => transact(actor, { variableDefinitions: fx.definitions.join(", "), fields: fx.fields.join("\n"), variables: fx.variables, audit: fx.audits, markers: MARKERS });

/** Remembers a saved number, so the next record of the batch sees it. */
function remember(facts: LoadedFacts, parsed: Pick<IssuedNumberReservation, "numberType" | "number" | "month" | "sequence">): void {
  facts.numbers.set(parsed.number, "held");
  if (!facts.slots.has(slotOf(parsed))) facts.slots.set(slotOf(parsed), parsed.number);
}

// ---------------------------------------------------------------- sellers

async function saveSeller(work: Work, input: OldSeller): Promise<Record<string, unknown>> {
  const { actor, batchId, row, facts } = work;
  const { person } = input;
  const existing = facts.members.find((member) => member.id === input.memberId) ?? null;
  const parent = facts.members.find((member) => member.id === input.parentId) ?? null;
  const designation = input.designation || "OST";
  const memberId = existing?.id ?? newId();
  const accreditationId = newId();
  const current = parseOldNumber("AA", input.aaNumber)!;
  const earlier = [...input.previous].sort((a, b) => a.date.localeCompare(b.date)).map((item) => ({ ...item, parsed: parseOldNumber("AA", item.number)! }));
  const payload = { memberId, ...keptAnswers(input) };
  const fx = claim(work, memberId, payload);
  const changedAt = nowIso();

  const branchId = existing?.branchId ?? parent?.branchId ?? newBranchId();
  const member: OrgMember = existing ?? {
    id: memberId, displayName: personName(person), designation, branchId, parentId: parent?.id ?? null, status: input.endedOn ? "inactive" : "active",
    departmentId: null, accountId: null, teamName: designation === "SVD" ? input.teamName.trim() || null : null, referralCode: null, aaNumber: current.number,
    mockAccreditationEligible: true, parentHistory: [createHistoryEntry(actor, parent?.id ?? null, branchId)],
    // What the paper does not say stays empty; the office completes it on the seller's own page.
    sellerProfile: {
      firstName: person.firstName.trim(), middleName: person.middleName.trim() || null, lastName: person.lastName.trim(), suffix: person.suffix.trim() || null,
      mobileNumber: person.mobile.trim() ? normalizePhilippineMobile(person.mobile) : "", dateOfBirth: person.birthDate, email: person.email.trim(),
      profilePhotoName: null, profilePhotoUrl: null, address: { street: "", province: "", city: "", barangay: "", postalCode: "" },
      governmentIdType: "", governmentIdNumber: "", cardApplicationDate: "", programCategory: "", vipCardLevel: "" as VipTierCode, gender: "", civilStatus: "",
      telephone: null, facebook: null, tin: null, businessEmployer: null, businessAddress: null, jobPosition: null, sellerSource: "manual-admin",
      originalAccreditationDate: earlier[0]?.date ?? input.startDate, expiryDate: input.validUntil,
    } satisfies SellerProfile,
  };
  if (existing) {
    fx.definitions.push("$member: UUID!", "$aa: String!");
    fx.fields.push("member: member_update(id: $member, data: { aaNumber: $aa, rowVersion_update: { inc: 1 } })");
    Object.assign(fx.variables, { member: memberId, aa: current.number });
  } else {
    const { columns, details } = memberColumns(member);
    add(fx, "member", "Member_Data!", "member_insert", { id: memberId, ...columns, details: { ...details, oldRecord: { batchId, rowId: row.id } } });
  }

  const accreditation: AccreditationRecord = {
    id: accreditationId, memberId, classification: designation === "OST" ? "OST" : "IST", adminStatus: input.endedOn ? "revoked" : "active",
    originalAccreditationDate: earlier[0]?.date ?? input.startDate, effectiveDate: input.startDate, expiryDate: input.validUntil, aaNumber: current.number,
    endDate: input.endedOn || null,
    history: [
      { operation: "created", actorId: actor.userId, changedAt, reason: "Old record" },
      ...earlier.map((item, index) => ({ operation: "renewed" as const, previousValue: item.parsed.number, newValue: earlier[index + 1]?.parsed.number ?? current.number, actorId: actor.userId, changedAt, reason: "Old record" })),
      ...(input.endedOn ? [{ operation: "revoked" as const, previousValue: "active", newValue: "revoked", actorId: actor.userId, changedAt, reason: input.endReason.trim() }] : []),
    ],
  };
  add(fx, "accreditation", "Accreditation_Data!", "accreditation_insert", { id: accreditationId, ...accreditationColumns(accreditation) });
  const numbers = [...earlier.map((item) => ({ parsed: item.parsed, issuedOn: item.date, replacedOn: item.replacedOn as string | null })), { parsed: current, issuedOn: input.startDate, replacedOn: null }];
  const slots = new Set<string>();
  numbers.forEach(({ parsed, issuedOn, replacedOn }, index) => {
    add(fx, `aa${index}`, "AccreditationNumber_Data!", "accreditationNumber_insert", { aaNumber: parsed.number, memberId, accreditationId, month: parsed.month, sequence: parsed.sequence, issuedOn, replacedOn });
    // Another number already blocks this sequence; the unique list of AA Numbers protects this one.
    const holder = facts.slots.get(slotOf(parsed));
    if ((holder && holder !== parsed.number) || slots.has(slotOf(parsed))) return;
    slots.add(slotOf(parsed));
    keepNumber(fx, work, index, parsed);
  });
  const reason = "Old record";
  if (!existing) fx.audits.push({ action: "MEMBER_CREATED", entityType: "member", entityId: memberId, details: { module: "sales-network", newValue: designation, reason } });
  fx.audits.push(
    { action: "ACCREDITATION_ISSUED", entityType: "accreditation", entityId: accreditationId, details: { module: "accreditation", newValue: accreditation.adminStatus, aaNumber: current.number, reason } },
    { action: BUSINESS_AUDIT_ACTIONS.HISTORY_ROW_SAVED, entityType: "history-batch", entityId: batchId, details: { module: "sales", newValue: "accreditation", relatedRecordIds: [row.id, memberId] } },
  );
  await commit(actor, fx);

  const now = { ...member, aaNumber: current.number };
  if (existing) facts.members.splice(facts.members.indexOf(existing), 1);
  facts.members.push(now);
  facts.accreditations.push(accreditation);
  if (!existing) facts.sellers.push({ id: memberId, displayName: now.displayName, number: current.number, mobile: person.mobile, email: person.email, birthDate: person.birthDate, lastName: person.lastName });
  for (const { parsed } of numbers) remember(facts, parsed);
  return payload;
}

// ---------------------------------------------------------------- VIP sales

async function saveSale(work: Work, input: OldSale): Promise<Record<string, unknown>> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await writeSale(work, input, attempt);
    } catch (error) {
      const again = paperNumberSequenceConflict(error) || uniqueViolation(error)?.toLowerCase().includes("customer");
      if (!again || attempt >= ATTEMPTS - 1) throw error;
    }
  }
}

async function writeSale(work: Work, input: OldSale, attempt: number): Promise<Record<string, unknown>> {
  const { actor, approver, batchId, row, facts } = work;
  const { person } = input;
  const product = facts.products.find((item) => item.code === input.productCode)!;
  const scheme = facts.schemes.find((item) => item.id === input.schemeId)!;
  const seller = facts.members.find((member) => member.id === input.sellerId)!;
  const existing = facts.customers.find((item) => item.id === input.customerId) ?? null;
  const vip = parseOldNumber("VIP", input.vipNumber)!;
  const contractId = newId();
  const saleId = newId();
  const customerId = existing?.id ?? newId();
  const at = nowIso();
  const paidAtEntryCentavos = paidOf(input);
  const percentAtEntryBp = Math.floor((paidAtEntryCentavos * 10_000) / input.priceCentavos);
  const payload = { contractId, saleId, customerId, paidAtEntryCentavos, percentAtEntryBp, ...keptAnswers(input) };
  const fx = claim(work, contractId, payload);
  const reason = "Old record";

  // No receipt may enter a month that is closed, or that closes while this is being saved.
  const receipts = [...input.receipts].sort((a, b) => a.date.localeCompare(b.date));
  const months = [...new Set(receipts.map((item) => item.date.slice(0, 7)))];
  if (months.length) {
    await dbWrite(`mutation(${months.map((_, index) => `$m${index}: String!`).join(", ")}) { ${months.map((_, index) => `m${index}: monthLock_upsert(data: { month: $m${index} })`).join("\n")} }`, Object.fromEntries(months.map((month, index) => [`m${index}`, month])));
    fx.definitions.push("$months: [String!]!");
    fx.fields.push(`months: monthLock_updateMany(where: { month: { in: $months }, closedAt: { isNull: true } }, data: { version_update: { inc: 1 } }) @check(expr: "this == ${months.length}", message: "MONTH_CLOSED")`);
    fx.variables.months = months;
  }

  let customerNumber = existing?.number ?? "";
  if (!existing) {
    const year = currentManilaYear();
    customerNumber = input.customerNumber.trim() || nextCustomerId([{ customerNumber: await highestCustomerNumberForYear(String(year)) }], year);
    const { columns, profile } = customerColumns({
      id: customerId, displayName: personName(person), branchId: seller.branchId, ownerMemberId: seller.id, status: input.card === "active" ? "active_member" : "approved", customerNumber,
      firstName: person.firstName.trim(), middleName: person.middleName.trim() || null, noMiddleName: !person.middleName.trim(), lastName: person.lastName.trim(), suffix: person.suffix.trim() || null,
      dateOfBirth: person.birthDate || null, mobileNumber: person.mobile.trim() ? normalizePhilippineMobile(person.mobile) : null, email: person.email.trim() || null,
      vipPlan: product.code, referrerMemberId: input.referrerId || null, createdAt: at,
    } as Customer);
    add(fx, "customer", "Customer_Data!", "customer_insert", { id: customerId, ...columns, profile: { ...profile, oldRecord: true } });
  } else if (input.card === "active") {
    fx.definitions.push("$holder: UUID!");
    fx.fields.push('customer: customer_updateMany(where: { id: { eq: $holder }, status: { eq: "approved" } }, data: { status: "active_member" })');
    fx.variables.holder = customerId;
  }

  const { schedule, requiredInitialCentavos } = oldSchedule(input, facts);
  const genealogy = genealogyOf(facts.members, seller.id);
  const parsedHolder = facts.slots.get(slotOf(vip));
  const shared = Boolean(parsedHolder && parsedHolder !== vip.number);
  const contract: Contract = {
    id: contractId, customerId, newPurchaseRequestId: row.id, productCode: product.code, productConfigVersion: 1, priceCentavos: input.priceCentavos, priceStatus: "contract_stated",
    schemeId: scheme.id, schemeLabel: scheme.label, schemeStatus: "configured", paymentCode: paymentCodeOf(scheme, product.code), classification: input.classification,
    validityYears: input.validityYears, benefits: snapshotBenefits(product), schedule, requiredInitialCentavos, raNumber: input.raNumber.trim() || vip.number, vipNumber: vip.number,
    vipNumberIssuedDate: `20${vip.number.slice(0, 2)}-${vip.number.slice(2, 4)}-${vip.number.slice(4, 6)}`, signedAgreementRecordedDate: input.contractDate,
    sellerMemberId: seller.id, referrerMemberId: input.referrerId || null, genealogy, status: "finalized", customerAccepted: true, preparedBy: row.enteredByUser ?? approver,
    createdAt: input.contractDate, submittedAt: at, reviewedBy: approver, finalizedAt: at, returnReason: null, cancelReason: null, nonStandard: null,
    oldRecord: { batchId, rowId: row.id, percentAtEntryBp, paidAtEntryCentavos },
    history: [{ at, actorId: approver, event: BUSINESS_AUDIT_ACTIONS.VIP_NUMBER_ISSUED, note: reason }],
  };
  const { columns, details } = contractColumns(contract);
  add(fx, "contract", "Contract_Data!", "contract_insert", {
    id: contractId, ...columns, details, createdAt: `${input.contractDate}T00:00:00+08:00`,
    // Two old cards may share a sequence; the first holds it, and both numbers stay unique.
    vipMonth: shared ? null : vip.month, vipSequence: shared ? null : vip.sequence,
  });
  if (!shared) keepNumber(fx, work, 0, vip);

  const payments = receipts.map((item, index): Payment => ({
    id: newId(), contractId, customerId, saleId, purpose: item.purpose, amountCentavos: item.amountCentavos, method: item.method as Payment["method"], paidDate: item.date, countedDate: item.date,
    referenceNo: null, documentNo: cleanNumber(item.number) || null, evidenceFileName: null, submittedBy: row.enteredByUser ?? approver, submittedAt: at, status: "verified", verifiedBy: approver,
    // One millisecond apart keeps the order of receipts of the same day.
    verifiedAt: new Date(Date.parse(at) + index).toISOString(), verifiedDate: item.date, decisionReason: null, adjustments: [],
    history: [{ at, actorId: approver, event: BUSINESS_AUDIT_ACTIONS.PAYMENT_VERIFIED, note: item.noNumber ? `Approved (old record). No number on record: ${input.receiptNote.trim()}` : "Approved (old record)" }],
  }));
  const confirmation = collectionState(contract, payments, { valueCentavos: input.priceCentavos }).confirmation;
  const standing = evaluateSaleParties([{ role: "seller", memberId: seller.id }, { role: "referrer", memberId: input.referrerId || null }], facts.accreditations, input.contractDate);
  add(fx, "sale", "Sale_Data!", "sale_insert", {
    id: saleId, contractId, customerId, productCode: product.code, branchId: seller.branchId, valueCentavos: centavosToInt64(input.priceCentavos), recordedDate: input.contractDate,
    sellerMemberId: seller.id, referrerMemberId: input.referrerId || undefined, status: confirmation ? "confirmed" : "pending", approvedById: approver, approvedAt: at, confirmedDate: confirmation?.date ?? null,
    // No commission rates: this is what keeps an old sale from making a commission, now and later.
    details: { team: genealogy, oldRecord: true, ...(standing.reminders.length ? { expiryReminders: standing.reminders } : {}) },
  });
  if (confirmation) add(fx, "adjustment", "SaleAdjustment_Data!", "saleAdjustment_insert", { saleId, date: confirmation.countedDate, amountCentavos: centavosToInt64(input.priceCentavos), kind: "confirmation", reason: "Old record: collection reached 25%", actorId: approver });
  if (payments.length) {
    add(fx, "payments", "[Payment_Data!]!", "payment_insertMany", payments.map((item) => ({
      id: item.id, contractId, customerId, purpose: item.purpose, amountCentavos: centavosToInt64(item.amountCentavos), method: item.method, paidDate: item.paidDate, countedDate: item.countedDate,
      documentNo: item.documentNo, status: "verified", submittedById: item.submittedBy, submittedAt: at, verifiedById: approver, verifiedAt: item.verifiedAt, verifiedDate: item.verifiedDate,
      details: { history: item.history, evidenceFileName: null, oldRecord: true },
    })));
  }
  const used = new Set<string>();
  payments.filter((item) => item.documentNo).forEach((item, index) => {
    let step = attempt;
    let { data } = paperNumberClaim(item.documentNo!, item.paidDate, step);
    while (used.has(slotOf(data as IssuedNumberReservation)) && step < attempt + 50) data = paperNumberClaim(item.documentNo!, item.paidDate, step += 1).data;
    used.add(slotOf(data as IssuedNumberReservation));
    keepNumber(fx, work, index + 1, data);
  });

  addCard(fx, work, input, { contract, customerId, at });
  fx.audits.push(
    { action: BUSINESS_AUDIT_ACTIONS.SALE_RECORDED, entityType: "sale", entityId: saleId, details: { module: "sales", newValue: confirmation ? "confirmed" : "pending", reason, relatedRecordIds: [contractId] } },
    { action: BUSINESS_AUDIT_ACTIONS.VIP_NUMBER_ISSUED, entityType: "contract", entityId: contractId, details: { module: "contracts", newValue: vip.number, reason } },
    { action: BUSINESS_AUDIT_ACTIONS.HISTORY_ROW_SAVED, entityType: "history-batch", entityId: batchId, details: { module: "sales", newValue: "sale", relatedRecordIds: [row.id, contractId] } },
  );
  await commit(actor, fx);

  if (!existing) facts.customers.push({ id: customerId, displayName: personName(person), number: customerNumber, mobile: person.mobile, email: person.email, birthDate: person.birthDate, lastName: person.lastName, status: "approved" });
  facts.contracts.push({ customerId, productCode: product.code, priceCentavos: input.priceCentavos });
  for (const item of payments) {
    facts.receipts.push({ customerId, date: item.paidDate, amountCentavos: item.amountCentavos });
    if (item.documentNo) facts.numbers.set(item.documentNo, "held");
  }
  remember(facts, vip);
  return payload;
}

/** The card of a fully paid sale, with what is left of the gift years that were already given. */
function addCard(fx: Fx, { approver, facts }: Work, input: OldSale, { contract, customerId, at }: { contract: Contract; customerId: string; at: string }): void {
  if (input.card === "none") return;
  const active = input.card === "active";
  const id = newId();
  const note = "Old record";
  const event = (name: string) => ({ at, actorId: approver, event: name, note });
  add(fx, "membership", "Membership_Data!", "membership_insert", {
    id, customerId, contractId: contract.id, productCode: contract.productCode, status: active ? "active" : "pending", raNumber: contract.raNumber, financialHold: false,
    history: [event(BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CREATED), ...(active ? [event(BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_ACTIVATED)] : [])], details: { oldRecord: true },
    ...(active ? {
      cardId: contract.vipNumber, activationDate: input.activationDate, fullSettlementDate: settledOn(input),
      ...(input.claimDate ? { cardClaimDate: input.claimDate, cardClaimKind: "actual", validityEndDate: input.endDate } : {}),
      ...(input.padDate ? { deemedPadDate: input.padDate, ...(input.padStay ? { padCause: "stay" } : {}) } : {}),
    } : {}),
  });
  fx.audits.push({ action: active ? BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_ACTIVATED : BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CREATED, entityType: "membership", entityId: id, details: { module: "membership", newValue: active ? "active" : "pending", reason: note, relatedRecordIds: [contract.id] } });
  if (!active) return;
  const product = facts.products.find((item) => item.code === input.productCode)!;
  const entries = dueGifts(input, facts.products, facts.today).flatMap((date, index) => {
    const gift = input.gifts[index];
    if (!gift) return [];
    return ([["weekday", product.weekdayPointsPerCycle, gift.weekday], ["weekend", product.weekendPointsPerCycle, gift.weekend]] as const).flatMap(([bucket, whole, left]) => {
      const entry = { membershipId: id, tranche: index + 1, bucket, date, reference: note, actorId: approver };
      // The whole gift stays visible; the part used before this system is taken out by a correction.
      return [{ ...entry, type: "release", points: whole }, ...(left === whole ? [] : [{ ...entry, type: "correction:history", points: left - whole }])];
    });
  });
  if (entries.length) add(fx, "gifts", "[StayPointsLedgerEntry_Data!]!", "stayPointsLedgerEntry_insertMany", entries);
}
