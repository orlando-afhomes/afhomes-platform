import "server-only";
import type {
  ExtraYearsPreviewRow, VipRequestAction, VipRequestKind, VipRequestResult, VipRequestRow, VipRequestsOverview,
} from "@/data/contracts/vip-requests";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import { EMAIL_PATTERN } from "@/modules/customers/rules";
import type { Customer } from "@/modules/customers/types";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { computeValidityEnd } from "@/modules/membership/rules";
import type { CardState, Membership } from "@/modules/membership/types";
import type { PointsBucket } from "@/modules/redemption/types";
import { trancheAvailable } from "@/modules/stay-points/engine";
import { validateMobileNumber } from "@/shared/forms/validation/contact";
import { addDaysToDate } from "@/shared/lib/dates";
import { humanize } from "@/shared/lib/humanize";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll } from "@/server/db";
import { loadProducts } from "@/server/repositories/catalog";
import { customerColumns, loadContract, loadCustomer, loadCustomers, loadLedgerEntries, loadMembership, loadMembershipForContract, loadMemberships } from "@/server/repositories/records";
import { withDeemedClaim } from "@/server/services/card-claim";
import { assertSecondPerson, conflict, invalid, newId, notFound, today, transact, versionedUpdate, type AuditSpec } from "@/server/services/common";
import { NOTICE_ID_PATTERN, downloadNoticeFile, statNoticeFile, storeNoticeFile } from "@/server/storage";
import { ledgerOf } from "@/server/services/stay-ledger";
import { movementOf } from "@/server/services/vip-work/movement";

/** Extra card years stay off on the live site until the company's signed notice exists. */
const extraYearsEnabled = () => process.env.AFHOMES_EXTRA_YEARS_LIVE === "true" || Boolean(process.env.DATA_CONNECT_EMULATOR_HOST);

type Change = { from: string | null; to: string };
type Payload = {
  membershipId: string;
  years?: number; notice?: string; noticeName?: string;
  tranche?: number; bucket?: PointsBucket; points?: number;
  customerId?: string; mobile?: Change; email?: Change;
  weekday?: number; weekend?: number;
};
type RequestRow = {
  id: string; contract: { id: string } | null; kind: VipRequestKind; status: VipRequestRow["status"]; payload: Payload;
  reason: string; proofReference: string; requestedByUser: string; decision: { note?: string } | null; createdAt: string;
};
const FIELDS = "id contract { id } kind status payload reason proofReference requestedByUser decision createdAt";
const KINDS = '["extra_years", "points_correction", "contact_change", "upgrade_credit"]';

const allRequests = () => listAll<RequestRow>("vipServiceRequests", FIELDS, { where: `{ kind: { in: ${KINDS} } }`, orderBy: "[{ createdAt: DESC }, { id: ASC }]" });

async function visible(actor: Actor, membershipId: string) {
  const membership = await loadMembership(membershipId);
  if (!membership) throw notFound("Membership");
  const found = await loadContract(membership.contractId);
  if (!found || !canSeeContractRecord(actor.identity, found.contract)) throw notFound("Membership");
  return { membership, contract: found.contract };
}

/** The membership version is bumped with every request and decision, so two at once never both pass the checks. */
const touch = (membership: Membership, state: CardState | null = null) => ({
  definitions: ["$member: UUID!", "$v: Int!", "$state: Any!"],
  field: versionedUpdate("membership", "member", "member", "v", "cardState: $state"),
  variables: { member: membership.id, v: membership.version ?? 0, state: state ?? membership.cardState ?? { issueNumber: 1 } },
});

