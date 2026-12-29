// Builds the year of SAMPLE records as ordered rows with ids made up front. Pure: nothing is read or written.
// scripts/sample-history.ts writes them to the local emulator, scripts/live-sample.ts to the live database.
// shortcut: no commission payout lists, so that the sample cleanup keeps working.
import { createMonthClock, createSeedClock } from "@/data/seed/anchor";
import { buildBusiness, settleCommissions } from "@/data/seed/business";
import { buildPaymentSchemes, buildProducts } from "@/data/seed/catalog";
import { buildIgp } from "@/data/seed/igp";
import { addressAt, governmentIdAt, mobileAt } from "@/data/seed/people";
import { SAMPLE_EMAIL_DOMAIN } from "@/data/seed/sample-marker";
import { customerCreatedOn, customerListRank } from "@/modules/customers/rules";
import { formatCustomerId } from "@/modules/customers/customer-number";
import { nextPaymentReference } from "@/modules/finance/payment-reference";
import { DEFAULT_IGP_GRANT_TIER_RULES, seedIgpCatalog } from "@/modules/igp/types";
import { buildVipNumber, vipMonthPrefix } from "@/modules/membership/rules";
import type { OrgMember } from "@/modules/organization/types";
import { centavosToInt64 } from "@/server/money";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";

type Json = Record<string, unknown>;
export type SampleRow = { type: string; data: Json };
export type SampleMember = { id: string; displayName: string; designation: OrgMember["designation"]; branchId: string; parentId: string | null };

