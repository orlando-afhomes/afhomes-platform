import "server-only";
import { getAuth } from "firebase-admin/auth";
import { activeRoles } from "@/modules/identity/active-roles";
import type { Actor } from "@/server/auth/actor";
import { ApiError } from "@/server/api/errors";
import { dbRead, dbWrite, listAll, uniqueViolation } from "@/server/db";
import { getAdminApp } from "@/server/firebase-admin";
import { customerIdentityFileOf, deleteCustomerIdentityFiles, deletePaymentEvidenceFile, deleteSellerAvatarFile, deleteStaffAvatarFile, staffAvatarFileOf } from "@/server/storage";
import { newId, nowIso, transact } from "@/server/services/common";
import { int64ToCentavos } from "@/server/money";
import { formatPeso } from "@/shared/lib/money";
import { adjustPayment } from "@/server/services/payments";
import type { PurgePreview, PurgeRecordView, PurgeSettings, PurgeType } from "@/modules/data-cleanup/types";

const SETTINGS_KEY = "data-cleanup";
const BULK_CAP = 50;
const isSuperAdmin = (actor: Actor) => activeRoles(actor.identity).includes("super_admin");
const requireSuperAdmin = (actor: Actor) => {
  if (!isSuperAdmin(actor)) throw new ApiError(403, "forbidden", "Permanent delete is available only to the Super Administrator.");
};

async function settingsRow(): Promise<{ id: string; testingMode: boolean; updatedAt: string | null } | null> {
  const result = await dbRead<{ purgeSettingss: Array<{ id: string; testingMode: boolean; updatedAt: string | null }> }>(
    `query { purgeSettingss(where: { key: { eq: "${SETTINGS_KEY}" } }, limit: 1) { id testingMode updatedAt } }`,
  );
  return result.purgeSettingss[0] ?? null;
}

export async function getPurgeSettings(actor: Actor): Promise<PurgeSettings> {
  requireSuperAdmin(actor);
  await resumePendingPurgeJobs(actor).catch(() => undefined);
  const row = await settingsRow();
  return { testingMode: row?.testingMode ?? false, updatedAt: row?.updatedAt ?? null };
}

export async function setTestingMode(actor: Actor, testingMode: boolean): Promise<PurgeSettings> {
  requireSuperAdmin(actor);
  const row = await settingsRow();
  const data = { testingMode, updatedById: actor.userId, updatedAt: nowIso() };
  await transact(actor, {
    variableDefinitions: row ? "$id: UUID!, $d: PurgeSettings_Data!" : "$d: PurgeSettings_Data!",
    fields: row ? "settings: purgeSettings_update(id: $id, data: $d)" : "settings: purgeSettings_insert(data: $d)",
    variables: row ? { id: row.id, d: data } : { d: { id: newId(), key: SETTINGS_KEY, ...data } },
    audit: [],
  });
  return { testingMode, updatedAt: data.updatedAt };
}

async function requireTestingMode(actor: Actor): Promise<void> {
  requireSuperAdmin(actor);
  const row = await settingsRow();
  if (!row?.testingMode) throw new ApiError(403, "testing_mode_off", "Permanent delete is off. Turn on Testing mode in Settings first.");
}

type PurgeJobPayload = {
  customerProfile?: Record<string, unknown> | null;
  paymentDetails?: Array<Record<string, unknown> | null>;
  memberProfile?: Record<string, unknown> | null;
  staffProfile?: Record<string, unknown> | null;
  firebaseUids?: string[];
  expectedFiles?: number;
};

type PurgeJobRow = {
  key: string;
  actorId: string;
  occurredAt: string;
  recordType: string;
  recordIds: string[] | null;
  reason: string | null;
  rowsRemoved: Record<string, number> | null;
  payload: PurgeJobPayload | null;
  createdAt?: string;
};

type PurgeRecordRow = {
  id: string;
  occurredAt: string;
  recordType: string;
  recordIds: string[] | null;
  filter: unknown;
  reason: string | null;
  rowsRemoved: Record<string, number> | null;
  filesRemoved: number | null;
  failures: string[] | null;
  actor: { displayName: string } | null;
};

function purgeRecordView(row: PurgeRecordRow): PurgeRecordView {
  return {
    id: row.id,
    occurredAt: row.occurredAt,
    recordType: row.recordType,
    recordIds: row.recordIds ?? [],
    filter: row.filter,
    reason: row.reason,
    rowsRemoved: row.rowsRemoved ?? {},
    filesRemoved: row.filesRemoved ?? 0,
    failures: row.failures ?? [],
    actorName: row.actor?.displayName ?? null,
  };
}

/** Refuses a delete that would remove the actor's own login or the last active Super Administrator. */
async function assertSafeAccountTargets(actor: Actor, accountIds: readonly string[]): Promise<void> {
  const targets = new Set(accountIds);
  if (targets.size === 0) return;
  if (targets.has(actor.userId)) throw new ApiError(409, "self_delete", "You cannot permanently delete your own login.");
  const activeSuperAdmins = (await dbRead<{ roleAssignments: Array<{ user: { id: string } | null }> }>(
    `query { roleAssignments(where: { role: { eq: "super_admin" }, status: { eq: "active" } }) { user { id } } }`,
  )).roleAssignments;
  const outside = activeSuperAdmins.filter((row) => row.user && !targets.has(row.user.id));
  if (outside.length === 0 && activeSuperAdmins.length > 0) {
    throw new ApiError(409, "last_super_admin", "The selection includes the last active Super Administrator. Create another one before deleting these accounts.");
  }
}

/**
 * A permanent delete removes the database rows first, but its single append-only
 * PurgeRecord must state the real file and login outcome. This job holds the file
 * references until that cleanup finishes, so an interrupted process can resume.
 */
async function createPurgeJob(input: {
  key: string;
  actor: Actor;
  occurredAt: string;
  recordType: string;
  recordIds: string[];
  reason: string;
  rowsRemoved: Record<string, number>;
  payload: PurgeJobPayload;
}): Promise<void> {
  await dbWrite(`mutation($d: PurgeJob_Data!) { purgeJob_insert(data: $d) }`, {
    d: {
      key: input.key,
      actorId: input.actor.userId,
      occurredAt: input.occurredAt,
      recordType: input.recordType,
      recordIds: input.recordIds,
      reason: input.reason,
      rowsRemoved: input.rowsRemoved,
      payload: input.payload,
      attempts: 0,
      failures: [],
    },
  });
}

async function deletePurgeJob(key: string): Promise<void> {
  await dbWrite(`mutation($key: String!) { purgeJob_deleteMany(where: { key: { eq: $key } }) }`, { key }).catch(() => undefined);
}

/** True while the record a job belongs to still exists, so a failed delete cannot remove its files. */
async function primaryRecordExists(recordType: string, id: string): Promise<boolean> {
  const table = recordType === "customer" ? "customer"
    : recordType === "sale" ? "sale"
      : recordType === "receipt" ? "payment"
        : recordType === "member" ? "member"
          : recordType === "staff" ? "staffMember"
            : null;
  if (!table) return false;
  const result = await dbRead<Record<string, { id: string } | null>>(`query($id: UUID!) { ${table}(id: $id) { id } }`, { id });
  return Boolean(result[table]);
}

class ReceiptCleanupPending extends Error {
  constructor(readonly cause: unknown) {
    super("The receipt was reversed but the delete did not finish.");
    this.name = "ReceiptCleanupPending";
  }
}

/** Writes the one final note and removes the job. Safe to call twice. */
async function finalizePurgeJob(
  job: PurgeJobRow,
  overrides: { payload?: PurgeJobPayload; rowsRemoved?: Record<string, number> } = {},
): Promise<PurgeRecordView> {
  const payload = overrides.payload ?? job.payload ?? {};
  let filesRemoved = 0;
  const failures: string[] = [];
  if (job.recordType === "customer") {
    const identity = await deleteCustomerIdentityFiles(payload.customerProfile ?? null);
    filesRemoved += identity.removed;
    failures.push(...identity.failures);
    for (const details of payload.paymentDetails ?? []) {
      if (!details?.evidence) continue;
      if (await deletePaymentEvidenceFile(details)) filesRemoved += 1;
      else failures.push("payment evidence file");
    }
  } else if (job.recordType === "sale" || job.recordType === "receipt") {
    for (const details of payload.paymentDetails ?? []) {
      if (!details?.evidence) continue;
      if (await deletePaymentEvidenceFile(details)) filesRemoved += 1;
      else failures.push("payment evidence file");
    }
  } else if (job.recordType === "member") {
    if (await deleteSellerAvatarFile(payload.memberProfile ?? null)) filesRemoved += payload.expectedFiles ? 1 : 0;
    else failures.push("seller profile photo");
    for (const uid of payload.firebaseUids ?? []) if (!(await deleteFirebaseUser(uid))) failures.push(`Firebase login ${uid}`);
  } else if (job.recordType === "staff") {
    if (await deleteStaffAvatarFile(payload.staffProfile ?? null)) filesRemoved += payload.expectedFiles ? 1 : 0;
    else failures.push("staff avatar");
    for (const uid of payload.firebaseUids ?? []) if (!(await deleteFirebaseUser(uid))) failures.push(`Firebase login ${uid}`);
  }

  const rowsRemoved = overrides.rowsRemoved ?? job.rowsRemoved ?? {};
  try {
    await dbWrite(`mutation($d: PurgeRecord_Data!) { purgeRecord_insert(data: $d) }`, {
      d: {
        id: job.key,
        actorId: job.actorId,
        occurredAt: job.occurredAt,
        recordType: job.recordType,
        recordIds: job.recordIds ?? [],
        reason: job.reason,
        rowsRemoved,
        filesRemoved,
        failures,
      },
    });
  } catch (error) {
    // A second runner may have written the note after our first check.
    if (!uniqueViolation(error)) throw error;
  }
  await deletePurgeJob(job.key);
  return {
    id: job.key,
    occurredAt: job.occurredAt,
    recordType: job.recordType,
    recordIds: job.recordIds ?? [],
    filter: null,
    reason: job.reason,
    rowsRemoved,
    filesRemoved,
    failures,
    actorName: null,
  };
}