async function insertRequest(actor: Actor, membership: Membership, kind: VipRequestKind, payload: Payload, reason: string, reference: string, action: string, value: { previousValue: string; newValue: string }) {
  const id = newId();
  const bump = touch(membership);
  await transact(actor, {
    variableDefinitions: [...bump.definitions, "$d: VipServiceRequest_Data!"].join(", "),
    fields: `${bump.field}\nrequest: vipServiceRequest_insert(data: $d)`,
    variables: { ...bump.variables, d: { id, contractId: membership.contractId, kind, status: "pending", payload, reason, proofReference: reference, requestedByUser: actor.userId } },
    audit: [{ action, entityType: "membership", entityId: membership.id, details: { module: "membership", displayReference: membership.cardId, ...value, reason: `${reason} Reference: ${reference}`, relatedRecordIds: [id] } }],
  });
}

function readable(row: RequestRow): { change: string; from: string; to: string } {
  const { payload } = row;
  if (row.kind === "extra_years") return { change: `${payload.years} extra card year(s)`, from: "", to: "" };
  if (row.kind === "points_correction") {
    return { change: `Year ${payload.tranche} ${humanize(payload.bucket ?? "")} points ${payload.points! > 0 ? "+" : ""}${payload.points}`, from: "", to: "" };
  }
  if (row.kind === "upgrade_credit") return { change: `Upgrade points: ${payload.weekday} weekday, ${payload.weekend} weekend`, from: "", to: "" };
  const parts = [["Mobile", payload.mobile], ["Email", payload.email]] as const;
  const changed = parts.filter((part): part is readonly ["Mobile" | "Email", Change] => Boolean(part[1]));
  return {
    change: changed.map(([label]) => label).join(" and "),
    from: changed.map(([, value]) => value.from || "none").join(", "),
    to: changed.map(([, value]) => value.to).join(", "),
  };
}

export async function list(actor: Actor): Promise<VipRequestsOverview> {
  requireModuleAction(actor, "membership", "view");
  if (!hasOperationPermission(actor.identity, "vip.change.approve")) requireOperation(actor, "vip.change.request");
  const [rows, memberships, customers] = await Promise.all([allRequests(), loadMemberships(), loadCustomers()]);
  const items: VipRequestRow[] = [];
  for (const row of rows) {
    const membership = memberships.find((item) => item.id === row.payload.membershipId);
    if (!membership) continue;
    const found = await loadContract(membership.contractId);
    if (!found || !canSeeContractRecord(actor.identity, found.contract)) continue;
    const text = readable(row);
    if (row.kind === "extra_years") {
      // Before approval: what the card shows now and would show. After: what was recorded.
      const end = membership.validityEndDate;
      if (row.status === "pending" && end) Object.assign(text, { from: end, to: computeValidityEnd(addDaysToDate(end, 1)!, row.payload.years!)! });
      else {
        const done = membership.cardState?.extensions?.find((item) => item.requestId === row.id);
        if (done) Object.assign(text, { from: done.from ?? "", to: done.to ?? "" });
      }
    }
    items.push({
      id: row.id, kind: row.kind, status: row.status, membershipId: membership.id,
      customerName: customers.find((item) => item.id === membership.customerId)?.displayName ?? "Unknown customer",
      vipNumber: membership.cardId ?? "", ...text, reason: row.reason, reference: row.proofReference,
      // Requests made before the upload hold a typed notice number and have no file.
      noticeId: row.payload.notice && NOTICE_ID_PATTERN.test(row.payload.notice) ? row.payload.notice : null,
      requestedBy: row.requestedByUser, decisionNote: row.decision?.note ?? null, createdAt: row.createdAt,
    });
  }
  return { extraYearsEnabled: extraYearsEnabled(), items };
}

/** Why a card cannot take these extra years; null when it can. */
function yearsBlocked(membership: Membership, contract: Contract, notice: string, requests: RequestRow[]): string | null {
  if (membership.status !== "active" || !membership.cardId) return "The card is not active.";
  if (contract.replacedByContractId) return "The card was upgraded or replaced.";
  if (membership.validityEndDate && membership.validityEndDate < today()) return "The card has already ended.";
  const used = requests.some((row) => row.kind === "extra_years" && row.status !== "rejected" && row.payload.membershipId === membership.id
    && row.payload.notice === notice);
  return used ? "This notice was already used on this card." : null;
}

