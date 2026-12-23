// Adds a year of backdated SAMPLE records on top of the local emulator. Nothing is wiped.
// Dry run: npm run db:sample:history   Write: npm run db:sample:history -- --apply
// `npm run db:sample:clear` removes the people and their records again.
// shortcut: no commission payout lists, so that db:sample:clear keeps working.
import { createSeedClock } from "@/data/seed/anchor";
import { buildBusiness, settleCommissions } from "@/data/seed/business";
import { buildPaymentSchemes, buildProducts } from "@/data/seed/catalog";
import { buildIgp } from "@/data/seed/igp";
import { SAMPLE_EMAIL_DOMAIN, isSampleEmail } from "@/data/seed/sample-marker";
import { assertSeedTarget } from "@/data/seed/target-guard";
import { customerCreatedOn, customerListRank } from "@/modules/customers/rules";
import { formatCustomerId } from "@/modules/customers/customer-number";
import { nextPaymentReference } from "@/modules/finance/payment-reference";
import { DEFAULT_IGP_GRANT_TIER_RULES, seedIgpCatalog } from "@/modules/igp/types";
import { buildVipNumber, vipMonthPrefix } from "@/modules/membership/rules";
import type { OrgMember } from "@/modules/organization/types";
import { centavosToInt64 } from "@/server/money";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";

const project = process.env.FIREBASE_PROJECT_ID ?? "";
const host = process.env.DATA_CONNECT_EMULATOR_HOST ?? "";
assertSeedTarget({ project, host });
const endpoint = `http://${host}/v1/projects/${project}/locations/${process.env.DATA_CONNECT_LOCATION ?? "asia-southeast1"}/services/${process.env.DATA_CONNECT_SERVICE_ID ?? "afhomes"}:executeGraphql`;
const apply = process.argv.includes("--apply");