/**
 * Finishes one delete. An existing note only clears the leftover job row. A live
 * receipt job is resumed (the reversal may already be committed); every other
 * job is only created in the same transaction as its row deletion.
 */
async function finishPurgeJob(key: string, actor?: Actor): Promise<PurgeRecordView | null> {
  const job = (await dbRead<{ purgeJobs: PurgeJobRow[] }>(
    `query($key: String!) { purgeJobs(where: { key: { eq: $key } }, limit: 1) { key actorId occurredAt recordType recordIds reason rowsRemoved payload } }`,
    { key },
  )).purgeJobs[0] ?? null;
  if (!job) return null;
  const existing = (await dbRead<{ purgeRecord: PurgeRecordRow | null }>(
    `query($id: UUID!) { purgeRecord(id: $id) { id occurredAt recordType recordIds filter reason rowsRemoved filesRemoved failures actor { displayName } } }`,
    { id: key },
  )).purgeRecord;
  if (existing) {
    await deletePurgeJob(key);
    return purgeRecordView(existing);
  }
  const primaryId = job.recordIds?.[0];
  if (primaryId && await primaryRecordExists(job.recordType, primaryId)) {
    if (job.recordType === "receipt") return resumeReceiptPurge(job, actor);
    // A non-receipt job is inserted with its deletion, so this is a stale leftover.
    await deletePurgeJob(key);
    return null;
  }
  return finalizePurgeJob(job);
}

/** Builds the durable job row that is inserted in the same transaction as the delete. */
function purgeJobData(input: {
  noteId: string;
  actor: Actor;
  occurredAt: string;
  recordType: string;
  recordIds: string[];
  reason: string;
  rowsRemoved: Record<string, number>;
  payload: PurgeJobPayload;
}): Record<string, unknown> {
  return {
    key: input.noteId,
    actorId: input.actor.userId,
    occurredAt: input.occurredAt,
    recordType: input.recordType,
    recordIds: input.recordIds,
    reason: input.reason,
    rowsRemoved: input.rowsRemoved,
    payload: input.payload,
    attempts: 0,
    failures: [],
  };
}

function pendingPurgeView(input: {
  noteId: string;
  occurredAt: string;
  recordType: string;
  recordIds: string[];
  reason: string;
  rowsRemoved: Record<string, number>;
  message: string;
}): PurgeRecordView {
  return {
    id: input.noteId,
    occurredAt: input.occurredAt,
    recordType: input.recordType,
    recordIds: input.recordIds,
    filter: null,
    reason: input.reason,
    rowsRemoved: input.rowsRemoved,
    filesRemoved: 0,
    failures: [input.message],
    actorName: null,
  };
}

/** The database rows are already gone; a finalization problem is a retryable cleanup, not a failed delete. */
async function finishOrPending(input: {
  noteId: string;
  occurredAt: string;
  recordType: string;
  recordIds: string[];
  reason: string;
  rowsRemoved: Record<string, number>;
  actor?: Actor;
}): Promise<PurgeRecordView> {
  try {
    const note = await finishPurgeJob(input.noteId, input.actor);
    if (note) return note;
    return pendingPurgeView({ ...input, message: "Delete note pending; Data Cleanup will retry." });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "retry from Data Cleanup";
    return pendingPurgeView({ ...input, message: `Cleanup pending: ${detail}` });
  }
}

/** Retries every interrupted permanent delete. Called by the Data Cleanup screens. */
export async function resumePendingPurgeJobs(actor: Actor): Promise<number> {
  const jobs = await listAll<{ key: string; recordType: string; recordIds: string[] | null; createdAt: string | null }>(
    "purgeJobs", "key recordType recordIds createdAt",
  );
  const cutoff = Date.now() - 2 * 60 * 1000;
  let finished = 0;
  for (const job of jobs) {
    // A receipt job is created before its reversal, so a Settings read must not
    // resume a job that another request is still working on.
    if (job.recordType === "receipt" && job.createdAt && new Date(job.createdAt).getTime() > cutoff) {
      const id = job.recordIds?.[0];
      if (id && await primaryRecordExists("receipt", id)) continue;
    }
    try {
      if (await finishPurgeJob(job.key, actor)) finished += 1;
    } catch {
      // Leave the job pending for the next attempt.
    }
  }
  return finished;
}

async function listIds(table: string, where?: string, variableDefinitions?: string, variables?: Record<string, unknown>): Promise<string[]> {
  const rows = await listAll<{ id: string }>(table, "id", where ? { where, variableDefinitions, variables } : {});
  return rows.map((row) => row.id);
}

/** Audit rows directly about the ids, plus rows that mention any id in details.relatedRecordIds. */
async function auditIdsFor(allIds: readonly string[]): Promise<string[]> {
  if (allIds.length === 0) return [];
  const wanted = new Set(allIds);
  const direct = await listIds("auditEvents", "{ entityId: { in: $ids } }", "$ids: [String!]!", { ids: [...wanted] });
  const related = (await listAll<{ id: string; details: Record<string, unknown> | null }>("auditEvents", "id details"))
    .filter((row) => {
      const ids = Array.isArray(row.details?.relatedRecordIds) ? row.details.relatedRecordIds : [];
      return ids.some((id) => wanted.has(String(id)));
    })
    .map((row) => row.id);
  return [...new Set([...direct, ...related])];
}

type CustomerPlan = PurgePreview & {
  customerId: string;
  customerProfile: Record<string, unknown> | null;
  paymentDetails: Array<Record<string, unknown> | null>;
  payoutLists: Array<{ id: string; month: string; entries: Array<Record<string, unknown>>; approvedCommissionIds: string[]; offsets: Array<Record<string, unknown>>; paid: boolean }>;
  importJobs: Array<{ id: string; createdCustomerIds: string[] }>;
  ledgerKeys: Array<{ membershipId: string; tranche: number; bucket: string; type: string }>;
  tables: Record<string, string[]>;
};