const newEnd = (membership: Membership, years: number) =>
  membership.validityEndDate ? computeValidityEnd(addDaysToDate(membership.validityEndDate, 1)!, years) : null;

export async function uploadNotice(actor: Actor, bytes: Buffer, fileName: string | null) {
  requireModuleAction(actor, "membership", "view");
  requireOperation(actor, "vip.change.request");
  if (!extraYearsEnabled()) throw conflict("extra_years_off", "Extra card years are not switched on yet.");
  return storeNoticeFile(actor, bytes, fileName);
}

export async function downloadNotice(actor: Actor, noticeId: string) {
  requireModuleAction(actor, "membership", "view");
  if (!hasOperationPermission(actor.identity, "vip.change.approve")) requireOperation(actor, "vip.change.request");
  return downloadNoticeFile(noticeId);
}

/** Returns the file name of the uploaded notice. */
async function checkYears(years: number, notice: string): Promise<string> {
  if (!extraYearsEnabled()) throw conflict("extra_years_off", "Extra card years are not switched on yet.");
  if (!Number.isInteger(years) || years < 1 || years > 20) throw invalid("Enter 1 to 20 extra years.", { years: "Enter 1 to 20." });
  if (!NOTICE_ID_PATTERN.test(notice)) throw invalid("Upload the signed notice.", { notice: "Upload the signed notice." });
  return (await statNoticeFile(notice)).fileName;
}

async function previewYears(actor: Actor, input: Extract<VipRequestAction, { action: "preview-years" }>): Promise<ExtraYearsPreviewRow[]> {
  await checkYears(input.years, input.notice);
  if (!input.membershipId && !input.productCodes.length) throw invalid("Choose at least one card level.", { productCodes: "Choose a card level." });
  const [memberships, customers, products, requests] = await Promise.all([loadMemberships(), loadCustomers(), loadProducts(), allRequests()]);
  const rows: ExtraYearsPreviewRow[] = [];
  for (const stored of memberships) {
    if (!stored.cardId) continue;
    if (input.membershipId ? stored.id !== input.membershipId : !input.productCodes.includes(stored.productCode)) continue;
    const found = await loadContract(stored.contractId);
    if (!found || !canSeeContractRecord(actor.identity, found.contract)) continue;
    const membership = await withDeemedClaim(actor, stored);
    const skipped = yearsBlocked(membership, found.contract, input.notice, requests);
    rows.push({
      membershipId: membership.id, vipNumber: membership.cardId!,
      customerName: customers.find((item) => item.id === membership.customerId)?.displayName ?? "Unknown customer",
      level: products.find((item) => item.code === membership.productCode)?.name ?? membership.productCode,
      from: membership.validityEndDate, to: skipped ? null : newEnd(membership, input.years), skipped,
    });
  }
  return rows;
}

async function requestYears(actor: Actor, input: Extract<VipRequestAction, { action: "request-years" }>): Promise<number> {
  const noticeName = await checkYears(input.years, input.notice);
  const reason = input.reason.trim();
  const notice = input.notice;
  if (!reason) throw invalid("Enter the reason.", { reason: "Enter the reason." });
  if (!input.membershipIds.length) throw invalid("Choose at least one card.");
  let done = 0;
  for (const id of new Set(input.membershipIds)) {
    const { membership, contract } = await visible(actor, id);
    // Read after the membership, so a request saved in between fails the version check.
    if (yearsBlocked(membership, contract, notice, await allRequests())) continue;
    await insertRequest(actor, membership, "extra_years", { membershipId: id, years: input.years, notice, noticeName }, reason, noticeName,
      BUSINESS_AUDIT_ACTIONS.EXTRA_YEARS_REQUESTED, { previousValue: membership.validityEndDate ?? "not claimed", newValue: `+${input.years} year(s)` });
    done += 1;
  }
  if (!done) throw conflict("nothing_to_add", "None of these cards can take this notice.");
  return done;
}