const newId = () => globalThis.crypto.randomUUID().replaceAll("-", "");
const clean = (value: Json) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Json;
const money = centavosToInt64;
const ts = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+08:00` : value);
const without = (source: object, keys: string[]) => Object.fromEntries(Object.entries(source).filter(([key]) => !keys.includes(key)));

// The demo builders name their sellers mem-svd-a and so on. Point those names at the three sample teams.
export const SAMPLE_ALIASES: Record<string, string> = {
  "mem-svd-a": "ramon.villareal", "mem-ssm-a": "sofia.aquino", "mem-sm-a": "miguel.navarro",
  "mem-ost-a1": "lucia.torres", "mem-ost-a2": "lucia.torres", "mem-ost-a3": "lucia.torres", "mem-ost-a4": "miguel.navarro",
  "mem-svd-b": "teresa.ramos", "mem-ssm-b": "paolo.santos", "mem-ost-b1": "karla.dizon", "mem-ost-b2": "karla.dizon",
  "mem-svd-c": "jose.lim", "mem-ssm-c": "anna.flores", "mem-sm-c": "marco.salazar", "mem-ost-c1": "marco.salazar",
};

// The same three teams as the local sample data: [email name, designation, first, last, gender, sponsor].
const TEAMS = [
  ["ramon.villareal", "SVD", "Ramon", "Villareal", "Male", null],
  ["sofia.aquino", "SSM", "Sofia", "Aquino", "Female", "ramon.villareal"],
  ["miguel.navarro", "SM", "Miguel", "Navarro", "Male", "sofia.aquino"],
  ["lucia.torres", "OST", "Lucia", "Torres", "Female", "miguel.navarro"],
  ["teresa.ramos", "SVD", "Teresa", "Ramos", "Female", null],
  ["paolo.santos", "SSM", "Paolo", "Santos", "Male", "teresa.ramos"],
  ["karla.dizon", "SM", "Karla", "Dizon", "Female", "paolo.santos"],
  ["jose.lim", "SVD", "Jose", "Lim", "Male", null],
  ["anna.flores", "SSM", "Anna", "Flores", "Female", "jose.lim"],
  ["marco.salazar", "SM", "Marco", "Salazar", "Male", "anna.flores"],
] as const;

/** Sample sellers, their payroll start and the "approved by" names, for a database that has no sample people. */
export function buildSamplePeople(today: string) {
  const ids = new Map<string, string>(TEAMS.map(([name]) => [name, newId()]));
  const members = new Map<string, SampleMember & { email: string }>();
  const rows: SampleRow[] = [];
  const staff = { admin: newId(), clerk: newId(), finance: newId(), gsd: newId() };
  for (const [role, first, last, portal] of [["admin", "Antonio", "Reyes", "admin"], ["clerk", "Beatriz", "Lopez", "staff"], ["finance", "Diana", "Cruz", "staff"], ["gsd", "Carlos", "Mendoza", "staff"]] as const) {
    // No Firebase login and no role: these exist only so sample approvals show a name.
    rows.push({ type: "UserAccount", data: { id: staff[role], email: `${first}.${last}@${SAMPLE_EMAIL_DOMAIN}`.toLowerCase(), displayName: `${first} Sample ${last}`, status: "deactivated", portal } });
  }
  for (const [index, [name, designation, firstName, lastName, gender, sponsor]] of TEAMS.entries()) {
    const email = `${name}@${SAMPLE_EMAIL_DOMAIN}`;
    const id = ids.get(name)!;
    const displayName = `${firstName} Sample ${lastName}`;
    const parentId = sponsor ? ids.get(sponsor)! : null;
    members.set(name, { id, displayName, designation, branchId: "branch-a", parentId, email });
    rows.push({ type: "Member", data: clean({
      id, displayName, designation, branchId: "branch-a", parentId, status: "active", teamName: "Sample Team", normalizedEmail: email,
      details: { sellerProfile: { firstName, middleName: "Sample", lastName, suffix: null, email, gender, dateOfBirth: `198${index}-06-15`, civilStatus: "Single", mobileNumber: mobileAt(index + 200), profilePhotoName: null, address: addressAt(index + 40), governmentIdType: "Passport", governmentIdNumber: governmentIdAt("Passport", index + 200) } },
    }) });
  }
  for (const member of members.values()) {
    if (member.designation === "OST") continue;
    rows.push({ type: "PayrollProfile", data: { memberId: member.id, position: member.designation, appointmentDate: `${today.slice(0, 4)}-01-01`, suspensionPeriods: [], version: 1, updatedAt: new Date().toISOString() } });
  }
  return { rows, members, staff };
}

export type HistoryInput = {
  today: string;
  /** Keyed by the email name, e.g. "ramon.villareal". */
  members: ReadonlyMap<string, SampleMember>;
  staff: { admin: string; clerk: string; finance: string; gsd: string };
  outletIds: ReadonlyMap<string, string>;
  /** Numbers already taken, so none is issued twice. */
  taken: { vip: readonly { month: string | null; sequence: number | null }[]; customerNumbers: readonly (string | null)[]; paymentReferences: readonly (string | null)[] };
  /** Writes "Sample" into customer and project names, for a database people also use for real work. */
  markNames?: boolean;
  /** Keeps every record inside the current month instead of spreading it over a year. */
  thisMonthOnly?: boolean;
};

export function buildHistory({ today, members: people, staff, outletIds, taken, markNames = false, thisMonthOnly = false }: HistoryInput) {
  const rows: SampleRow[] = [];
  const insert = (type: string, data: Json): string => {
    const id = newId();
    rows.push({ type, data: clean({ id, ...data }) });
    return id;
  };
  const named = (first: string, last: string) => (markNames ? `${first} Sample ${last}` : `${first} ${last}`);
  const memberByName = (name: string) => {
    const member = people.get(name);
    if (!member) throw new Error(`Sample member ${name} is missing. Nothing was added.`);
    return member;
  };
  const memberIds = new Map(Object.entries(SAMPLE_ALIASES).map(([alias, name]) => [alias, memberByName(name).id]));
  const aliasOf = (id: string | null) => Object.keys(SAMPLE_ALIASES).find((alias) => memberIds.get(alias) === id) ?? null;
  const members = Object.keys(SAMPLE_ALIASES).map((alias) => {
    const row = memberByName(SAMPLE_ALIASES[alias]);
    return { id: alias, displayName: row.displayName, designation: row.designation, branchId: row.branchId, parentId: aliasOf(row.parentId), status: "active", teamName: "" } as unknown as OrgMember;
  });
  const userIds = new Map<string, string>([["dev-admin", staff.admin], ["dev-super-admin", staff.admin], ["dev-finance", staff.finance], ["dev-clerk", staff.clerk], ["dev-gsd", staff.gsd]]);
  const userOf = (id: unknown) => (id ? userIds.get(id as string) ?? staff.clerk : undefined);

  /** Replaces every seed id (member, user, record, VIP Number) found anywhere in a value. */
  const remap = <T>(value: T, ids: Map<string, string>): T => {
    if (typeof value === "string") return (ids.get(value) ?? memberIds.get(value) ?? userIds.get(value) ?? value) as T;
    if (Array.isArray(value)) return value.map((item) => remap(item, ids)) as T;
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remap(item, ids)])) as T;
    return value;
  };
  // --------------------------------------------------------------------------- Build
  const clock = thisMonthOnly ? createMonthClock(today) : createSeedClock(today);
  const products = buildProducts();
  const schemes = buildPaymentSchemes();
  const runs = (thisMonthOnly ? [clock] : [createSeedClock(clock.ago(180)), clock]).map((at) => ({ at, data: buildBusiness(at, members, products, schemes) }));

  // One payout history for both halves: every month before this one is closed, the latest only partly paid.
  const thisMonth = today.slice(0, 7);
  const closedMonths = Array.from({ length: 24 }, (_, index) => clock.addMonths(`${thisMonth}-01`, index - 24).slice(0, 7));
  for (const run of runs) settleCommissions(clock, run.data.commissions, { months: closedMonths, paidThrough: closedMonths.at(-2)!, latest: closedMonths.at(-1)! });

  const vipSequence = new Map<string, number>();
  for (const row of taken.vip) if (row.month) vipSequence.set(row.month, Math.max(vipSequence.get(row.month) ?? 0, row.sequence ?? 0));
  const customerSequence = new Map<string, number>();
  for (const value of taken.customerNumbers) {
    const [year, number] = (value ?? "").split("-");
    if (number) customerSequence.set(year, Math.max(customerSequence.get(year) ?? 0, Number(number)));
  }
  const references: { referenceNo?: string | null }[] = taken.paymentReferences.map((referenceNo) => ({ referenceNo }));

  for (const [runIndex, { data }] of runs.entries()) {
    const ids = new Map<string, string>();
    const ownerBranch = (alias: string) => members.find((member) => member.id === alias)!.branchId;

    for (const [index, customer] of data.customers.entries()) {
      const profile = without(customer, ["id", "displayName", "branchId", "ownerMemberId", "status", "customerNumber"]) as Json;
      // The second half reuses the builder's names, so it takes another customer's last name.
      const lastName = runIndex ? customer.lastName ?? "" : data.customers[(index + 7) % data.customers.length].lastName ?? "";
      const firstName = customer.firstName ?? "";
      const email = `history.${runIndex}.${index}@${SAMPLE_EMAIL_DOMAIN}`;
      let customerNumber: string | undefined;
      if (customer.customerNumber) {
        const year = customer.customerNumber.slice(0, 4);
        customerSequence.set(year, (customerSequence.get(year) ?? 0) + 1);
        customerNumber = formatCustomerId(year, customerSequence.get(year)!);
      }
      Object.assign(profile, { lastName, email }, markNames ? { middleName: "Sample" } : {});
      ids.set(customer.id, insert("Customer", {
        displayName: named(firstName, lastName), branchId: ownerBranch(customer.ownerMemberId!), ownerMemberId: memberIds.get(customer.ownerMemberId!),
        status: customer.status, customerNumber, normalizedEmail: email,
        normalizedMobile: customer.mobileNumber ? normalizePhilippineMobile(customer.mobileNumber) : undefined,
        normalizedName: `${firstName.toLowerCase()}|${lastName.toLowerCase()}`, dateOfBirth: customer.dateOfBirth,
        createdOn: customerCreatedOn(customer.createdAt!), listRank: customerListRank(customer.status), profile: remap(profile, ids),
      }));
    }

    for (const contract of data.contracts) {
      let vipNumber = contract.vipNumber;
      let month: string | undefined;
      let sequence: number | undefined;
      if (vipNumber && contract.signedAgreementRecordedDate) {
        month = vipMonthPrefix(contract.signedAgreementRecordedDate);
        sequence = (vipSequence.get(month) ?? 0) + 1;
        vipSequence.set(month, sequence);
        const next = buildVipNumber(contract.signedAgreementRecordedDate, sequence, contract.productCode, contract.paymentCode!, contract.classification);
        ids.set(vipNumber, next);
        vipNumber = next;
      }
      const details = remap(without(contract, ["id", "customerId", "productCode", "priceCentavos", "classification", "status", "raNumber", "vipNumber", "signedAgreementRecordedDate", "sellerMemberId", "createdAt"]), ids);
      ids.set(contract.id, insert("Contract", {
        customerId: ids.get(contract.customerId), productCode: contract.productCode, priceCentavos: money(contract.priceCentavos),
        classification: contract.classification, status: contract.status, raNumber: vipNumber, vipNumber, vipMonth: month, vipSequence: sequence,
        signedAgreementRecordedDate: contract.signedAgreementRecordedDate, sellerMemberId: memberIds.get(contract.sellerMemberId!), createdAt: ts(contract.createdAt), details,
      }));
    }

    for (const sale of data.sales) {
      const id = insert("Sale", {
        contractId: ids.get(sale.contractId), customerId: ids.get(sale.customerId), productCode: sale.productCode, branchId: sale.branchId,
        valueCentavos: money(sale.valueCentavos), recordedDate: sale.recordedDate, sellerMemberId: memberIds.get(sale.sellerMemberId!),
        referrerMemberId: sale.referrerMemberId ? memberIds.get(sale.referrerMemberId) : undefined, status: sale.status,
        approvedById: userOf(sale.approval?.approvedBy), approvedAt: ts(sale.approval?.approvedAt), confirmedDate: sale.confirmedDate,
        details: remap(without(sale, ["id", "contractId", "customerId", "productCode", "branchId", "valueCentavos", "recordedDate", "approval", "sellerMemberId", "referrerMemberId", "status", "confirmedDate", "adjustments"]), ids),
      });
      ids.set(sale.id, id);
      for (const adjustment of sale.adjustments) {
        insert("SaleAdjustment", { saleId: id, date: adjustment.date, amountCentavos: money(adjustment.amountCentavos), kind: adjustment.kind, reason: adjustment.reason, actorId: userOf(adjustment.actorId) });
      }
    }

    for (const payment of data.payments) {
      const referenceNo = nextPaymentReference(references, payment.paidDate);
      references.push({ referenceNo });
      insert("Payment", {
        contractId: ids.get(payment.contractId), customerId: ids.get(payment.customerId), purpose: payment.purpose, amountCentavos: money(payment.amountCentavos),
        method: payment.method, paidDate: payment.paidDate, countedDate: payment.countedDate ?? (payment.status === "verified" ? payment.paidDate : undefined), referenceNo, documentNo: payment.documentNo ? `${payment.documentNo}-H${runIndex}` : undefined,
        status: payment.status, submittedById: userOf(payment.submittedBy), submittedAt: ts(payment.submittedAt), verifiedById: userOf(payment.verifiedBy),
        verifiedAt: ts(payment.verifiedAt), verifiedDate: payment.verifiedDate, decisionReason: payment.decisionReason,
        details: remap(without(payment, ["id", "contractId", "customerId", "purpose", "amountCentavos", "method", "paidDate", "countedDate", "referenceNo", "documentNo", "status", "submittedBy", "submittedAt", "verifiedBy", "verifiedAt", "verifiedDate", "decisionReason"]), ids),
      });
    }

    for (const membership of data.memberships) {
      const row = remap(without(membership, ["id", "customerId", "contractId", "createdAt"]), ids);
      ids.set(membership.id, insert("Membership", { ...row, customerId: ids.get(membership.customerId), contractId: ids.get(membership.contractId), createdAt: ts(membership.createdAt) }));
    }

    for (const commission of data.commissions) {
      insert("Commission", {
        saleId: ids.get(commission.saleId), contractId: ids.get(commission.contractId), recipientMemberId: memberIds.get(commission.recipientMemberId),
        recipientName: members.find((member) => member.id === commission.recipientMemberId)!.displayName, recipientDesignation: members.find((member) => member.id === commission.recipientMemberId)!.designation,
        product: commission.product ?? "VIP", role: commission.role ?? "DSC", stage: commission.stage ?? "stage1", basisCentavos: money(commission.basisCentavos), percentBp: commission.percentBp,
        amountCentavos: money(commission.amountCentavos), releaseDate: commission.releaseDate ?? commission.approvedAt?.slice(0, 10), status: commission.status,
        approvedById: userOf(commission.approvedBy), approvedAt: ts(commission.approvedAt),
        payoutReference: commission.payout ? `${commission.payout.reference}-H${runIndex}` : undefined, payoutMethod: commission.payout?.method, payoutDate: commission.payout?.payoutDate,
        payoutCountedDate: commission.payout?.countedDate, payoutProcessedById: userOf(commission.payout?.processedBy), payoutInitiatedAt: ts(commission.payout?.initiatedAt),
        payoutConfirmedAt: ts(commission.payout?.confirmedAt), payoutEvidenceFileName: commission.payout?.evidenceFileName, history: remap(commission.history, ids),
      });
    }

    for (const spend of data.resortSpends) {
      insert("ResortSpend", {
        membershipId: ids.get(spend.membershipId), venueId: spend.venueId ? outletIds.get(spend.venueId) : undefined, date: spend.date,
        grossCentavos: money(spend.grossCentavos ?? spend.amountCentavos), excludedCentavos: money(spend.excludedCentavos ?? 0), amountCentavos: money(spend.amountCentavos),
        status: spend.status, verificationRef: spend.verificationRef ? `${spend.verificationRef}-H${runIndex}` : undefined, holder: spend.holder,
        description: spend.description, enteredById: userOf(spend.enteredBy), approvedById: userOf(spend.approvedBy), approvedDate: spend.approvedDate,
      });
    }
  }

  // --------------------------------------------------------------------------- Property sales (IGP)
  const ids = new Map<string, string>();
  const catalog = seedIgpCatalog();
  for (const item of catalog.projects) ids.set(item.id, insert("IgpProject", { name: markNames ? `Sample ${item.name}` : item.name, location: item.location, status: item.status }));
  for (const item of catalog.units) ids.set(item.id, insert("IgpUnit", { projectId: ids.get(item.projectId), unitOrLot: item.unitOrLot, propertyOwner: item.propertyOwner, status: item.status }));
  const buyers: Array<[alias: string, first: string, last: string, owner: string]> = [
    ["cust-b9", "Andrea", "Mercado", "mem-svd-b"], ["cust-a20", "Benedict", "Salonga", "mem-svd-a"], ["cust-c7", "Carmela", "Ocampo", "mem-svd-c"],
  ];
  for (const [index, [alias, first, last, owner]] of buyers.entries()) {
    const email = `history.igp.${index}@${SAMPLE_EMAIL_DOMAIN}`;
    const year = today.slice(0, 4);
    customerSequence.set(year, (customerSequence.get(year) ?? 0) + 1);
    const createdAt = clock.ago(150);
    ids.set(alias, insert("Customer", {
      displayName: named(first, last), branchId: members.find((member) => member.id === owner)!.branchId, ownerMemberId: memberIds.get(owner), status: "approved",
      customerNumber: formatCustomerId(year, customerSequence.get(year)!), normalizedEmail: email, normalizedName: `${first.toLowerCase()}|${last.toLowerCase()}`,
      createdOn: customerCreatedOn(createdAt), listRank: customerListRank("approved"), profile: { firstName: first, ...(markNames ? { middleName: "Sample" } : {}), lastName: last, email, createdAt },
    }));
  }
  const igp = buildIgp(clock, members, [], 1, 1);
  for (const sale of igp.sales) ids.set(sale.id, newId());
  for (const sale of igp.sales) {
    const own = igp.payments.filter((payment) => payment.contractId === sale.id).map((payment) => (payment.status === "verified" ? { ...payment, countedDate: payment.paidDate } : payment));
    const details = without(sale, ["id", "customerId", "projectId", "unitId", "priceCentavos", "scheme", "termMonths", "clauses", "date", "sellerMemberId", "referrerMemberId", "seriesNumber", "sequence", "status", "createdBy", "approvedBy", "closedDealDate", "stage1Date", "fullPaymentDate"]);
    rows.push({ type: "IgpSale", data: clean({
      id: ids.get(sale.id),
      customerId: ids.get(sale.customerId), projectId: ids.get(sale.projectId), unitId: ids.get(sale.unitId), priceCentavos: money(sale.priceCentavos),
      scheme: sale.scheme, termMonths: sale.termMonths, clauses: sale.clauses, date: sale.date, sellerMemberId: memberIds.get(sale.sellerMemberId),
      referrerMemberId: sale.referrerMemberId ? memberIds.get(sale.referrerMemberId) : undefined, seriesNumber: sale.seriesNumber, sequence: sale.sequence,
      status: sale.status, createdById: userOf(sale.createdBy), approvedById: userOf(sale.approvedBy), details: remap({ ...details, receipts: own }, ids),
    }) });
  }
  for (const item of igp.buyerMemberships) {
    insert("IgpBuyerMembership", { saleId: ids.get(item.saleId), seriesNumber: item.seriesNumber, customerId: ids.get(item.customerId), tier: item.tier ?? DEFAULT_IGP_GRANT_TIER_RULES[0].tier, grantSignedDate: item.grantSignedDate, status: item.status, stayPoints: item.stayPoints });
  }
  for (const commission of igp.commissions) {
    insert("Commission", {
      igpSaleId: ids.get(commission.saleId), recipientMemberId: memberIds.get(commission.recipientMemberId), recipientName: commission.recipientName,
      recipientDesignation: commission.recipientDesignation, product: "IGP", role: commission.role, stage: commission.stage, basisCentavos: money(commission.basisCentavos),
      percentBp: commission.percentBp, amountCentavos: money(commission.amountCentavos), releaseDate: commission.releaseDate, status: commission.status, history: remap(commission.history, ids),
    });
  }

  const accreditations = igp.accreditations.map((record) => clean({ id: newId(), memberId: memberIds.get(record.memberId), number: record.number, approvedDate: record.approvedDate, validUntil: record.validUntil }));
  const count = (pick: (run: (typeof runs)[number]["data"]) => unknown[]) => runs.reduce((sum, run) => sum + pick(run.data).length, 0);
  const summary = {
    from: runs[0].data.sales.map((sale) => sale.recordedDate).sort()[0], to: today,
    customers: count((d) => d.customers), contracts: count((d) => d.contracts), sales: count((d) => d.sales), payments: count((d) => d.payments),
    memberships: count((d) => d.memberships), commissions: count((d) => d.commissions), resortBills: count((d) => d.resortSpends),
  };
  return { rows, summary, igpAccreditations: accreditations, sellerIds: new Set(memberIds.values()) };
}