async function planCustomer(customerId: string): Promise<CustomerPlan> {
  const customer = (await dbRead<{ customer: { id: string; displayName: string; profile: Record<string, unknown> | null } | null }>(
    `query($id: UUID!) { customer(id: $id) { id displayName profile } }`,
    { id: customerId },
  )).customer;
  if (!customer) throw new ApiError(404, "not_found", "Customer not found.");

  const contracts = await listAll<{ id: string; vipNumber: string | null }>("contracts", "id vipNumber", { where: "{ customer: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: customerId } });
  const contractIds = contracts.map((row) => row.id);
  const sales = await listIds("sales", "{ customer: { id: { eq: $id } } }", "$id: UUID!", { id: customerId });
  const payments = await listAll<{ id: string; amountCentavos: string; status: string; countedDate: string | null; paidDate: string; details: Record<string, unknown> | null }>(
    "payments", "id amountCentavos status countedDate paidDate details", { where: "{ customer: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: customerId } },
  );
  const paymentIds = payments.map((row) => row.id);
  const memberships = await listIds("memberships", "{ customer: { id: { eq: $id } } }", "$id: UUID!", { id: customerId });
  const igpSales = await listIds("igpSales", "{ customer: { id: { eq: $id } } }", "$id: UUID!", { id: customerId });
  const igpBuyerMemberships = await listIds("igpBuyerMemberships", "{ customer: { id: { eq: $id } } }", "$id: UUID!", { id: customerId });

  const paymentAdjustments = paymentIds.length ? await listIds("paymentAdjustments", "{ payment: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: paymentIds }) : [];
  const saleAdjustments = sales.length ? await listIds("saleAdjustments", "{ sale: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: sales }) : [];
  const commissions = sales.length || igpSales.length
    ? await listIds("commissions", "{ _or: [ { sale: { id: { in: $saleIds } } }, { igpSale: { id: { in: $igpIds } } } ] }", "$saleIds: [UUID!]!, $igpIds: [UUID!]!", { saleIds: sales, igpIds: igpSales })
    : [];
  const clawbacks = commissions.length ? await listIds("commissionClawbacks", "{ commission: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: commissions }) : [];
  const ledgerKeys = memberships.length
    ? (await listAll<{ membership: { id: string } | null; tranche: number; bucket: string; type: string }>(
        "stayPointsLedgerEntries", "membership { id } tranche bucket type",
        { where: "{ membership: { id: { in: $ids } } }", orderBy: "[{ tranche: ASC }, { bucket: ASC }, { type: ASC }]", variableDefinitions: "$ids: [UUID!]!", variables: { ids: memberships } },
      )).filter((row): row is { membership: { id: string }; tranche: number; bucket: string; type: string } => Boolean(row.membership))
        .map((row) => ({ membershipId: row.membership.id, tranche: row.tranche, bucket: row.bucket, type: row.type }))
    : [];
  const resortSpends = memberships.length ? await listIds("resortSpends", "{ membership: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: memberships }) : [];
  const waivers = memberships.length ? await listIds("stayPointsWaivers", "{ membership: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: memberships }) : [];
  const unmatched = paymentIds.length ? await listIds("unmatchedReceipts", "{ matchedPayment: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: paymentIds }) : [];

  const payoutLists = (await listAll<{ id: string; month: string; entries: Array<Record<string, unknown>> | null; approvedCommissionIds: string[] | null; offsets: Array<Record<string, unknown>> | null; approvedAt: string | null }>(
    "commissionPayoutLists", "id month entries approvedCommissionIds offsets approvedAt",
  )).map((row) => {
    const entries = row.entries ?? [];
    const offsets = row.offsets ?? [];
    const commissionIds = new Set(commissions);
    const clawbackIds = new Set(clawbacks);
    const nextEntries = entries.filter((entry) => !commissionIds.has(String(entry.commissionId ?? "")));
    const nextApproved = (row.approvedCommissionIds ?? []).filter((id) => !commissionIds.has(id));
    const nextOffsets = offsets.filter((entry) => !clawbackIds.has(String(entry.clawbackId ?? "")));
    return {
      id: row.id,
      month: row.month,
      entries: nextEntries,
      approvedCommissionIds: nextApproved,
      offsets: nextOffsets,
      paid: Boolean(row.approvedAt),
      changed: nextEntries.length !== entries.length || nextApproved.length !== (row.approvedCommissionIds ?? []).length || nextOffsets.length !== offsets.length,
    };
  }).filter((row) => row.changed);

  const importJobs = (await listAll<{ id: string; createdCustomerIds: string[] | null }>("customerImportJobs", "id createdCustomerIds"))
    .filter((row) => (row.createdCustomerIds ?? []).includes(customerId))
    .map((row) => ({ id: row.id, createdCustomerIds: (row.createdCustomerIds ?? []).filter((id) => id !== customerId) }));

  const allIds = [customerId, ...contractIds, ...sales, ...paymentIds, ...memberships, ...igpSales, ...igpBuyerMemberships, ...paymentAdjustments, ...saleAdjustments, ...commissions, ...clawbacks, ...resortSpends, ...waivers, ...unmatched];
  const auditIds = await auditIdsFor(allIds);
  const closedMonths = (await listAll<{ month: string }>("closedMonths", "month")).map((row) => row.month);
  const touchedMonths = new Set<string>();
  for (const payment of payments) {
    if (payment.status !== "verified") continue;
    const postingDate = payment.countedDate ?? payment.paidDate;
    if (postingDate) touchedMonths.add(postingDate.slice(0, 7));
  }
  for (const list of payoutLists) if (list.paid) touchedMonths.add(list.month);
  const touchedClosed = [...touchedMonths].filter((month) => closedMonths.includes(month));
  const moneyCentavos = payments.filter((payment) => payment.status === "verified").reduce((sum, payment) => sum + Number(payment.amountCentavos), 0);
  const counts: Record<string, number> = {
    customers: 1,
    contracts: contractIds.length,
    sales: sales.length,
    payments: paymentIds.length,
    paymentAdjustments: paymentAdjustments.length,
    saleAdjustments: saleAdjustments.length,
    commissions: commissions.length,
    commissionClawbacks: clawbacks.length,
    memberships: memberships.length,
    stayPointsLedgerEntries: ledgerKeys.length,
    resortSpends: resortSpends.length,
    stayPointsWaivers: waivers.length,
    unmatchedReceipts: unmatched.length,
    igpSales: igpSales.length,
    igpBuyerMemberships: igpBuyerMemberships.length,
    auditEvents: auditIds.length,
  };
  return {
    type: "customer",
    recordIds: [customerId],
    recordLabel: customer.displayName,
    customerId,
    customerProfile: customer.profile,
    paymentDetails: payments.map((payment) => payment.details),
    payoutLists,
    importJobs,
    ledgerKeys,
    counts,
    files: ["primary", "supplementary"].filter((holder) => customerIdentityFileOf(customer.profile, holder as "primary" | "supplementary")).length
      + payments.filter((payment) => payment.details?.evidence).length,
    moneyCentavos,
    vipNumbers: contracts.map((contract) => contract.vipNumber).filter((value): value is string => Boolean(value)),
    closedMonths: touchedClosed,
    warnings: [
      ...(moneyCentavos > 0 ? ["Verified money is included; past reports and payout totals will change."] : []),
      ...(touchedClosed.length ? [`Closed months touched: ${touchedClosed.join(", ")}.`] : []),
    ],
    tables: {
      customers: [customerId],
      contracts: contractIds, sales, payments: paymentIds, paymentAdjustments, saleAdjustments, commissions, commissionClawbacks: clawbacks,
      memberships, resortSpends, stayPointsWaivers: waivers, unmatchedReceipts: unmatched,
      igpSales, igpBuyerMemberships, auditEvents: auditIds,
    },
  };
}

export async function previewCustomer(actor: Actor, customerId: string): Promise<PurgePreview> {
  await requireTestingMode(actor);
  return planCustomer(customerId);
}

export async function purgeCustomer(actor: Actor, input: { customerId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requireTestingMode(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planCustomer(input.customerId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the customer name exactly: ${plan.recordLabel}`);
  const rowsRemoved = Object.fromEntries(Object.entries(plan.tables).filter(([, ids]) => ids.length > 0).map(([table, ids]) => [table, ids.length]));
  if (plan.ledgerKeys.length > 0) rowsRemoved.stayPointsLedgerEntries = plan.ledgerKeys.length;
  const noteId = newId();
  const occurredAt = nowIso();
  const jobPayload: PurgeJobPayload = { customerProfile: plan.customerProfile, paymentDetails: plan.paymentDetails, expectedFiles: plan.files };
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!"];
  const fields: string[] = ["purgeJob: purgeJob_insert(data: $purgeJob)"];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "customer", recordIds: plan.recordIds, reason, rowsRemoved, payload: jobPayload }),
  };
  const deleteStep = (alias: string, mutation: string, ids: string[]) => {
    if (ids.length === 0) return;
    definitions.push(`$${alias}: [UUID!]!`);
    fields.push(`${alias}: ${mutation}_deleteMany(where: { id: { in: $${alias} } })`);
    variables[alias] = ids;
  };
  deleteStep("paymentAdjustmentIds", "paymentAdjustment", plan.tables.paymentAdjustments);
  deleteStep("saleAdjustmentIds", "saleAdjustment", plan.tables.saleAdjustments);
  deleteStep("commissionClawbackIds", "commissionClawback", plan.tables.commissionClawbacks);
  deleteStep("commissionIds", "commission", plan.tables.commissions);
  // StayPointsLedgerEntry has a composite key; delete each row by its key.
  for (const [index, key] of plan.ledgerKeys.entries()) {
    definitions.push(`$ledgerKey${index}: StayPointsLedgerEntry_Key!`);
    fields.push(`ledger${index}: stayPointsLedgerEntry_delete(key: $ledgerKey${index})`);
    variables[`ledgerKey${index}`] = key;
  }
  deleteStep("spendIds", "resortSpend", plan.tables.resortSpends);
  deleteStep("waiverIds", "stayPointsWaiver", plan.tables.stayPointsWaivers);
  deleteStep("unmatchedIds", "unmatchedReceipt", plan.tables.unmatchedReceipts);
  deleteStep("paymentIds", "payment", plan.tables.payments);
  deleteStep("membershipIds", "membership", plan.tables.memberships);
  deleteStep("saleIds", "sale", plan.tables.sales);
  deleteStep("contractIds", "contract", plan.tables.contracts);
  deleteStep("igpBuyerMembershipIds", "igpBuyerMembership", plan.tables.igpBuyerMemberships);
  deleteStep("igpSaleIds", "igpSale", plan.tables.igpSales);
  deleteStep("customerIds", "customer", plan.recordIds);
  deleteStep("auditIds", "auditEvent", plan.tables.auditEvents);
  for (const [index, list] of plan.payoutLists.entries()) {
    definitions.push(`$listId${index}: UUID!`, `$listEntries${index}: Any!`, `$listApproved${index}: Any!`, `$listOffsets${index}: Any!`);
    fields.push(`payoutList${index}: commissionPayoutList_update(id: $listId${index}, data: { entries: $listEntries${index}, approvedCommissionIds: $listApproved${index}, offsets: $listOffsets${index} })`);
    variables[`listId${index}`] = list.id;
    variables[`listEntries${index}`] = list.entries;
    variables[`listApproved${index}`] = list.approvedCommissionIds;
    variables[`listOffsets${index}`] = list.offsets;
  }
  for (const [index, job] of plan.importJobs.entries()) {
    definitions.push(`$jobId${index}: UUID!`, `$jobIds${index}: Any!`);
    fields.push(`importJob${index}: customerImportJob_update(id: $jobId${index}, data: { createdCustomerIds: $jobIds${index} })`);
    variables[`jobId${index}`] = job.id;
    variables[`jobIds${index}`] = job.createdCustomerIds;
  }
  // Owner instruction 2026-12-10: a cleanup is not written to the audit log. Closing a month stays audited below.
  const audits = [
    ...plan.closedMonths.map((month) => ({ action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE", entityType: "month", entityId: month, details: { module: "finance", reason } })),
  ];
  await transact(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: audits });
  return finishOrPending({ noteId, occurredAt, recordType: "customer", recordIds: plan.recordIds, reason, rowsRemoved });
}

// ---------------------------------------------------------------- sale, member and staff purges

type PayoutRewrite = { id: string; month: string; entries: Array<Record<string, unknown>>; approvedCommissionIds: string[]; offsets: Array<Record<string, unknown>>; paid: boolean };

/** Removes deleted commission and clawback ids from every payout list, keeping the rest untouched. */
async function payoutRewrites(commissionIds: readonly string[], clawbackIds: readonly string[]): Promise<PayoutRewrite[]> {
  const commissionSet = new Set(commissionIds);
  const clawbackSet = new Set(clawbackIds);
  if (commissionSet.size === 0 && clawbackSet.size === 0) return [];
  const rows = await listAll<{ id: string; month: string; entries: Array<Record<string, unknown>> | null; approvedCommissionIds: string[] | null; offsets: Array<Record<string, unknown>> | null; approvedAt: string | null }>(
    "commissionPayoutLists", "id month entries approvedCommissionIds offsets approvedAt",
  );
  return rows.map((row) => {
    const entries = row.entries ?? [];
    const offsets = row.offsets ?? [];
    const approved = row.approvedCommissionIds ?? [];
    const nextEntries = entries.filter((entry) => !commissionSet.has(String(entry.commissionId ?? "")));
    const nextOffsets = offsets.filter((entry) => !clawbackSet.has(String(entry.clawbackId ?? "")));
    const nextApproved = approved.filter((id) => !commissionSet.has(id));
    const changed = nextEntries.length !== entries.length || nextOffsets.length !== offsets.length || nextApproved.length !== approved.length;
    return { id: row.id, month: row.month, entries: nextEntries, approvedCommissionIds: nextApproved, offsets: nextOffsets, paid: Boolean(row.approvedAt), changed };
  }).filter((row) => row.changed);
}

async function closedMonthNames(): Promise<Set<string>> {
  return new Set((await listAll<{ month: string }>("closedMonths", "month")).map((row) => row.month));
}

function touchedClosedMonths(months: Iterable<string | null>, closed: Set<string>): string[] {
  const touched = new Set<string>();
  for (const month of months) if (month && closed.has(month)) touched.add(month);
  return [...touched];
}

function saleLabel(vipNumber: string | null, customerName: string, productCode: string): string {
  return vipNumber ?? `${customerName} ${productCode}`;
}

type SalePlan = PurgePreview & {
  saleId: string;
  contractId: string;
  paymentDetails: Array<Record<string, unknown> | null>;
  payoutLists: PayoutRewrite[];
  tables: Record<string, string[]>;
};

async function planSale(saleId: string): Promise<SalePlan> {
  const sale = (await dbRead<{
    sale: { id: string; productCode: string; valueCentavos: string; status: string; recordedDate: string; contract: { id: string; vipNumber: string | null } | null; customer: { displayName: string } | null } | null;
  }>(`query($id: UUID!) { sale(id: $id) { id productCode valueCentavos status recordedDate contract { id vipNumber } customer { displayName } } }`, { id: saleId })).sale;
  if (!sale) throw new ApiError(404, "not_found", "Sale not found.");
  const contractId = sale.contract?.id;
  if (!contractId) throw new ApiError(409, "contract_missing", "This sale has no contract to delete with it.");

  const payments = await listAll<{ id: string; amountCentavos: string; status: string; countedDate: string | null; paidDate: string; details: Record<string, unknown> | null }>(
    "payments", "id amountCentavos status countedDate paidDate details", { where: "{ contract: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: contractId } },
  );
  const paymentIds = payments.map((row) => row.id);
  const memberships = await listIds("memberships", "{ contract: { id: { eq: $id } } }", "$id: UUID!", { id: contractId });
  const paymentAdjustments = paymentIds.length ? await listIds("paymentAdjustments", "{ payment: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: paymentIds }) : [];
  const saleAdjustments = await listIds("saleAdjustments", "{ sale: { id: { eq: $id } } }", "$id: UUID!", { id: saleId });
  const unmatched = paymentIds.length ? await listIds("unmatchedReceipts", "{ matchedPayment: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: paymentIds }) : [];
  const commissions = await listIds("commissions", "{ sale: { id: { eq: $id } } }", "$id: UUID!", { id: saleId });
  const clawbacks = commissions.length ? await listIds("commissionClawbacks", "{ commission: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: commissions }) : [];
  const lists = await payoutRewrites(commissions, clawbacks);
  const allIds = [saleId, contractId, ...paymentIds, ...memberships, ...paymentAdjustments, ...saleAdjustments, ...unmatched, ...commissions, ...clawbacks];
  const auditIds = await auditIdsFor(allIds);
  const closed = await closedMonthNames();
  const months = [
    ...payments.map((row) => (row.status === "verified" ? (row.countedDate ?? row.paidDate)?.slice(0, 7) ?? null : null)),
    ...lists.filter((row) => row.paid).map((row) => row.month),
  ];
  const closedTouched = touchedClosedMonths(months, closed);
  const moneyCentavos = payments.filter((row) => row.status === "verified").reduce((sum, row) => sum + Number(row.amountCentavos), 0);
  const label = saleLabel(sale.contract?.vipNumber ?? null, sale.customer?.displayName ?? "Customer", sale.productCode);
  const tables = {
    payments: paymentIds, paymentAdjustments, saleAdjustments, commissions, commissionClawbacks: clawbacks,
    memberships, unmatchedReceipts: unmatched, sales: [saleId], contracts: [contractId], auditEvents: auditIds,
  };
  return {
    type: "sale", recordIds: [saleId], recordLabel: label, saleId, contractId,
    paymentDetails: payments.map((row) => row.details), payoutLists: lists, tables,
    counts: {
      sales: 1, contracts: 1, payments: paymentIds.length, paymentAdjustments: paymentAdjustments.length,
      saleAdjustments: saleAdjustments.length, commissions: commissions.length, commissionClawbacks: clawbacks.length,
      memberships: memberships.length, unmatchedReceipts: unmatched.length, auditEvents: auditIds.length,
    },
    files: payments.filter((row) => row.details?.evidence).length,
    moneyCentavos,
    vipNumbers: sale.contract?.vipNumber ? [sale.contract.vipNumber] : [],
    closedMonths: closedTouched,
    warnings: [
      ...(sale.contract?.vipNumber ? [`Issued VIP Number ${sale.contract.vipNumber} stays used forever.`] : []),
      ...(moneyCentavos > 0 ? ["Verified money is included; past reports and payout totals will change."] : []),
      ...(closedTouched.length ? [`Closed months touched: ${closedTouched.join(", ")}.`] : []),
    ],
  };
}

export async function previewSale(actor: Actor, saleId: string): Promise<PurgePreview> {
  await requireTestingMode(actor);
  return planSale(saleId);
}

export async function purgeSale(actor: Actor, input: { saleId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requireTestingMode(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planSale(input.saleId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the sale reference exactly: ${plan.recordLabel}`);
  const rowsRemoved = Object.fromEntries(Object.entries(plan.tables).filter(([, ids]) => ids.length > 0).map(([table, ids]) => [table, ids.length]));
  const noteId = newId();
  const occurredAt = nowIso();
  const jobPayload: PurgeJobPayload = { paymentDetails: plan.paymentDetails, expectedFiles: plan.files };
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!"];
  const fields: string[] = ["purgeJob: purgeJob_insert(data: $purgeJob)"];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "sale", recordIds: plan.recordIds, reason, rowsRemoved, payload: jobPayload }),
  };
  const deleteStep = (alias: string, mutation: string, ids: string[]) => {
    if (ids.length === 0) return;
    definitions.push(`$${alias}: [UUID!]!`);
    fields.push(`${alias}: ${mutation}_deleteMany(where: { id: { in: $${alias} } })`);
    variables[alias] = ids;
  };
  deleteStep("paymentAdjustmentIds", "paymentAdjustment", plan.tables.paymentAdjustments);
  deleteStep("saleAdjustmentIds", "saleAdjustment", plan.tables.saleAdjustments);
  deleteStep("commissionClawbackIds", "commissionClawback", plan.tables.commissionClawbacks);
  deleteStep("commissionIds", "commission", plan.tables.commissions);
  deleteStep("unmatchedIds", "unmatchedReceipt", plan.tables.unmatchedReceipts);
  deleteStep("paymentIds", "payment", plan.tables.payments);
  deleteStep("membershipIds", "membership", plan.tables.memberships);
  deleteStep("saleIds", "sale", plan.tables.sales);
  deleteStep("contractIds", "contract", plan.tables.contracts);
  deleteStep("auditIds", "auditEvent", plan.tables.auditEvents);
  plan.payoutLists.forEach((list, index) => {
    definitions.push(`$listId${index}: UUID!`, `$listEntries${index}: Any!`, `$listApproved${index}: Any!`, `$listOffsets${index}: Any!`);
    fields.push(`payoutList${index}: commissionPayoutList_update(id: $listId${index}, data: { entries: $listEntries${index}, approvedCommissionIds: $listApproved${index}, offsets: $listOffsets${index} })`);
    variables[`listId${index}`] = list.id;
    variables[`listEntries${index}`] = list.entries;
    variables[`listApproved${index}`] = list.approvedCommissionIds;
    variables[`listOffsets${index}`] = list.offsets;
  });
  await transact(actor, {
    variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables,
    audit: [
      ...plan.closedMonths.map((month) => ({ action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE", entityType: "month", entityId: month, details: { module: "finance", reason } })),
    ],
  });
  return finishOrPending({ noteId, occurredAt, recordType: "sale", recordIds: plan.recordIds, reason, rowsRemoved });
}

type MemberPlan = PurgePreview & {
  memberId: string;
  memberDetails: Record<string, unknown> | null;
  sponsorId: string | null;
  children: Array<{ id: string; parentHistory: unknown }>;
  accountIds: string[];
  firebaseUids: string[];
  igpSaleIds: string[];
  contractDetails: Array<{ id: string; details: Record<string, unknown> }>;
  saleDetails: Array<{ id: string; details: Record<string, unknown> }>;
  reviewIds: string[];
  waiverIds: string[];
  payoutLists: PayoutRewrite[];
  tables: Record<string, string[]>;
};

async function planMember(memberId: string): Promise<MemberPlan> {
  const member = (await dbRead<{
    member: { id: string; displayName: string; designation: string; branchId: string; details: Record<string, unknown> | null; parent: { id: string } | null } | null;
  }>(`query($id: UUID!) { member(id: $id) { id displayName designation branchId details parent { id } } }`, { id: memberId })).member;
  if (!member) throw new ApiError(404, "not_found", "Sales network member not found.");
  if (member.branchId === "system") throw new ApiError(409, "system_member", "The system \"Deleted member\" placeholder cannot be deleted.");

  const children = await listAll<{ id: string; parentHistory: unknown }>("members", "id parentHistory", { where: "{ parent: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: memberId } });
  const accreditations = await listIds("accreditations", "{ member: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const accreditationNumbers = await listIds("accreditationNumbers", "{ member: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const igpAccreditations = await listIds("igpAccreditations", "{ member: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const commissions = await listIds("commissions", "{ recipientMember: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const clawbacks = await listIds("commissionClawbacks", "{ recipientMember: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const reviews = await listIds("allowanceReviews", "{ member: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const seatVacancies = await listIds("seatVacancies", "{ seatMember: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const igpSales = await listIds("igpSales", "{ sellerMember: { id: { eq: $id } } }", "$id: UUID!", { id: memberId });
  const accounts = await listAll<{ id: string; firebaseUid: string | null }>("userAccounts", "id firebaseUid", { where: "{ member: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: memberId } });
  const accountIds = accounts.map((row) => row.id);
  // Role assignments and idempotency rows hold a composite key and are removed by the account cascade.
  const statusEvents = accountIds.length ? await listIds("accountStatusEvents", "{ account: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: accountIds }) : [];
  // A login that reviewed allowances or requested waivers must not take those records with it.
  const reviewsByAccount = accountIds.length ? await listIds("allowanceReviews", "{ reviewedBy: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: accountIds }) : [];
  const waiversByAccount = accountIds.length ? await listIds("stayPointsWaivers", "{ requestedBy: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: accountIds }) : [];
  const otherReviews = reviewsByAccount.filter((id) => !reviews.includes(id));

  const contractDetails: MemberPlan["contractDetails"] = [];
  for (const row of await listAll<{ id: string; details: Record<string, unknown> | null }>("contracts", "id details")) {
    const genealogy = Array.isArray(row.details?.genealogy) ? row.details.genealogy : [];
    if (row.details && genealogy.some((id) => String(id) === memberId)) contractDetails.push({ id: row.id, details: row.details });
  }
  const saleDetails: MemberPlan["saleDetails"] = [];
  for (const row of await listAll<{ id: string; details: Record<string, unknown> | null }>("sales", "id details")) {
    const team = Array.isArray(row.details?.team) ? row.details.team : [];
    if (row.details && team.some((id) => String(id) === memberId)) saleDetails.push({ id: row.id, details: row.details });
  }

  const listRewrites = await payoutRewrites(commissions, clawbacks);
  const allIds = [memberId, ...accreditations, ...accreditationNumbers, ...igpAccreditations, ...commissions, ...clawbacks, ...reviews, ...seatVacancies, ...accountIds, ...statusEvents];
  const auditIds = await auditIdsFor(allIds);
  const closed = await closedMonthNames();
  const reviewMonths = reviews.length ? (await listAll<{ month: string }>("allowanceReviews", "month", { where: "{ id: { in: $ids } }", variableDefinitions: "$ids: [UUID!]!", variables: { ids: reviews } })).map((row) => row.month) : [];
  const closedTouched = touchedClosedMonths([...listRewrites.filter((row) => row.paid).map((row) => row.month), ...reviewMonths], closed);
  const moneyCentavos = (await listAll<{ amountCentavos: string }>("commissions", "amountCentavos", { where: "{ id: { in: $ids } }", variableDefinitions: "$ids: [UUID!]!", variables: { ids: commissions } }))
    .reduce((sum, row) => sum + Number(row.amountCentavos), 0);
  const tables = {
    members: [memberId], accreditations, accreditationNumbers, igpAccreditations, commissions, commissionClawbacks: clawbacks,
    allowanceReviews: reviews, seatVacancies, auditEvents: auditIds, userAccounts: accountIds, accountStatusEvents: statusEvents,
  };
  return {
    type: "member", recordIds: [memberId], recordLabel: member.displayName, memberId,
    memberDetails: member.details, sponsorId: member.parent?.id ?? null, children,
    accountIds, firebaseUids: accounts.map((row) => row.firebaseUid).filter((uid): uid is string => Boolean(uid)),
    igpSaleIds: igpSales, contractDetails, saleDetails,
    reviewIds: otherReviews, waiverIds: waiversByAccount, payoutLists: listRewrites, tables,
    counts: {
      members: 1, downlineMoved: children.length, accreditations: accreditations.length,
      accreditationNumbers: accreditationNumbers.length, igpAccreditations: igpAccreditations.length,
      commissions: commissions.length, commissionClawbacks: clawbacks.length, allowanceReviews: reviews.length,
      seatVacancies: seatVacancies.length, igpSalesKept: igpSales.length,
      userAccounts: accountIds.length, auditEvents: auditIds.length,
      reassigned: otherReviews.length + waiversByAccount.length,
    },
    files: member.details?.profilePhotoFile ? 1 : 0,
    moneyCentavos,
    vipNumbers: [],
    closedMonths: closedTouched,
    warnings: [
      ...(children.length ? [`${children.length} direct downline member(s) move up to ${member.parent ? "the deleted member's sponsor" : "the root"}.`] : []),
      ...(igpSales.length ? ["IGP sales stay and are reassigned to the system \"Deleted member\" placeholder."] : []),
      ...(otherReviews.length + waiversByAccount.length ? ["Allowance reviews and waiver requests made by this login are reassigned to you so they are not erased."] : []),
      ...(moneyCentavos > 0 ? ["Commissions earned by this member are deleted; past reports and payout totals will change."] : []),
      ...(closedTouched.length ? [`Closed months touched: ${closedTouched.join(", ")}.`] : []),
    ],
  };
}

/** Best-effort Firebase sign-in removal; a second attempt covers a transient failure. */
async function deleteFirebaseUser(uid: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await getAuth(getAdminApp()).deleteUser(uid);
      return true;
    } catch (error) {
      if ((error as { code?: string }).code === "auth/user-not-found") return true;
    }
  }
  return false;
}

const DELETED_MEMBER_KEY = "deleted-member-placeholder";

/** The one system member that keeps a required IGP sale seller after its seller is deleted. */
async function deletedMemberId(): Promise<string> {
  const existing = (await dbRead<{ members: Array<{ id: string }> }>(`query { members(where: { referralCode: { eq: "${DELETED_MEMBER_KEY}" } }, limit: 1) { id } }`)).members[0];
  if (existing) return existing.id;
  const id = newId();
  await transact(null, {
    variableDefinitions: "$d: Member_Data!",
    fields: "member: member_insert(data: $d)",
    variables: { d: { id, displayName: "Deleted member", designation: "OST", branchId: "system", status: "inactive", referralCode: DELETED_MEMBER_KEY, normalizedEmail: "deleted-member@system.invalid" } },
    audit: [],
  });
  return id;
}

export async function previewMember(actor: Actor, memberId: string): Promise<PurgePreview> {
  await requireTestingMode(actor);
  return planMember(memberId);
}

export async function purgeMember(actor: Actor, input: { memberId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requireTestingMode(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planMember(input.memberId);
  await assertSafeAccountTargets(actor, plan.accountIds);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the member name exactly: ${plan.recordLabel}`);
  const placeholderId = plan.igpSaleIds.length > 0 ? await deletedMemberId() : null;
  const rowsRemoved = Object.fromEntries(Object.entries(plan.tables).filter(([, ids]) => ids.length > 0).map(([table, ids]) => [table, ids.length]));
  rowsRemoved.downlineMoved = plan.children.length;
  if (plan.reviewIds.length + plan.waiverIds.length > 0) rowsRemoved.reassigned = plan.reviewIds.length + plan.waiverIds.length;
  const noteId = newId();
  const occurredAt = nowIso();
  const jobPayload: PurgeJobPayload = { memberProfile: plan.memberDetails, firebaseUids: plan.firebaseUids, expectedFiles: plan.files };
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!"];
  const fields: string[] = ["purgeJob: purgeJob_insert(data: $purgeJob)"];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "member", recordIds: plan.recordIds, reason, rowsRemoved, payload: jobPayload }),
  };
  const deleteStep = (alias: string, mutation: string, ids: string[]) => {
    if (ids.length === 0) return;
    definitions.push(`$${alias}: [UUID!]!`);
    fields.push(`${alias}: ${mutation}_deleteMany(where: { id: { in: $${alias} } })`);
    variables[alias] = ids;
  };
  // Downline moves up to the deleted member's sponsor, keeping its own history.
  plan.children.forEach((child, index) => {
    const history = Array.isArray(child.parentHistory) ? child.parentHistory : [];
    definitions.push(`$child${index}: UUID!`, `$childSponsor${index}: UUID`, `$childHistory${index}: Any!`);
    fields.push(`child${index}: member_update(id: $child${index}, data: { parentId: $childSponsor${index}, parentHistory: $childHistory${index} })`);
    variables[`child${index}`] = child.id;
    variables[`childSponsor${index}`] = plan.sponsorId;
    variables[`childHistory${index}`] = [...history, { at: nowIso(), actorId: actor.userId, event: "DATA_CLEANUP_REPARENTED", note: `Sponsor deleted: ${plan.recordLabel}` }];
  });
  plan.contractDetails.forEach((row, index) => {
    definitions.push(`$contract${index}: UUID!`, `$contractDetails${index}: Any!`);
    fields.push(`contract${index}: contract_update(id: $contract${index}, data: { details: $contractDetails${index} })`);
    variables[`contract${index}`] = row.id;
    variables[`contractDetails${index}`] = { ...row.details, genealogy: (row.details.genealogy as unknown[]).filter((id) => String(id) !== plan.memberId) };
  });
  plan.saleDetails.forEach((row, index) => {
    definitions.push(`$saleRow${index}: UUID!`, `$saleRowDetails${index}: Any!`);
    fields.push(`saleRow${index}: sale_update(id: $saleRow${index}, data: { details: $saleRowDetails${index} })`);
    variables[`saleRow${index}`] = row.id;
    variables[`saleRowDetails${index}`] = { ...row.details, team: (row.details.team as unknown[]).filter((id) => String(id) !== plan.memberId) };
  });
  if (placeholderId && plan.igpSaleIds.length > 0) {
    definitions.push("$igpSeller: UUID!", "$igpSaleIds: [UUID!]!");
    fields.push("igpSales: igpSale_updateMany(where: { id: { in: $igpSaleIds } }, data: { sellerMemberId: $igpSeller })");
    variables.igpSeller = placeholderId;
    variables.igpSaleIds = plan.igpSaleIds;
  }
  if (plan.reviewIds.length > 0) {
    definitions.push("$reviewIds: [UUID!]!", "$reviewer: UUID!");
    fields.push("reviews: allowanceReview_updateMany(where: { id: { in: $reviewIds } }, data: { reviewedById: $reviewer })");
    variables.reviewIds = plan.reviewIds;
    variables.reviewer = actor.userId;
  }
  if (plan.waiverIds.length > 0) {
    definitions.push("$waiverIds: [UUID!]!", "$requester: UUID!");
    fields.push("waivers: stayPointsWaiver_updateMany(where: { id: { in: $waiverIds } }, data: { requestedById: $requester })");
    variables.waiverIds = plan.waiverIds;
    variables.requester = actor.userId;
  }
  deleteStep("clawbackIds", "commissionClawback", plan.tables.commissionClawbacks);
  deleteStep("commissionIds", "commission", plan.tables.commissions);
  deleteStep("reviewIdsDelete", "allowanceReview", plan.tables.allowanceReviews);
  deleteStep("accreditationNumberIds", "accreditationNumber", plan.tables.accreditationNumbers);
  deleteStep("accreditationIds", "accreditation", plan.tables.accreditations);
  deleteStep("igpAccreditationIds", "igpAccreditation", plan.tables.igpAccreditations);
  deleteStep("vacancyIds", "seatVacancy", plan.tables.seatVacancies);
  deleteStep("statusEventIds", "accountStatusEvent", plan.tables.accountStatusEvents);
  deleteStep("accountIds", "userAccount", plan.tables.userAccounts);
  deleteStep("memberIds", "member", plan.tables.members);
  deleteStep("auditIds", "auditEvent", plan.tables.auditEvents);
  plan.payoutLists.forEach((list, index) => {
    definitions.push(`$listId${index}: UUID!`, `$listEntries${index}: Any!`, `$listApproved${index}: Any!`, `$listOffsets${index}: Any!`);
    fields.push(`payoutList${index}: commissionPayoutList_update(id: $listId${index}, data: { entries: $listEntries${index}, approvedCommissionIds: $listApproved${index}, offsets: $listOffsets${index} })`);
    variables[`listId${index}`] = list.id;
    variables[`listEntries${index}`] = list.entries;
    variables[`listApproved${index}`] = list.approvedCommissionIds;
    variables[`listOffsets${index}`] = list.offsets;
  });
  await transact(actor, {
    variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables,
    audit: [
      ...plan.closedMonths.map((month) => ({ action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE", entityType: "month", entityId: month, details: { module: "finance", reason } })),
    ],
  });
  return finishOrPending({ noteId, occurredAt, recordType: "member", recordIds: plan.recordIds, reason, rowsRemoved });
}

type StaffPlan = PurgePreview & {
  staffId: string;
  staffProfile: Record<string, unknown> | null;
  accountIds: string[];
  firebaseUids: string[];
  reviewIds: string[];
  waiverIds: string[];
  departments: string[];
  tables: Record<string, string[]>;
};

async function planStaff(staffId: string): Promise<StaffPlan> {
  const staff = (await dbRead<{ staffMember: { id: string; displayName: string; profile: Record<string, unknown> | null } | null }>(
    `query($id: UUID!) { staffMember(id: $id) { id displayName profile } }`, { id: staffId },
  )).staffMember;
  if (!staff) throw new ApiError(404, "not_found", "Staff member not found.");
  const accounts = await listAll<{ id: string; firebaseUid: string | null }>("userAccounts", "id firebaseUid", { where: "{ staff: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: staffId } });
  const accountIds = accounts.map((row) => row.id);
  // Role assignments and idempotency rows hold a composite key and are removed by the account cascade.
  const statusEvents = await listIds("accountStatusEvents", "{ account: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: accountIds });
  const reviewIds = await listIds("allowanceReviews", "{ reviewedBy: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: accountIds });
  const waiverIds = await listIds("stayPointsWaivers", "{ requestedBy: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: accountIds });
  const departments = (await listAll<{ id: string; headStaffId: string | null }>("departments", "id headStaffId")).filter((row) => row.headStaffId === staffId).map((row) => row.id);
  const allIds = [staffId, ...accountIds, ...statusEvents];
  const auditIds = await auditIdsFor(allIds);
  const tables = {
    staffMembers: [staffId], userAccounts: accountIds, accountStatusEvents: statusEvents, auditEvents: auditIds,
  };
  return {
    type: "staff", recordIds: [staffId], recordLabel: staff.displayName, staffId,
    staffProfile: staff.profile, accountIds, firebaseUids: accounts.map((row) => row.firebaseUid).filter((uid): uid is string => Boolean(uid)),
    reviewIds, waiverIds, departments, tables,
    counts: {
      staffMembers: 1, userAccounts: accountIds.length,
      accountStatusEvents: statusEvents.length,
      auditEvents: auditIds.length, reassigned: reviewIds.length + waiverIds.length, departmentsUpdated: departments.length,
    },
    files: staffAvatarFileOf(staff.profile) ? 1 : 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [
      ...(accountIds.length ? ["The linked login and its Firebase sign-in are deleted."] : []),
      ...(reviewIds.length + waiverIds.length ? ["Allowance reviews and waiver requests this user made are reassigned to you so they are not erased."] : []),
      ...(departments.length ? ["Department head links are cleared."] : []),
    ],
  };
}

export async function previewStaff(actor: Actor, staffId: string): Promise<PurgePreview> {
  await requireTestingMode(actor);
  return planStaff(staffId);
}

export async function purgeStaff(actor: Actor, input: { staffId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requireTestingMode(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planStaff(input.staffId);
  await assertSafeAccountTargets(actor, plan.accountIds);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the staff name exactly: ${plan.recordLabel}`);
  const rowsRemoved = Object.fromEntries(Object.entries(plan.tables).filter(([, ids]) => ids.length > 0).map(([table, ids]) => [table, ids.length]));
  if (plan.reviewIds.length + plan.waiverIds.length > 0) rowsRemoved.reassigned = plan.reviewIds.length + plan.waiverIds.length;
  if (plan.departments.length > 0) rowsRemoved.departmentsUpdated = plan.departments.length;
  const noteId = newId();
  const occurredAt = nowIso();
  const jobPayload: PurgeJobPayload = { staffProfile: plan.staffProfile, firebaseUids: plan.firebaseUids, expectedFiles: plan.files };
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!"];
  const fields: string[] = ["purgeJob: purgeJob_insert(data: $purgeJob)"];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "staff", recordIds: plan.recordIds, reason, rowsRemoved, payload: jobPayload }),
  };
  const deleteStep = (alias: string, mutation: string, ids: string[]) => {
    if (ids.length === 0) return;
    definitions.push(`$${alias}: [UUID!]!`);
    fields.push(`${alias}: ${mutation}_deleteMany(where: { id: { in: $${alias} } })`);
    variables[alias] = ids;
  };
  if (plan.reviewIds.length > 0) {
    definitions.push("$reviewIds: [UUID!]!", "$reviewer: UUID!");
    fields.push("reviews: allowanceReview_updateMany(where: { id: { in: $reviewIds } }, data: { reviewedById: $reviewer })");
    variables.reviewIds = plan.reviewIds;
    variables.reviewer = actor.userId;
  }
  if (plan.waiverIds.length > 0) {
    definitions.push("$waiverIds: [UUID!]!", "$requester: UUID!");
    fields.push("waivers: stayPointsWaiver_updateMany(where: { id: { in: $waiverIds } }, data: { requestedById: $requester })");
    variables.waiverIds = plan.waiverIds;
    variables.requester = actor.userId;
  }
  plan.departments.forEach((departmentId, index) => {
    definitions.push(`$department${index}: UUID!`);
    fields.push(`department${index}: department_update(id: $department${index}, data: { headStaffId: null })`);
    variables[`department${index}`] = departmentId;
  });
  deleteStep("statusEventIds", "accountStatusEvent", plan.tables.accountStatusEvents);
  deleteStep("accountIds", "userAccount", plan.tables.userAccounts);
  deleteStep("staffIds", "staffMember", plan.tables.staffMembers);
  deleteStep("auditIds", "auditEvent", plan.tables.auditEvents);
  await transact(actor, {
    variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [],
  });
  return finishOrPending({ noteId, occurredAt, recordType: "staff", recordIds: plan.recordIds, reason, rowsRemoved });
}

type ReceiptPlan = PurgePreview & {
  paymentId: string;
  paymentDetails: Record<string, unknown> | null;
  referenceLabel: string;
  verified: boolean;
  adjustableCentavos: number;
  adjustmentIds: string[];
  unmatchedIds: string[];
  auditIds: string[];
};

async function planReceipt(paymentId: string): Promise<ReceiptPlan> {
  const payment = (await dbRead<{
    payment: {
      id: string; contract: { id: string } | null; customer: { id: string } | null;
      amountCentavos: string; status: string; referenceNo: string | null; documentNo: string | null;
      countedDate: string | null; paidDate: string; details: Record<string, unknown> | null; purpose: string;
    } | null;
  }>(`query($id: UUID!) { payment(id: $id) { id contract { id } customer { id } amountCentavos status referenceNo documentNo countedDate paidDate details purpose } }`, { id: paymentId })).payment;
  if (!payment) throw new ApiError(404, "not_found", "Receipt not found.");
  const adjustments = await listAll<{ id: string; amountCentavos: string; kind: string }>(
    "paymentAdjustments", "id amountCentavos kind", { where: "{ payment: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: paymentId } },
  );
  const unmatched = await listIds("unmatchedReceipts", "{ matchedPayment: { id: { eq: $id } } }", "$id: UUID!", { id: paymentId });
  const auditIds = await auditIdsFor([paymentId, ...adjustments.map((row) => row.id), ...unmatched]);
  const closedMonths = (await listAll<{ month: string }>("closedMonths", "month")).map((row) => row.month);
  const month = payment.status === "verified" ? (payment.countedDate ?? payment.paidDate)?.slice(0, 7) ?? null : null;
  const amount = Number(payment.amountCentavos);
  const adjusted = adjustments.reduce((sum, row) => sum + Number(row.amountCentavos), 0);
  const adjustable = Math.max(0, amount - adjusted);
  const verified = payment.status === "verified";
  return {
    type: "receipt",
    recordIds: [paymentId],
    recordLabel: payment.documentNo ?? payment.referenceNo ?? paymentId,
    paymentId,
    paymentDetails: payment.details,
    referenceLabel: payment.documentNo ?? payment.referenceNo ?? paymentId,
    verified,
    adjustableCentavos: adjustable,
    adjustmentIds: adjustments.map((row) => row.id),
    unmatchedIds: unmatched,
    auditIds,
    counts: {
      payments: 1,
      paymentAdjustments: adjustments.length,
      unmatchedReceipts: unmatched.length,
      auditEvents: auditIds.length,
    },
    files: payment.details?.evidence ? 1 : 0,
    moneyCentavos: verified ? adjustable : 0,
    vipNumbers: [],
    closedMonths: month && closedMonths.includes(month) ? [month] : [],
    warnings: [
      ...(verified && adjustable > 0 ? ["The verified receipt is reversed first so the sale and commissions match the remaining money."] : []),
      ...(month && closedMonths.includes(month) ? [`Closed month touched: ${month}.`] : []),
    ],
  };
}

export async function previewReceipt(actor: Actor, paymentId: string): Promise<PurgePreview> {
  await requireTestingMode(actor);
  return planReceipt(paymentId);
}

function receiptRowsRemoved(plan: ReceiptPlan, auditCount: number, addedReversal: boolean): Record<string, number> {
  return {
    payments: 1,
    paymentAdjustments: plan.adjustmentIds.length + (addedReversal ? 1 : 0),
    unmatchedReceipts: plan.unmatchedIds.length,
    auditEvents: auditCount,
  };
}

async function executeReceiptPurge(actor: Actor, plan: ReceiptPlan, job: PurgeJobRow, reason: string): Promise<PurgeRecordView> {
  let addedReversal = false;
  if (plan.verified && plan.adjustableCentavos > 0) {
    try {
      await adjustPayment(actor, plan.paymentId, { kind: "reversal", amountCentavos: plan.adjustableCentavos, reason: `Permanent delete: ${reason}` });
      addedReversal = true;
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "duplicate_adjustment")) throw error;
    }
  }
  let auditIds: string[];
  try {
    auditIds = await auditIdsFor([plan.paymentId, ...plan.unmatchedIds]);
  } catch (error) {
    // The reversal already committed, so the job must survive for a retry.
    throw new ReceiptCleanupPending(error);
  }
  const rowsRemoved = receiptRowsRemoved(plan, auditIds.length, addedReversal);
  try {
    await transact(actor, {
      variableDefinitions: "$paymentId: UUID!, $auditIds: [UUID!]!",
      fields: [
        "adjustments: paymentAdjustment_deleteMany(where: { payment: { id: { eq: $paymentId } } })",
        "unmatched: unmatchedReceipt_deleteMany(where: { matchedPayment: { id: { eq: $paymentId } } })",
        "payment: payment_deleteMany(where: { id: { eq: $paymentId } })",
        "audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })",
      ].join("\n"),
      variables: { paymentId: plan.paymentId, auditIds },
      audit: [
        ...plan.closedMonths.map((month) => ({ action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE", entityType: "month", entityId: month, details: { module: "finance", reason } })),
      ],
    });
  } catch (error) {
    throw new ReceiptCleanupPending(error);
  }
  return finishOrPending({
    noteId: job.key,
    occurredAt: job.occurredAt,
    recordType: "receipt",
    recordIds: job.recordIds ?? plan.recordIds,
    reason,
    rowsRemoved,
    actor,
  });
}

/** A receipt job may exist before its reversal; resume the whole receipt cleanup. */
async function resumeReceiptPurge(job: PurgeJobRow, actor?: Actor): Promise<PurgeRecordView | null> {
  if (!actor) throw new ApiError(500, "cleanup_needs_actor", "Reload Data Cleanup to finish the pending receipt cleanup.");
  const paymentId = job.recordIds?.[0];
  if (!paymentId) {
    await deletePurgeJob(job.key);
    return null;
  }
  let plan: ReceiptPlan;
  try {
    plan = await planReceipt(paymentId);
  } catch (error) {
    if (error instanceof ApiError && error.code === "not_found") return finalizePurgeJob(job);
    throw error;
  }
  return executeReceiptPurge(actor, plan, job, job.reason ?? "Permanent delete");
}

export async function purgeReceipt(actor: Actor, input: { paymentId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requireTestingMode(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planReceipt(input.paymentId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the receipt reference exactly: ${plan.recordLabel}`);
  const noteId = newId();
  const occurredAt = nowIso();
  const initialRows = receiptRowsRemoved(plan, plan.auditIds.length, plan.verified && plan.adjustableCentavos > 0);
  const payload: PurgeJobPayload = { paymentDetails: plan.paymentDetails ? [plan.paymentDetails] : [], expectedFiles: plan.files };
  // The intent is durable before the Finance change. If the reversal or delete
  // fails, the job remains and Data Cleanup can finish the same receipt purge.
  await createPurgeJob({
    key: noteId,
    actor,
    occurredAt,
    recordType: "receipt",
    recordIds: plan.recordIds,
    reason,
    rowsRemoved: initialRows,
    payload,
  });
  const job: PurgeJobRow = {
    key: noteId, actorId: actor.userId, occurredAt, recordType: "receipt", recordIds: plan.recordIds,
    reason, rowsRemoved: initialRows, payload,
  };
  try {
    return await executeReceiptPurge(actor, plan, job, reason);
  } catch (error) {
    if (error instanceof ReceiptCleanupPending) {
      throw new ApiError(409, "cleanup_pending", "The receipt was reversed but not fully deleted. The cleanup job is pending; reload Data Cleanup to finish it.");
    }
    // The reversal did not commit, so the job has no Finance change to finish.
    await deletePurgeJob(noteId);
    throw error;
  }
}

const BULK_LABELS: Record<Exclude<PurgeType, "audit">, string> = {
  customer: "customers",
  receipt: "receipts",
  sale: "sales",
  member: "members",
  staff: "staff",
};

async function planOne(type: Exclude<PurgeType, "audit">, id: string): Promise<PurgePreview> {
  if (type === "customer") return planCustomer(id);
  if (type === "receipt") return planReceipt(id);
  if (type === "sale") return planSale(id);
  if (type === "member") return planMember(id);
  return planStaff(id);
}

export async function previewBulk(actor: Actor, input: { type: Exclude<PurgeType, "audit">; ids: string[] }): Promise<PurgePreview> {
  await requireTestingMode(actor);
  const ids = [...new Set(input.ids)];
  if (ids.length === 0) throw new ApiError(422, "validation_failed", "Select at least one record.");
  if (ids.length > BULK_CAP) throw new ApiError(409, "bulk_cap", `Select ${BULK_CAP} records or fewer in one delete.`);
  const results = await Promise.all(ids.map(async (id) => {
    try {
      return { id, plan: await planOne(input.type, id) };
    } catch (error) {
      // A retry selection can still name a record another cleanup already removed.
      if (error instanceof ApiError && error.status === 404) return { id, plan: null };
      throw error;
    }
  }));
  const plans = results.flatMap((result) => (result.plan ? [result.plan] : []));
  const missingRecordIds = results.filter((result) => !result.plan).map((result) => result.id);
  const counts: Record<string, number> = {};
  for (const plan of plans) for (const [table, count] of Object.entries(plan.counts)) counts[table] = (counts[table] ?? 0) + count;
  return {
    type: input.type,
    recordIds: plans.flatMap((plan) => plan.recordIds),
    recordLabel: `${plans.length} ${BULK_LABELS[input.type]}`,
    counts,
    files: plans.reduce((sum, plan) => sum + plan.files, 0),
    moneyCentavos: plans.reduce((sum, plan) => sum + plan.moneyCentavos, 0),
    vipNumbers: [...new Set(plans.flatMap((plan) => plan.vipNumbers))],
    closedMonths: [...new Set(plans.flatMap((plan) => plan.closedMonths))],
    warnings: [...new Set(plans.flatMap((plan) => plan.warnings))],
    missingRecordIds,
  };
}

function planAccountIds(plan: PurgePreview): string[] {
  return "accountIds" in plan && Array.isArray(plan.accountIds) ? (plan.accountIds as string[]) : [];
}

export async function purgeBulk(actor: Actor, input: { type: Exclude<PurgeType, "audit">; ids: string[]; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requireTestingMode(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  if (input.confirmation.trim() !== "DELETE") throw new ApiError(422, "confirmation_mismatch", "Type DELETE to confirm a bulk delete.");
  const ids = [...new Set(input.ids)];
  if (ids.length === 0) throw new ApiError(422, "validation_failed", "Select at least one record.");
  if (ids.length > BULK_CAP) throw new ApiError(409, "bulk_cap", `Select ${BULK_CAP} records or fewer in one delete.`);
  // A record removed by another cleanup is skipped, so a retry is never blocked by a stale id.
  const results = await Promise.all(ids.map(async (id) => {
    try {
      return { id, plan: await planOne(input.type, id) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return { id, plan: null };
      throw error;
    }
  }));
  const plans = results.flatMap((result) => (result.plan ? [result.plan] : []));
  const missing = results.filter((result) => !result.plan).map((result) => result.id);
  if (plans.length === 0) throw new ApiError(409, "already_deleted", "None of the selected records still exist. Refresh the list and choose again.");
  // Each record keeps its own append-only note and cascade; the request only caps the run.
  // Refuse a protected selection before the first record is removed, so a retry
  // never starts from a half-finished batch.
  await assertSafeAccountTargets(actor, plans.flatMap(planAccountIds));
  const notes: PurgeRecordView[] = [];
  for (const [index, plan] of plans.entries()) {
    const id = plan.recordIds[0];
    try {
      if (input.type === "customer") notes.push(await purgeCustomer(actor, { customerId: id, confirmation: plan.recordLabel, reason }));
      else if (input.type === "receipt") notes.push(await purgeReceipt(actor, { paymentId: id, confirmation: plan.recordLabel, reason }));
      else if (input.type === "sale") notes.push(await purgeSale(actor, { saleId: id, confirmation: plan.recordLabel, reason }));
      else if (input.type === "member") notes.push(await purgeMember(actor, { memberId: id, confirmation: plan.recordLabel, reason }));
      else notes.push(await purgeStaff(actor, { staffId: id, confirmation: plan.recordLabel, reason }));
    } catch (error) {
      const completed = notes.map((note) => note.recordIds[0]).filter(Boolean);
      const remaining = plans.slice(index).map((item) => item.recordLabel);
      const detail = error instanceof ApiError ? error.message : "The record could not be deleted.";
      throw new ApiError(
        409,
        "bulk_partial",
        `Deleted ${notes.length} of ${plans.length}.${completed.length ? ` Removed: ${completed.join(", ")}.` : ""} Not removed: ${remaining.join(", ")}. ${detail}`,
        { completedRecordIds: completed.join(","), remainingRecordIds: plans.slice(index).flatMap((item) => item.recordIds).join(",") },
      );
    }
  }
  const rowsRemoved: Record<string, number> = {};
  for (const note of notes) for (const [table, count] of Object.entries(note.rowsRemoved)) rowsRemoved[table] = (rowsRemoved[table] ?? 0) + count;
  return {
    id: notes[0]?.id ?? newId(), occurredAt: nowIso(), recordType: `${input.type}-bulk`, recordIds: plans.flatMap((plan) => plan.recordIds), filter: null, reason,
    rowsRemoved, filesRemoved: notes.reduce((sum, note) => sum + note.filesRemoved, 0),
    failures: [
      ...(missing.length ? [`${missing.length} selected record(s) were already deleted and were skipped.`] : []),
      ...notes.flatMap((note) => note.failures),
    ],
    actorName: null,
  };
}

export async function previewPurge(actor: Actor, input: { type: Exclude<PurgeType, "audit">; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; ids?: string[] }): Promise<PurgePreview> {
  if (input.type === "customer" && input.customerId) return previewCustomer(actor, input.customerId);
  if (input.type === "receipt" && input.paymentId) return previewReceipt(actor, input.paymentId);
  if (input.type === "sale" && input.saleId) return previewSale(actor, input.saleId);
  if (input.type === "member" && input.memberId) return previewMember(actor, input.memberId);
  if (input.type === "staff" && input.staffId) return previewStaff(actor, input.staffId);
  if (input.ids?.length) return previewBulk(actor, { type: input.type, ids: input.ids });
  throw new ApiError(422, "validation_failed", `The ${input.type} record id is required.`);
}

export async function purge(
  actor: Actor,
  input: { type: Exclude<PurgeType, "audit">; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; ids?: string[]; confirmation: string; reason: string },
): Promise<PurgeRecordView> {
  if (input.type === "customer" && input.customerId) return purgeCustomer(actor, { customerId: input.customerId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "receipt" && input.paymentId) return purgeReceipt(actor, { paymentId: input.paymentId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "sale" && input.saleId) return purgeSale(actor, { saleId: input.saleId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "member" && input.memberId) return purgeMember(actor, { memberId: input.memberId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "staff" && input.staffId) return purgeStaff(actor, { staffId: input.staffId, confirmation: input.confirmation, reason: input.reason });
  if (input.ids?.length) return purgeBulk(actor, { type: input.type, ids: input.ids, confirmation: input.confirmation, reason: input.reason });
  throw new ApiError(422, "validation_failed", `The ${input.type} record id is required.`);
}

export async function listPurgeRecords(actor: Actor): Promise<PurgeRecordView[]> {
  requireSuperAdmin(actor);
  await resumePendingPurgeJobs(actor).catch(() => undefined);
  const rows = await listAll<PurgeRecordRow>(
    "purgeRecords", "id occurredAt recordType recordIds filter reason rowsRemoved filesRemoved failures actor { displayName }", { orderBy: "[{ occurredAt: DESC }]" },
  );
  return rows.map(purgeRecordView);
}

/**
 * Deletes delete notes themselves (owner instruction 2026-12-10). The removal leaves no audit entry and no new note:
 * a cleanup can be forgotten completely. Super Administrator only, and only while Testing mode is on.
 */
export async function deletePurgeRecords(actor: Actor, input: { ids?: string[]; all?: boolean }): Promise<{ deleted: number }> {
  await requireTestingMode(actor);
  const ids = input.all ? (await listAll<{ id: string }>("purgeRecords", "id")).map((row) => row.id) : (input.ids ?? []);
  if (!ids.length) throw new ApiError(422, "validation_failed", "Choose the delete notes to remove.");
  try {
    const result = await dbWrite<{ deleted: number }>(
      "mutation($ids: [UUID!]!) { deleted: purgeRecord_deleteMany(where: { id: { in: $ids } }) }",
      { ids },
    );
    return { deleted: result.deleted };
  } catch (error) {
    // A database that still has the old note-protection trigger or role revoke needs the updated SQL.
    const detail = error instanceof Error ? error.message : "";
    if (/purge_record is append-only|permission denied/i.test(detail)) {
      throw new ApiError(409, "note_removal_unavailable", "The database still protects delete notes. Apply the updated audit security SQL first.");
    }
    throw error;
  }
}

export type CleanupCandidate = { type: Exclude<PurgeType, "audit">; id: string; record: string; detail: string };

const CANDIDATE_PAGE_SIZE = 50;

type CandidateQuery = { where?: string; definitions?: string; variables?: Record<string, unknown>; orderBy: string };
async function candidatePage<T>(table: string, fields: string, query: CandidateQuery, page: number): Promise<{ rows: T[]; hasMore: boolean }> {
  const definitions = ["$limit: Int!", "$offset: Int!", query.definitions].filter(Boolean).join(", ");
  const where = query.where ? `where: ${query.where}, ` : "";
  const result = await dbRead<Record<string, T[]>>(
    `query(${definitions}) { ${table}(${where}orderBy: [${query.orderBy}], limit: $limit, offset: $offset) { ${fields} } }`,
    { ...query.variables, limit: CANDIDATE_PAGE_SIZE + 1, offset: (page - 1) * CANDIDATE_PAGE_SIZE },
  );
  const rows = result[table] ?? [];
  return { rows: rows.slice(0, CANDIDATE_PAGE_SIZE), hasMore: rows.length > CANDIDATE_PAGE_SIZE };
}

/**
 * One page of deletable records for the Data Cleanup list (review 2026-12-10): one record type at a
 * time, so a large database is never shipped to the browser. Super Administrator only.
 */
export async function cleanupCandidates(actor: Actor, input: { type: Exclude<PurgeType, "audit">; search?: string; page?: number }): Promise<{ items: CleanupCandidate[]; hasMore: boolean; pageSize: number }> {
  requireSuperAdmin(actor);
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const search = input.search?.trim() ?? "";
  const like = search ? { q: `%${search}%` } : {};
  const definitions = search ? "$q: String!" : "";
  const pageResult = async <T>(table: string, fields: string, query: CandidateQuery) => candidatePage<T>(table, fields, query, page);

  if (input.type === "customer") {
    const result = await pageResult<{ id: string; displayName: string; customerNumber: string | null; status: string }>("customers", "id displayName customerNumber status", {
      where: search ? "{ _or: [ { displayName: { pattern: { like: $q, ignoreCase: true } } }, { customerNumber: { pattern: { like: $q, ignoreCase: true } } } ] }" : undefined,
      definitions, variables: like, orderBy: "{ displayName: ASC }, { id: ASC }",
    });
    return { items: result.rows.map((row) => ({ type: "customer", id: row.id, record: row.displayName, detail: row.customerNumber ?? row.status })), hasMore: result.hasMore, pageSize: CANDIDATE_PAGE_SIZE };
  }
  if (input.type === "receipt") {
    const result = await pageResult<{ id: string; referenceNo: string | null; documentNo: string | null; amountCentavos: string; method: string; status: string }>("payments", "id referenceNo documentNo amountCentavos method status", {
      where: search ? "{ _or: [ { referenceNo: { pattern: { like: $q, ignoreCase: true } } }, { documentNo: { pattern: { like: $q, ignoreCase: true } } } ] }" : undefined,
      definitions, variables: like, orderBy: "{ paidDate: DESC }, { id: ASC }",
    });
    return { items: result.rows.map((row) => ({ type: "receipt", id: row.id, record: row.referenceNo ?? row.documentNo ?? row.id, detail: `${formatPeso(int64ToCentavos(row.amountCentavos))} · ${row.method} · ${row.status}` })), hasMore: result.hasMore, pageSize: CANDIDATE_PAGE_SIZE };
  }
  if (input.type === "sale") {
    const result = await pageResult<{ id: string; productCode: string; status: string; customer: { displayName: string } | null }>("sales", "id productCode status customer { displayName }", {
      where: search ? "{ _or: [ { productCode: { pattern: { like: $q, ignoreCase: true } } }, { customer: { displayName: { pattern: { like: $q, ignoreCase: true } } } } ] }" : undefined,
      definitions, variables: like, orderBy: "{ recordedDate: DESC }, { id: ASC }",
    });
    return { items: result.rows.map((row) => ({ type: "sale", id: row.id, record: row.customer?.displayName ?? row.id, detail: `${row.productCode} · ${row.status}` })), hasMore: result.hasMore, pageSize: CANDIDATE_PAGE_SIZE };
  }
  if (input.type === "member") {
    const result = await pageResult<{ id: string; displayName: string; designation: string; status: string }>("members", "id displayName designation status", {
      where: search ? '{ status: { ne: "deleted" }, displayName: { pattern: { like: $q, ignoreCase: true } } }' : '{ status: { ne: "deleted" } }',
      definitions, variables: like, orderBy: "{ displayName: ASC }, { id: ASC }",
    });
    return { items: result.rows.map((row) => ({ type: "member", id: row.id, record: row.displayName, detail: `${row.designation} · ${row.status}` })), hasMore: result.hasMore, pageSize: CANDIDATE_PAGE_SIZE };
  }
  const result = await pageResult<{ id: string; displayName: string; position: string; status: string }>("staffMembers", "id displayName position status", {
    where: search ? '{ status: { ne: "deleted" }, displayName: { pattern: { like: $q, ignoreCase: true } } }' : '{ status: { ne: "deleted" } }',
    definitions, variables: like, orderBy: "{ displayName: ASC }, { id: ASC }",
  });
  return { items: result.rows.map((row) => ({ type: "staff", id: row.id, record: row.displayName, detail: `${row.position} · ${row.status}` })), hasMore: result.hasMore, pageSize: CANDIDATE_PAGE_SIZE };
}