/** The released gift a correction changes, and what is still unused of it. */
async function correctable(actor: Actor, membership: Membership, contract: Contract, tranche: number, bucket: PointsBucket) {
  if (membership.validityEndDate && membership.validityEndDate < today()) throw conflict("card_ended", "The card has ended, so its points cannot be corrected.");
  const ledger = await ledgerOf(actor, membership, contract);
  const release = ledger?.entries.find((entry) => entry.tranche === tranche && entry.bucket === bucket && (entry.type === "release" || entry.type === "waiver_release"));
  if (!ledger || !release) throw conflict("not_released", "Choose a yearly gift that was already given.");
  return trancheAvailable(release, ledger.entries, await movementOf(membership.id));
}

async function requestPoints(actor: Actor, input: Extract<VipRequestAction, { action: "request-points" }>): Promise<number> {
  const { membership, contract } = await visible(actor, input.membershipId);
  const reason = input.reason.trim();
  const reference = input.reference.trim();
  if (!reason) throw invalid("Enter the reason.", { reason: "Enter the reason." });
  if (!reference) throw invalid("Enter the supporting document.", { reference: "Enter the supporting document." });
  if (!Number.isInteger(input.points) || !input.points || Math.abs(input.points) > 10_000_000) throw invalid("Enter the points to add or take away.", { points: "Enter a whole number." });
  const available = await correctable(actor, membership, contract, input.tranche, input.bucket);
  if (available + input.points < 0) throw invalid(`Only ${available} points can be taken away.`, { points: "The balance cannot go below zero." });
  const current = (await loadMembership(membership.id))!;
  await insertRequest(actor, current, "points_correction", { membershipId: membership.id, tranche: input.tranche, bucket: input.bucket, points: input.points }, reason, reference,
    BUSINESS_AUDIT_ACTIONS.POINTS_CORRECTION_REQUESTED, { previousValue: String(available), newValue: String(available + input.points) });
  return 1;
}

async function requestContact(actor: Actor, input: Extract<VipRequestAction, { action: "request-contact" }>): Promise<number> {
  const { membership } = await visible(actor, input.membershipId);
  if (!membership.cardId) throw conflict("no_card", "The membership has no VIP Number.");
  const customer = await loadCustomer(membership.customerId);
  if (!customer) throw notFound("Customer");
  const mobile = input.mobile.trim();
  const email = input.email.trim();
  const reason = input.reason.trim();
  const idCheck = input.idCheck.trim();
  if (!reason) throw invalid("Enter the reason.", { reason: "Enter the reason." });
  if (!idCheck) throw invalid("Record the ID that was checked.", { idCheck: "Record the ID checked." });
  if (mobile && validateMobileNumber(mobile)) throw invalid(validateMobileNumber(mobile)!, { mobile: validateMobileNumber(mobile)! });
  if (email && !EMAIL_PATTERN.test(email)) throw invalid("Enter a valid email address.", { email: "Enter a valid email address." });
  const payload: Payload = { membershipId: membership.id, customerId: customer.id };
  if (mobile && normalizePhilippineMobile(mobile) !== normalizePhilippineMobile(customer.mobileNumber ?? "")) payload.mobile = { from: customer.mobileNumber ?? null, to: mobile };
  if (email && email.toLowerCase() !== (customer.email ?? "").toLowerCase()) payload.email = { from: customer.email ?? null, to: email };
  if (!payload.mobile && !payload.email) throw invalid("Enter a new mobile number or email.");
  if ((await allRequests()).some((row) => row.kind === "contact_change" && row.status === "pending" && row.payload.customerId === customer.id)) {
    throw conflict("change_pending", "A contact change for this customer is already waiting for approval.");
  }
  // The audit history names what changed, not the numbers or addresses themselves.
  await insertRequest(actor, membership, "contact_change", payload, reason, idCheck, BUSINESS_AUDIT_ACTIONS.CONTACT_CHANGE_REQUESTED,
    { previousValue: "current contact", newValue: [payload.mobile && "mobile", payload.email && "email"].filter(Boolean).join(" and ") });
  return 1;
}