type Json = Record<string, unknown>;
async function gql(query: string, variables?: Json): Promise<Json> {
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer owner" }, body: JSON.stringify({ query, variables }) });
  const body = (await response.json()) as { data?: Json; errors?: Array<{ message: string }> };
  if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join("; "));
  return body.data ?? {};
}
const clean = (value: Json) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Json;
async function insert(type: string, data: Json): Promise<string> {
  const table = type[0].toLowerCase() + type.slice(1);
  const result = await gql(`mutation($d: ${type}_Data!) { ${table}_insert(data: $d) }`, { d: clean(data) });
  return (result[`${table}_insert`] as { id?: string } | undefined)?.id ?? "";
}
const money = centavosToInt64;
const ts = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+08:00` : value);

// --------------------------------------------------------------------------- What is already there
type MemberRow = { id: string; displayName: string; designation: OrgMember["designation"]; branchId: string; parentId: string | null; normalizedEmail: string | null };
const existing = (await gql(`query {
  members { id displayName designation branchId parentId normalizedEmail }
  userAccounts { id email }
  customers { customerNumber normalizedEmail }
  contracts { vipMonth vipSequence }
  payments { referenceNo }
  outlets { id key }
  igpProjects { id }
}`)) as unknown as {
  members: MemberRow[]; userAccounts: { id: string; email: string }[]; customers: { customerNumber: string | null; normalizedEmail: string | null }[];
  contracts: { vipMonth: string | null; vipSequence: number | null }[]; payments: { referenceNo: string | null }[]; outlets: { id: string; key: string }[]; igpProjects: unknown[];
};
if (existing.customers.some((row) => row.normalizedEmail?.startsWith("history."))) throw new Error("History records are already there. Run `npm run db:sample:clear -- --apply` and reseed to start over.");
if (existing.igpProjects.length) throw new Error("Property projects already exist. Nothing was added.");

const memberByEmail = (name: string) => {
  const member = existing.members.find((row) => row.normalizedEmail === `${name}@${SAMPLE_EMAIL_DOMAIN}`);
  if (!member || !isSampleEmail(member.normalizedEmail)) throw new Error(`Sample member ${name} is missing. Nothing was added.`);
  return member;
};
const userByEmail = (name: string) => {
  const user = existing.userAccounts.find((row) => row.email === `${name}@${SAMPLE_EMAIL_DOMAIN}`);
  if (!user) throw new Error(`Sample account ${name} is missing. Nothing was added.`);
  return user.id;
};

// The demo builders name their sellers mem-svd-a and so on. Point those names at the three sample teams.
const ALIASES: Record<string, string> = {
  "mem-svd-a": "ramon.villareal", "mem-ssm-a": "sofia.aquino", "mem-sm-a": "miguel.navarro",
  "mem-ost-a1": "lucia.torres", "mem-ost-a2": "lucia.torres", "mem-ost-a3": "lucia.torres", "mem-ost-a4": "miguel.navarro",
  "mem-svd-b": "teresa.ramos", "mem-ssm-b": "paolo.santos", "mem-ost-b1": "karla.dizon", "mem-ost-b2": "karla.dizon",
  "mem-svd-c": "jose.lim", "mem-ssm-c": "anna.flores", "mem-sm-c": "marco.salazar", "mem-ost-c1": "marco.salazar",
};
const memberIds = new Map(Object.entries(ALIASES).map(([alias, name]) => [alias, memberByEmail(name).id]));
const aliasOf = (id: string | null) => Object.keys(ALIASES).find((alias) => memberIds.get(alias) === id) ?? null;
const members = Object.keys(ALIASES).map((alias) => {
  const row = memberByEmail(ALIASES[alias]);
  return { id: alias, displayName: row.displayName, designation: row.designation, branchId: row.branchId, parentId: aliasOf(row.parentId), status: "active", teamName: "" } as unknown as OrgMember;
});

const admin = userByEmail("antonio.reyes");
const clerk = userByEmail("beatriz.lopez");
const finance = userByEmail("diana.cruz");
const userIds = new Map<string, string>([["dev-admin", admin], ["dev-super-admin", admin], ["dev-finance", finance], ["dev-clerk", clerk], ["dev-gsd", userByEmail("carlos.mendoza")]]);
const userOf = (id: unknown) => (id ? userIds.get(id as string) ?? clerk : undefined);
const outletIds = new Map(existing.outlets.map((row) => [row.key, row.id]));

/** Replaces every seed id (member, user, record, VIP Number) found anywhere in a value. */
const remap = <T>(value: T, ids: Map<string, string>): T => {
  if (typeof value === "string") return (ids.get(value) ?? memberIds.get(value) ?? userIds.get(value) ?? value) as T;
  if (Array.isArray(value)) return value.map((item) => remap(item, ids)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remap(item, ids)])) as T;
  return value;
};
const without = (source: object, keys: string[]) => Object.fromEntries(Object.entries(source).filter(([key]) => !keys.includes(key)));

// --------------------------------------------------------------------------- Build
const today = createSeedClock().today;
const clock = createSeedClock(today);
const earlier = createSeedClock(clock.ago(180));
const products = buildProducts();
const schemes = buildPaymentSchemes();
const runs = [earlier, clock].map((at) => ({ at, data: buildBusiness(at, members, products, schemes) }));

// One payout history for both halves: every month before this one is closed, the latest only partly paid.
const thisMonth = today.slice(0, 7);
const closedMonths = Array.from({ length: 24 }, (_, index) => clock.addMonths(`${thisMonth}-01`, index - 24).slice(0, 7));
for (const run of runs) settleCommissions(clock, run.data.commissions, { months: closedMonths, paidThrough: closedMonths.at(-2)!, latest: closedMonths.at(-1)! });

const count = (pick: (run: (typeof runs)[number]["data"]) => unknown[]) => runs.reduce((sum, run) => sum + pick(run.data).length, 0);
console.log("History to add:", {
  from: runs[0].data.sales.map((sale) => sale.recordedDate).sort()[0], to: today,
  customers: count((d) => d.customers), contracts: count((d) => d.contracts), sales: count((d) => d.sales), payments: count((d) => d.payments),
  memberships: count((d) => d.memberships), commissions: count((d) => d.commissions), resortBills: count((d) => d.resortSpends),
});
if (!apply) {
  console.log("Dry run only. Re-run with --apply to add the records.");
  process.exit(0);
}

// --------------------------------------------------------------------------- Insert
const vipSequence = new Map<string, number>();
for (const row of existing.contracts) if (row.vipMonth) vipSequence.set(row.vipMonth, Math.max(vipSequence.get(row.vipMonth) ?? 0, row.vipSequence ?? 0));
const customerSequence = new Map<string, number>();
for (const row of existing.customers) {
  const [year, number] = (row.customerNumber ?? "").split("-");
  if (number) customerSequence.set(year, Math.max(customerSequence.get(year) ?? 0, Number(number)));
}
const references: { referenceNo?: string | null }[] = [...existing.payments];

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
    Object.assign(profile, { lastName, email });
    ids.set(customer.id, await insert("Customer", {
      displayName: `${firstName} ${lastName}`, branchId: ownerBranch(customer.ownerMemberId!), ownerMemberId: memberIds.get(customer.ownerMemberId!),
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
    ids.set(contract.id, await insert("Contract", {
      customerId: ids.get(contract.customerId), productCode: contract.productCode, priceCentavos: money(contract.priceCentavos),
      classification: contract.classification, status: contract.status, raNumber: vipNumber, vipNumber, vipMonth: month, vipSequence: sequence,
      signedAgreementRecordedDate: contract.signedAgreementRecordedDate, sellerMemberId: memberIds.get(contract.sellerMemberId!), createdAt: ts(contract.createdAt), details,
    }));
  }

  for (const sale of data.sales) {
    const id = await insert("Sale", {
      contractId: ids.get(sale.contractId), customerId: ids.get(sale.customerId), productCode: sale.productCode, branchId: sale.branchId,
      valueCentavos: money(sale.valueCentavos), recordedDate: sale.recordedDate, sellerMemberId: memberIds.get(sale.sellerMemberId!),
      referrerMemberId: sale.referrerMemberId ? memberIds.get(sale.referrerMemberId) : undefined, status: sale.status,
      approvedById: userOf(sale.approval?.approvedBy), approvedAt: ts(sale.approval?.approvedAt), confirmedDate: sale.confirmedDate,
      details: remap(without(sale, ["id", "contractId", "customerId", "productCode", "branchId", "valueCentavos", "recordedDate", "approval", "sellerMemberId", "referrerMemberId", "status", "confirmedDate", "adjustments"]), ids),
    });
    ids.set(sale.id, id);
    for (const adjustment of sale.adjustments) {
      await insert("SaleAdjustment", { saleId: id, date: adjustment.date, amountCentavos: money(adjustment.amountCentavos), kind: adjustment.kind, reason: adjustment.reason, actorId: userOf(adjustment.actorId) });
    }
  }

  for (const payment of data.payments) {
    const referenceNo = nextPaymentReference(references, payment.paidDate);
    references.push({ referenceNo });
    await insert("Payment", {
      contractId: ids.get(payment.contractId), customerId: ids.get(payment.customerId), purpose: payment.purpose, amountCentavos: money(payment.amountCentavos),
      method: payment.method, paidDate: payment.paidDate, countedDate: payment.countedDate ?? (payment.status === "verified" ? payment.paidDate : undefined), referenceNo, documentNo: payment.documentNo ? `${payment.documentNo}-H${runIndex}` : undefined,
      status: payment.status, submittedById: userOf(payment.submittedBy), submittedAt: ts(payment.submittedAt), verifiedById: userOf(payment.verifiedBy),
      verifiedAt: ts(payment.verifiedAt), verifiedDate: payment.verifiedDate, decisionReason: payment.decisionReason,
      details: remap(without(payment, ["id", "contractId", "customerId", "purpose", "amountCentavos", "method", "paidDate", "countedDate", "referenceNo", "documentNo", "status", "submittedBy", "submittedAt", "verifiedBy", "verifiedAt", "verifiedDate", "decisionReason"]), ids),
    });
  }

  for (const membership of data.memberships) {
    const row = remap(without(membership, ["id", "customerId", "contractId", "createdAt"]), ids);
    ids.set(membership.id, await insert("Membership", { ...row, customerId: ids.get(membership.customerId), contractId: ids.get(membership.contractId), createdAt: ts(membership.createdAt) }));
  }

  for (const commission of data.commissions) {
    await insert("Commission", {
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
    await insert("ResortSpend", {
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
for (const item of catalog.projects) ids.set(item.id, await insert("IgpProject", { name: item.name, location: item.location, status: item.status }));
for (const item of catalog.units) ids.set(item.id, await insert("IgpUnit", { projectId: ids.get(item.projectId), unitOrLot: item.unitOrLot, propertyOwner: item.propertyOwner, status: item.status }));
const buyers: Array<[alias: string, first: string, last: string, owner: string]> = [
  ["cust-b9", "Andrea", "Mercado", "mem-svd-b"], ["cust-a20", "Benedict", "Salonga", "mem-svd-a"], ["cust-c7", "Carmela", "Ocampo", "mem-svd-c"],
];
for (const [index, [alias, first, last, owner]] of buyers.entries()) {
  const email = `history.igp.${index}@${SAMPLE_EMAIL_DOMAIN}`;
  const year = today.slice(0, 4);
  customerSequence.set(year, (customerSequence.get(year) ?? 0) + 1);
  const createdAt = clock.ago(150);
  ids.set(alias, await insert("Customer", {
    displayName: `${first} ${last}`, branchId: members.find((member) => member.id === owner)!.branchId, ownerMemberId: memberIds.get(owner), status: "approved",
    customerNumber: formatCustomerId(year, customerSequence.get(year)!), normalizedEmail: email, normalizedName: `${first.toLowerCase()}|${last.toLowerCase()}`,
    createdOn: customerCreatedOn(createdAt), listRank: customerListRank("approved"), profile: { firstName: first, lastName: last, email, createdAt },
  }));
}
const igp = buildIgp(clock, members, [], 1, 1);
for (const record of igp.accreditations) await insert("IgpAccreditation", { memberId: memberIds.get(record.memberId), number: record.number, approvedDate: record.approvedDate, validUntil: record.validUntil });
for (const sale of igp.sales) {
  const own = igp.payments.filter((payment) => payment.contractId === sale.id).map((payment) => (payment.status === "verified" ? { ...payment, countedDate: payment.paidDate } : payment));
  const details = without(sale, ["id", "customerId", "projectId", "unitId", "priceCentavos", "scheme", "termMonths", "clauses", "date", "sellerMemberId", "referrerMemberId", "seriesNumber", "sequence", "status", "createdBy", "approvedBy", "closedDealDate", "stage1Date", "fullPaymentDate"]);
  ids.set(sale.id, await insert("IgpSale", {
    customerId: ids.get(sale.customerId), projectId: ids.get(sale.projectId), unitId: ids.get(sale.unitId), priceCentavos: money(sale.priceCentavos),
    scheme: sale.scheme, termMonths: sale.termMonths, clauses: sale.clauses, date: sale.date, sellerMemberId: memberIds.get(sale.sellerMemberId),
    referrerMemberId: sale.referrerMemberId ? memberIds.get(sale.referrerMemberId) : undefined, seriesNumber: sale.seriesNumber, sequence: sale.sequence,
    status: sale.status, createdById: userOf(sale.createdBy), approvedById: userOf(sale.approvedBy), details: remap({ ...details, receipts: own }, ids),
  }));
}
// Reissued sales and receipts point at each other, so rewrite the details once every id is known.
for (const sale of igp.sales) {
  const own = igp.payments.filter((payment) => payment.contractId === sale.id).map((payment) => (payment.status === "verified" ? { ...payment, countedDate: payment.paidDate } : payment));
  const details = without(sale, ["id", "customerId", "projectId", "unitId", "priceCentavos", "scheme", "termMonths", "clauses", "date", "sellerMemberId", "referrerMemberId", "seriesNumber", "sequence", "status", "createdBy", "approvedBy", "closedDealDate", "stage1Date", "fullPaymentDate"]);
  await gql(`mutation($id: UUID!, $d: Any) { igpSale_update(id: $id, data: { details: $d }) }`, { id: ids.get(sale.id), d: remap({ ...details, receipts: own }, ids) });
}
for (const item of igp.buyerMemberships) {
  await insert("IgpBuyerMembership", { saleId: ids.get(item.saleId), seriesNumber: item.seriesNumber, customerId: ids.get(item.customerId), tier: item.tier ?? DEFAULT_IGP_GRANT_TIER_RULES[0].tier, grantSignedDate: item.grantSignedDate, status: item.status, stayPoints: item.stayPoints });
}
for (const commission of igp.commissions) {
  await insert("Commission", {
    igpSaleId: ids.get(commission.saleId), recipientMemberId: memberIds.get(commission.recipientMemberId), recipientName: commission.recipientName,
    recipientDesignation: commission.recipientDesignation, product: "IGP", role: commission.role, stage: commission.stage, basisCentavos: money(commission.basisCentavos),
    percentBp: commission.percentBp, amountCentavos: money(commission.amountCentavos), releaseDate: commission.releaseDate, status: commission.status, history: remap(commission.history, ids),
  });
}

// --------------------------------------------------------------------------- Leader allowances
// Sample leaders were appointed mid-year; move their start to January so every month has figures.
const profiles = (await gql(`query { payrollProfiles { member { id } appointmentDate } }`)).payrollProfiles as { member: { id: string }; appointmentDate: string | null }[];
const sampleIds = new Set(memberIds.values());
for (const profile of profiles) {
  if (!sampleIds.has(profile.member.id)) continue;
  await gql(`mutation($m: UUID!, $d: Date!) { payrollProfile_update(key: { memberId: $m }, data: { appointmentDate: $d }) }`, { m: profile.member.id, d: `${today.slice(0, 4)}-01-01` });
}
console.log("Added.");