/** Upgrade points wait for the approved Upgrade Agreement. */
const upgradeCreditEnabled = () => process.env.AFHOMES_UPGRADE_CREDIT_LIVE === "true" || Boolean(process.env.DATA_CONNECT_EMULATOR_HOST);

/** The held points of the card this one replaced; the credit is given once. */
async function upgradable(membership: Membership, contract: Contract): Promise<void> {
  if (!upgradeCreditEnabled()) throw conflict("upgrade_credit_off", "Upgrade points are not switched on yet.");
  const old = contract.replacesContractId ? await loadMembershipForContract(contract.replacesContractId) : null;
  if (!old || !(await loadLedgerEntries(old.id)).some((entry) => entry.type === "held")) throw conflict("nothing_held", "This card has no held points from an upgrade.");
  if (membership.status !== "active" || !membership.cardId) throw conflict("not_active", "The new card is not active.");
  if ((await loadLedgerEntries(membership.id)).some((entry) => entry.type === "carry_in" && entry.tranche === 0)) throw conflict("already_credited", "The upgrade points were already given.");
}

async function requestUpgrade(actor: Actor, input: Extract<VipRequestAction, { action: "request-upgrade" }>): Promise<number> {
  const { membership, contract } = await visible(actor, input.membershipId);
  const agreement = input.agreement.trim();
  const reason = input.reason.trim();
  if (!agreement) throw invalid("Enter the signed Upgrade Agreement.", { agreement: "Required." });
  if (!reason) throw invalid("Enter the reason.", { reason: "Enter the reason." });
  const amounts = [input.weekday, input.weekend];
  if (!amounts.every((value) => Number.isInteger(value) && value >= 0 && value <= 10_000_000) || !amounts.some(Boolean)) throw invalid("Enter the points written in the agreement.", { weekday: "Check the points." });
  await upgradable(membership, contract);
  if ((await allRequests()).some((row) => row.kind === "upgrade_credit" && row.status === "pending" && row.payload.membershipId === membership.id)) throw conflict("credit_pending", "Upgrade points are already waiting for approval.");
  await insertRequest(actor, membership, "upgrade_credit", { membershipId: membership.id, weekday: input.weekday, weekend: input.weekend }, reason, agreement,
    BUSINESS_AUDIT_ACTIONS.UPGRADE_CREDIT_REQUESTED, { previousValue: "held", newValue: `${input.weekday} weekday, ${input.weekend} weekend` });
  return 1;
}

const DECIDE = 'request: vipServiceRequest_updateMany(where: { id: { eq: $fix }, status: { eq: "pending" } }, data: { status: $status, decision: $decision }) @check(expr: "this == 1", message: "ALREADY_DECIDED")';
const DECIDE_DEFINITIONS = ["$fix: UUID!", "$status: String!", "$decision: Any!"];
const MARKERS = () => ({ ALREADY_DECIDED: conflict("already_decided", "This request was decided by someone else.") });

const APPROVED = {
  extra_years: BUSINESS_AUDIT_ACTIONS.EXTRA_YEARS_APPROVED,
  points_correction: BUSINESS_AUDIT_ACTIONS.POINTS_CORRECTION_APPROVED,
  contact_change: BUSINESS_AUDIT_ACTIONS.CONTACT_CHANGE_APPROVED,
  upgrade_credit: BUSINESS_AUDIT_ACTIONS.UPGRADE_CREDIT_APPROVED,
};
const REJECTED = {
  extra_years: BUSINESS_AUDIT_ACTIONS.EXTRA_YEARS_REJECTED,
  points_correction: BUSINESS_AUDIT_ACTIONS.POINTS_CORRECTION_REJECTED,
  contact_change: BUSINESS_AUDIT_ACTIONS.CONTACT_CHANGE_REJECTED,
  upgrade_credit: BUSINESS_AUDIT_ACTIONS.UPGRADE_CREDIT_REJECTED,
};

async function decideOne(actor: Actor, request: RequestRow, approved: boolean, note: string): Promise<void> {
  const { membership, contract } = await visible(actor, request.payload.membershipId);
  const decided = { fix: request.id, status: approved ? "approved" : "rejected", decision: { actorId: actor.userId, date: today(), note } };
  const audit: AuditSpec = {
    action: (approved ? APPROVED : REJECTED)[request.kind], entityType: "membership", entityId: membership.id,
    details: { module: "membership", displayReference: membership.cardId, newValue: readable(request).change, reason: note || request.reason, relatedRecordIds: [request.id] },
  };
  if (!approved) {
    await transact(actor, { variableDefinitions: DECIDE_DEFINITIONS.join(", "), fields: DECIDE, variables: decided, audit: [audit], markers: MARKERS() });
    return;
  }
  const { payload } = request;
  if (request.kind === "extra_years") {
    const noticeName = await checkYears(payload.years!, payload.notice!);
    const others = (await allRequests()).filter((row) => row.id !== request.id);
    const blocked = yearsBlocked(membership, contract, payload.notice!, others.filter((row) => row.status === "approved"));
    if (blocked) throw conflict("not_eligible", `${membership.cardId}: ${blocked} Reject this request.`);
    const end = newEnd(membership, payload.years!);
    const extension = { years: payload.years!, notice: noticeName, date: today(), requestId: request.id, from: membership.validityEndDate, to: end };
    const state: CardState = { issueNumber: 1, ...membership.cardState, extensions: [...(membership.cardState?.extensions ?? []), extension] };
    const bump = touch(membership, state);
    const field = end ? versionedUpdate("membership", "member", "member", "v", "cardState: $state, validityEndDate: $end") : bump.field;
    await transact(actor, {
      variableDefinitions: [...DECIDE_DEFINITIONS, ...bump.definitions, ...(end ? ["$end: Date!"] : [])].join(", "),
      fields: `${DECIDE}\n${field}`, variables: { ...decided, ...bump.variables, ...(end ? { end } : {}) },
      audit: [{ ...audit, details: { ...audit.details, previousValue: membership.validityEndDate ?? "not claimed", newValue: end ?? `+${payload.years} year(s) when claimed` } }],
      markers: MARKERS(),
    });
    return;
  }
  if (request.kind === "points_correction") {
    const available = await correctable(actor, membership, contract, payload.tranche!, payload.bucket!);
    if (available + payload.points! < 0) throw conflict("below_zero", `Only ${available} points are left to take away. Reject this request.`);
    const current = (await loadMembership(membership.id))!;
    const bump = touch(current);
    await transact(actor, {
      variableDefinitions: [...DECIDE_DEFINITIONS, ...bump.definitions, "$entry: StayPointsLedgerEntry_Data!"].join(", "),
      fields: `${DECIDE}\n${bump.field}\nentry: stayPointsLedgerEntry_insert(data: $entry)`,
      variables: { ...decided, ...bump.variables, entry: { membershipId: membership.id, tranche: payload.tranche, bucket: payload.bucket, type: `correction:${request.id}`, points: payload.points, date: today(), reference: `${request.proofReference} (${request.id.slice(0, 8)})`, actorId: actor.userId } },
      audit: [{ ...audit, details: { ...audit.details, previousValue: String(available), newValue: String(available + payload.points!) } }],
      markers: MARKERS(),
    });
    return;
  }
  if (request.kind === "upgrade_credit") {
    await upgradable(membership, contract);
    const rows = (["weekday", "weekend"] as const).filter((bucket) => payload[bucket]);
    const bump = touch(membership);
    await transact(actor, {
      variableDefinitions: [...DECIDE_DEFINITIONS, ...bump.definitions, ...rows.map((bucket) => `$${bucket}: StayPointsLedgerEntry_Data!`)].join(", "),
      fields: [DECIDE, bump.field, ...rows.map((bucket) => `${bucket}: stayPointsLedgerEntry_insert(data: $${bucket})`)].join("\n"),
      variables: { ...decided, ...bump.variables, ...Object.fromEntries(rows.map((bucket) => [bucket, { membershipId: membership.id, tranche: 0, bucket, type: "carry_in", points: payload[bucket], date: today(), reference: request.proofReference, actorId: actor.userId }])) },
      audit: [audit],
      markers: MARKERS(),
    });
    return;
  }
  const customer = await loadCustomer(payload.customerId!);
  if (!customer) throw notFound("Customer");
  if ((payload.mobile && (customer.mobileNumber ?? null) !== payload.mobile.from) || (payload.email && (customer.email ?? null) !== payload.email.from)) {
    throw conflict("contact_changed", "The contact changed after the request. Reject it and make a new one.");
  }
  const next: Customer = { ...customer, ...(payload.mobile ? { mobileNumber: payload.mobile.to } : {}), ...(payload.email ? { email: payload.email.to } : {}) };
  const { columns, profile } = customerColumns(next);
  await transact(actor, {
    variableDefinitions: [...DECIDE_DEFINITIONS, "$customer: UUID!", "$profile: Any!", "$email: String", "$mobile: String"].join(", "),
    fields: `${DECIDE}\ncustomer: customer_update(id: $customer, data: { profile: $profile, normalizedEmail: $email, normalizedMobile: $mobile })`,
    variables: { ...decided, customer: customer.id, profile, email: columns.normalizedEmail ?? null, mobile: columns.normalizedMobile ?? null },
    audit: [audit],
    markers: MARKERS(),
  });
}

/** Approves or rejects requests one by one, so one that cannot pass leaves the others decided. */
async function decide(actor: Actor, input: Extract<VipRequestAction, { action: "decide" }>): Promise<number> {
  requireOperation(actor, "vip.change.approve");
  const note = input.note.trim();
  if (!input.approved && !note) throw invalid("Enter why it is rejected.", { note: "Enter a reason." });
  const requests: RequestRow[] = [];
  for (const id of new Set(input.requestIds)) {
    const request = (await dbRead<{ vipServiceRequest: RequestRow | null }>(`query($id: UUID!) { vipServiceRequest(id: $id) { ${FIELDS} } }`, { id })).vipServiceRequest;
    if (!request || request.status !== "pending" || !(request.kind in APPROVED)) throw conflict("not_pending", "Choose a request that is waiting for approval.");
    assertSecondPerson(actor, request.requestedByUser, note);
    requests.push(request);
  }
  for (const request of requests) await decideOne(actor, request, input.approved, note);
  return requests.length;
}

export async function act(actor: Actor, input: VipRequestAction): Promise<VipRequestResult> {
  requireModuleAction(actor, "membership", "view");
  if (input.action === "decide") return { preview: [], done: await decide(actor, input) };
  requireOperation(actor, "vip.change.request");
  switch (input.action) {
    case "preview-years": return { preview: await previewYears(actor, input), done: 0 };
    case "request-years": return { preview: [], done: await requestYears(actor, input) };
    case "request-points": return { preview: [], done: await requestPoints(actor, input) };
    case "request-contact": return { preview: [], done: await requestContact(actor, input) };
    case "request-upgrade": return { preview: [], done: await requestUpgrade(actor, input) };
    default: throw invalid("Choose a valid VIP request.");
  }
}
