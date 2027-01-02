import "server-only";
import { switchedOn } from "@/server/services/vip-work/store";
import { getAuth } from "firebase-admin/auth";
import { activeRoles } from "@/modules/identity/active-roles";
import type { Actor } from "@/server/auth/actor";
import { ApiError } from "@/server/api/errors";
import { dbRead, dbWrite, listAll, uniqueViolation } from "@/server/db";
import { getAdminApp } from "@/server/firebase-admin";
import { customerIdentityFileOf, deleteCustomerIdentityFiles, deletePaymentEvidenceFile, deletePortalFolder, deleteReceiptFolder, deleteSellerAvatarFile, deleteSignedAgreementFiles, deleteStaffAvatarFile, staffAvatarFileOf } from "@/server/storage";
import { signedAgreementFilesOf } from "@/server/repositories/records";
import { newId, nowIso, transact } from "@/server/services/common";
import { adjustPayment } from "@/server/services/payments";
import { guardedPurge, PURGE_SETTINGS_KEY, purgeDisabled } from "@/server/services/purge-gate";
import { remainingSuperAdmin, SUPER_ADMIN_MARKERS, superAdminLock } from "@/server/services/role-approval";
import type { PurgePreview, PurgeRecordView, PurgeSettings, PurgeType } from "@/modules/data-cleanup/types";

const BULK_CAP = 50;
const isSuperAdmin = (actor: Actor) => activeRoles(actor.identity).includes("super_admin");
const requireSuperAdmin = (actor: Actor) => {
  if (!isSuperAdmin(actor)) throw new ApiError(403, "forbidden", "Permanent delete is available only to the Super Administrator.");
};

async function settingsRow() {
  const result = await dbRead<{ purgeSettingss: Array<PurgeSettings & { id: string }> }>(
    `query($key: String!) { purgeSettingss(where: { key: { eq: $key } }, limit: 1) { id testingMode updatedAt } }`,
    { key: PURGE_SETTINGS_KEY },
  );
  return result.purgeSettingss[0];
}

export async function getPurgeSettings(actor: Actor): Promise<PurgeSettings> {
  requireSuperAdmin(actor);
  const row = await settingsRow();
  return { testingMode: row?.testingMode ?? false, updatedAt: row?.updatedAt ?? null };
}

export async function setTestingMode(actor: Actor, testingMode: boolean): Promise<PurgeSettings> {
  requireSuperAdmin(actor);
  const row = await settingsRow();
  if ((row?.testingMode ?? false) === testingMode) return { testingMode, updatedAt: row?.updatedAt ?? null };
  const id = row?.id ?? newId();
  const updatedAt = nowIso();
  const data = { testingMode, updatedById: actor.userId, updatedAt };
  try {
    await transact(actor, {
      variableDefinitions: row ? "$id: UUID!, $previous: Boolean!, $data: PurgeSettings_Data!" : "$data: PurgeSettings_Data!",
      fields: row
        ? 'setting: purgeSettings_updateMany(where: { id: { eq: $id }, testingMode: { eq: $previous } }, data: $data) @check(expr: "this == 1", message: "STALE_ROW")'
        : "setting: purgeSettings_insert(data: $data)",
      variables: row ? { id, previous: row.testingMode, data } : { data: { id, key: PURGE_SETTINGS_KEY, ...data } },
      audit: [{ action: "PERMANENT_DELETE_SETTING_CHANGED", entityType: "purgeSettings", entityId: id, details: { module: "organization", previousValue: testingMode ? "Off" : "On", newValue: testingMode ? "On" : "Off" } }],
    });
  } catch (error) {
    if (!row && uniqueViolation(error)) throw new ApiError(409, "retry", "Another change was saved. Reload and try again.");
    throw error;
  }
  return { testingMode, updatedAt };
}

async function requirePermanentDelete(actor: Actor): Promise<void> {
  requireSuperAdmin(actor);
  if (!(await settingsRow())?.testingMode) throw purgeDisabled();
}

function transactPurge<T = void>(actor: Actor, input: Parameters<typeof transact>[1], removesAccounts = false) {
  return transact<T>(actor, guardedPurge(removesAccounts ? {
    ...input,
    fields: `${superAdminLock}\n${input.fields}\nquery @redact { ${remainingSuperAdmin} }`,
    markers: { ...SUPER_ADMIN_MARKERS, ...input.markers },
  } : input));
}

type PurgeJobPayload = {
  customerProfile?: Record<string, unknown> | null;
  paymentDetails?: Array<Record<string, unknown> | null>;
  contractDetails?: Array<Record<string, unknown> | null>;
  /** App access rows whose stored pictures go too, whatever the rows say about them. */
  portalAccessIds?: string[];
  /** Stored photos of the paper receipts members sent. */
  receiptIds?: string[];
  memberProfile?: Record<string, unknown> | null;
  staffProfile?: Record<string, unknown> | null;
  firebaseUids?: string[];
  expectedFiles?: number;
  receiptReversed?: boolean;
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
    `query { roleAssignments(where: { role: { eq: "super_admin" }, status: { eq: "active" }, user: { status: { eq: "active" } } }) { user { id } } }`,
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
  await transactPurge(input.actor, {
    variableDefinitions: "$d: PurgeJob_Data!, $receiptId: UUID!",
    fields: `query @redact { payment(id: $receiptId) @check(expr: "this != null", message: "STALE_ROW") { id } }
      purgeJob_insert(data: $d)`,
    audit: [],
    variables: { receiptId: input.recordIds[0], d: {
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
    } },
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

/** Writes the one final note and removes the job. Safe to call twice. */
async function finalizePurgeJob(
  job: PurgeJobRow,
  overrides: { payload?: PurgeJobPayload; rowsRemoved?: Record<string, number> } = {},
): Promise<PurgeRecordView> {
  const payload = overrides.payload ?? job.payload ?? {};
  let filesRemoved = 0;
  const failures: string[] = [];
  if (job.recordType === "customer") {
    const identity = await deleteCustomerIdentityFiles(payload.customerProfile ?? null, job.recordIds?.[0]);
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
  for (const details of payload.contractDetails ?? []) {
    const signed = await deleteSignedAgreementFiles(details);
    filesRemoved += signed.removed;
    failures.push(...signed.failures);
  }
  for (const accessId of payload.portalAccessIds ?? []) {
    const { removed, failed } = await deletePortalFolder(accessId);
    filesRemoved += removed;
    if (failed) failures.push("member app picture");
  }
  for (const receiptId of payload.receiptIds ?? []) {
    const { removed, failed } = await deleteReceiptFolder(receiptId);
    filesRemoved += removed;
    if (failed) failures.push("member receipt photo");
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

/** The receipts members sent, and how many of them have a photo. */
async function receiptRows(where: string, variableDefinitions: string, variables: { ids: string[]; id?: string }): Promise<{ portalReceipts: string[]; receiptPhotos: number }> {
  if (!variables.ids.length && !variables.id) return { portalReceipts: [], receiptPhotos: 0 };
  const rows = await listAll<{ id: string; photoPath: string | null }>("portalReceipts", "id photoPath", { where, variableDefinitions, variables });
  return { portalReceipts: rows.map((row) => row.id), receiptPhotos: rows.filter((row) => row.photoPath).length };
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
  contractDetails: Array<Record<string, unknown> | null>;
  payoutLists: Array<{ id: string; month: string; entries: Array<Record<string, unknown>>; approvedCommissionIds: string[]; offsets: Array<Record<string, unknown>>; paid: boolean }>;
  ledgerKeys: Array<{ membershipId: string; tranche: number; bucket: string; type: string }>;
  tables: Record<string, string[]>;
};

type BookingRows = { stayBookings: string[]; stayWaits: string[]; tableBookings: string[] };

/** Stays, waiting-list entries and tables of these cards, or booked by this customer. */
async function bookingRows(memberships: string[], customerId?: string): Promise<BookingRows> {
  if (!memberships.length && !customerId) return { stayBookings: [], stayWaits: [], tableBookings: [] };
  const where = customerId ? "{ _or: [ { membership: { id: { in: $ids } } }, { customer: { id: { eq: $id } } } ] }" : "{ membership: { id: { in: $ids } } }";
  const [stayBookings, stayWaits, tableBookings] = await Promise.all(["stayBookings", "stayWaits", "tableBookings"].map((table) =>
    listIds(table, where, customerId ? "$ids: [UUID!]!, $id: UUID!" : "$ids: [UUID!]!", { ids: memberships, ...(customerId ? { id: customerId } : {}) })));
  return { stayBookings, stayWaits, tableBookings };
}

const bookingCounts = (rows: BookingRows) => ({ stayBookings: rows.stayBookings.length, stayWaits: rows.stayWaits.length, tableBookings: rows.tableBookings.length });

/**
 * An old-records batch keeps no name of a deleted record and no account that is gone. Its tables are read only while that feature is on,
 * because the live database gets them together with the switch.
 */
function cleanOldRecords(actor: Actor, target: { savedIds?: string[]; accountIds?: string[] }, definitions: string[], fields: string[], variables: Record<string, unknown>): void {
  if (!switchedOn("AFHOMES_OLD_RECORDS_LIVE")) return;
  if (target.savedIds?.length) {
    definitions.push("$oldSaved: [String!]!");
    fields.push('oldRows: historyBatchRow_updateMany(where: { savedRecordId: { in: $oldSaved } }, data: { customerName: "Deleted", payload: null, followUp: null, openKey: null })');
    variables.oldSaved = target.savedIds;
  }
  if (target.accountIds?.length) {
    definitions.push("$oldAccounts: [UUID!]!", "$oldOwner: UUID!");
    fields.push("oldBatches: historyBatch_updateMany(where: { enteredBy: { id: { in: $oldAccounts } } }, data: { enteredById: $oldOwner })");
    Object.assign(variables, { oldAccounts: target.accountIds, oldOwner: actor.userId });
  }
}

/** Points movements and room nights have no id of their own; they go with their stay or waiting-list entry. */
function deleteBookings(rows: Record<string, string[]>, definitions: string[], fields: string[], variables: Record<string, unknown>): void {
  // Hotel stays booked at the desk are VIP records and hold rooms too.
  const holders = [...rows.stayBookings, ...rows.stayWaits, ...(rows.vipRecords ?? [])];
  if (holders.length) {
    definitions.push("$roomHolders: [String!]!");
    fields.push("roomNights: stayNightClaim_deleteMany(where: { _or: [ { bookingId: { in: $roomHolders } }, { waitId: { in: $roomHolders } } ] })");
    variables.roomHolders = holders;
  }
  if (rows.stayBookings.length) {
    definitions.push("$stayIds: [UUID!]!");
    fields.push("stayMoves: stayPointsMovement_deleteMany(where: { booking: { id: { in: $stayIds } } })", "stays: stayBooking_deleteMany(where: { id: { in: $stayIds } })");
    variables.stayIds = rows.stayBookings;
  }
  if (rows.stayWaits.length) {
    definitions.push("$waitIds: [UUID!]!");
    fields.push("waits: stayWait_deleteMany(where: { id: { in: $waitIds } })");
    variables.waitIds = rows.stayWaits;
  }
  if (rows.tableBookings.length) {
    definitions.push("$tableIds: [UUID!]!");
    fields.push("tables: tableBooking_deleteMany(where: { id: { in: $tableIds } })");
    variables.tableIds = rows.tableBookings;
  }
}

async function planCustomer(customerId: string): Promise<CustomerPlan> {
  const customer = (await dbRead<{ customer: { id: string; displayName: string; profile: Record<string, unknown> | null } | null }>(
    `query($id: UUID!) { customer(id: $id) { id displayName profile } }`,
    { id: customerId },
  )).customer;
  if (!customer) throw new ApiError(404, "not_found", "Customer not found.");

  const contracts = await listAll<{ id: string; vipNumber: string | null; details: Record<string, unknown> | null }>("contracts", "id vipNumber details", { where: "{ customer: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: customerId } });
  const contractIds = contracts.map((row) => row.id);
  const contractDetails = contracts.map((row) => row.details);
  const sales = await listIds("sales", "{ customer: { id: { eq: $id } } }", "$id: UUID!", { id: customerId });
  const payments = await listAll<{ id: string; amountCentavos: string; status: string; countedDate: string | null; paidDate: string; details: Record<string, unknown> | null }>(
    "payments", "id amountCentavos status countedDate paidDate details", { where: "{ customer: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: customerId } },
  );
  const paymentIds = payments.map((row) => row.id);
  // A transferred card belongs to someone else but still hangs on this customer's contract, so it goes with the contract.
  const memberships = await listIds("memberships", "{ _or: [ { customer: { id: { eq: $id } } }, { contract: { id: { in: $contracts } } } ] }", "$id: UUID!, $contracts: [UUID!]!", { id: customerId, contracts: contractIds });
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
  const serviceRequests = contractIds.length ? await listIds("vipServiceRequests", "{ contract: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: contractIds }) : [];
  const vipRecords = memberships.length ? await listIds("vipRecords", "{ membershipRef: { in: $ids } }", "$ids: [String!]!", { ids: memberships }) : [];
  const unmatched = paymentIds.length ? await listIds("unmatchedReceipts", "{ matchedPayment: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: paymentIds }) : [];
  // A transferred card keeps the former holder on its app access until staff give the new holder a code, so both links are searched.
  const portalRows = await listAll<{ id: string; photoPath: string | null }>("portalAccesses", "id photoPath", { where: "{ _or: [ { membership: { id: { in: $ids } } }, { customer: { id: { eq: $id } } } ] }", variableDefinitions: "$ids: [UUID!]!, $id: UUID!", variables: { ids: memberships, id: customerId } });
  const portalAccesses = portalRows.map((row) => row.id);
  const portalSessions = portalAccesses.length ? await listIds("portalSessions", "{ access: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: portalAccesses }) : [];
  const portalFiles = portalRows.filter((row) => row.photoPath).length;
  const familyAccesses = await listIds("portalFamilyAccesses", "{ _or: [ { membership: { id: { in: $ids } } }, { customer: { id: { eq: $id } } } ] }", "$ids: [UUID!]!, $id: UUID!", { ids: memberships, id: customerId });
  const familySessions = familyAccesses.length ? await listIds("portalFamilySessions", "{ access: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: familyAccesses }) : [];
  const followUps = contractIds.length ? await listIds("collectionFollowUps", "{ contract: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: contractIds }) : [];
  const bookings = await bookingRows(memberships, customerId);
  const { portalReceipts, receiptPhotos } = await receiptRows("{ _or: [ { membership: { id: { in: $ids } } }, { customer: { id: { eq: $id } } } ] }", "$ids: [UUID!]!, $id: UUID!", { ids: memberships, id: customerId });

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

  const allIds = [customerId, ...contractIds, ...sales, ...paymentIds, ...memberships, ...igpSales, ...igpBuyerMemberships, ...paymentAdjustments, ...saleAdjustments, ...commissions, ...clawbacks, ...resortSpends, ...waivers, ...unmatched, ...portalAccesses, ...portalSessions, ...familyAccesses, ...familySessions, ...followUps, ...portalReceipts, ...serviceRequests, ...Object.values(bookings).flat()];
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
    vipServiceRequests: serviceRequests.length,
    vipRecords: vipRecords.length,
    unmatchedReceipts: unmatched.length,
    portalAccesses: portalAccesses.length,
    portalSessions: portalSessions.length,
    portalFamilyAccesses: familyAccesses.length,
    portalFamilySessions: familySessions.length,
    collectionFollowUps: followUps.length,
    portalReceipts: portalReceipts.length,
    ...bookingCounts(bookings),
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
    contractDetails,
    payoutLists,
    ledgerKeys,
    counts,
    files: ["primary", "supplementary"].filter((holder) => customerIdentityFileOf(customer.profile, holder as "primary" | "supplementary")).length
      + payments.filter((payment) => payment.details?.evidence).length
      + contractDetails.reduce((sum, details) => sum + signedAgreementFilesOf(details as never).length, 0)
      + portalFiles + receiptPhotos,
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
      memberships, resortSpends, stayPointsWaivers: waivers, unmatchedReceipts: unmatched, portalAccesses, portalSessions, portalFamilyAccesses: familyAccesses, portalFamilySessions: familySessions, collectionFollowUps: followUps, portalReceipts, vipServiceRequests: serviceRequests, vipRecords, ...bookings,
      igpSales, igpBuyerMemberships, auditEvents: auditIds,
    },
  };
}

export async function previewCustomer(actor: Actor, customerId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planCustomer(customerId);
}

export async function purgeCustomer(actor: Actor, input: { customerId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planCustomer(input.customerId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the customer name exactly: ${plan.recordLabel}`);
  const rowsRemoved = Object.fromEntries(Object.entries(plan.tables).filter(([, ids]) => ids.length > 0).map(([table, ids]) => [table, ids.length]));
  if (plan.ledgerKeys.length > 0) rowsRemoved.stayPointsLedgerEntries = plan.ledgerKeys.length;
  const noteId = newId();
  const occurredAt = nowIso();
  const jobPayload: PurgeJobPayload = { customerProfile: plan.customerProfile, paymentDetails: plan.paymentDetails, contractDetails: plan.contractDetails, portalAccessIds: plan.tables.portalAccesses, receiptIds: plan.tables.portalReceipts, expectedFiles: plan.files };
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
  deleteBookings(plan.tables, definitions, fields, variables);
  deleteStep("portalReceiptIds", "portalReceipt", plan.tables.portalReceipts);
  deleteStep("portalSessionIds", "portalSession", plan.tables.portalSessions);
  deleteStep("portalAccessIds", "portalAccess", plan.tables.portalAccesses);
  deleteStep("familySessionIds", "portalFamilySession", plan.tables.portalFamilySessions);
  deleteStep("familyAccessIds", "portalFamilyAccess", plan.tables.portalFamilyAccesses);
  deleteStep("vipRecordIds", "vipRecord", plan.tables.vipRecords);
  deleteStep("membershipIds", "membership", plan.tables.memberships);
  deleteStep("saleIds", "sale", plan.tables.sales);
  deleteStep("serviceRequestIds", "vipServiceRequest", plan.tables.vipServiceRequests);
  deleteStep("followUpIds", "collectionFollowUp", plan.tables.collectionFollowUps);
  cleanOldRecords(actor, { savedIds: plan.tables.contracts }, definitions, fields, variables);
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
  // Owner instruction 2026-12-10: a cleanup is not written to the audit log. Closing a month stays audited below.
  const audits = [
    ...plan.closedMonths.map((month) => ({ action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE", entityType: "month", entityId: month, details: { module: "finance", reason } })),
  ];
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: audits });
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
  contractDetails: Array<Record<string, unknown> | null>;
  paymentDetails: Array<Record<string, unknown> | null>;
  payoutLists: PayoutRewrite[];
  tables: Record<string, string[]>;
};

async function planSale(saleId: string): Promise<SalePlan> {
  const sale = (await dbRead<{
    sale: { id: string; productCode: string; valueCentavos: string; status: string; recordedDate: string; contract: { id: string; vipNumber: string | null; details: Record<string, unknown> | null } | null; customer: { displayName: string } | null } | null;
  }>(`query($id: UUID!) { sale(id: $id) { id productCode valueCentavos status recordedDate contract { id vipNumber details } customer { displayName } } }`, { id: saleId })).sale;
  if (!sale) throw new ApiError(404, "not_found", "Sale not found.");
  const contractId = sale.contract?.id;
  if (!contractId) throw new ApiError(409, "contract_missing", "This sale has no contract to delete with it.");
  const contractDetails = [sale.contract?.details ?? null];

  const payments = await listAll<{ id: string; amountCentavos: string; status: string; countedDate: string | null; paidDate: string; details: Record<string, unknown> | null }>(
    "payments", "id amountCentavos status countedDate paidDate details", { where: "{ contract: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: contractId } },
  );
  const paymentIds = payments.map((row) => row.id);
  const memberships = await listIds("memberships", "{ contract: { id: { eq: $id } } }", "$id: UUID!", { id: contractId });
  const paymentAdjustments = paymentIds.length ? await listIds("paymentAdjustments", "{ payment: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: paymentIds }) : [];
  const serviceRequests = await listIds("vipServiceRequests", "{ contract: { id: { eq: $id } } }", "$id: UUID!", { id: contractId });
  const vipRecords = memberships.length ? await listIds("vipRecords", "{ membershipRef: { in: $ids } }", "$ids: [String!]!", { ids: memberships }) : [];
  const saleAdjustments = await listIds("saleAdjustments", "{ sale: { id: { eq: $id } } }", "$id: UUID!", { id: saleId });
  const unmatched = paymentIds.length ? await listIds("unmatchedReceipts", "{ matchedPayment: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: paymentIds }) : [];
  const commissions = await listIds("commissions", "{ sale: { id: { eq: $id } } }", "$id: UUID!", { id: saleId });
  const clawbacks = commissions.length ? await listIds("commissionClawbacks", "{ commission: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: commissions }) : [];
  const portalRows = await listAll<{ id: string; photoPath: string | null }>("portalAccesses", "id photoPath", { where: "{ membership: { id: { in: $ids } } }", variableDefinitions: "$ids: [UUID!]!", variables: { ids: memberships } });
  const portalAccesses = portalRows.map((row) => row.id);
  const portalSessions = portalAccesses.length ? await listIds("portalSessions", "{ access: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: portalAccesses }) : [];
  const portalFiles = portalRows.filter((row) => row.photoPath).length;
  const familyAccesses = memberships.length ? await listIds("portalFamilyAccesses", "{ membership: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: memberships }) : [];
  const familySessions = familyAccesses.length ? await listIds("portalFamilySessions", "{ access: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: familyAccesses }) : [];
  const followUps = await listIds("collectionFollowUps", "{ contract: { id: { eq: $id } } }", "$id: UUID!", { id: contractId });
  const bookings = await bookingRows(memberships);
  const { portalReceipts, receiptPhotos } = await receiptRows("{ membership: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: memberships });
  const lists = await payoutRewrites(commissions, clawbacks);
  const allIds = [saleId, contractId, ...paymentIds, ...memberships, ...paymentAdjustments, ...saleAdjustments, ...unmatched, ...commissions, ...clawbacks, ...portalAccesses, ...portalSessions, ...familyAccesses, ...familySessions, ...followUps, ...portalReceipts, ...serviceRequests, ...Object.values(bookings).flat()];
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
    memberships, portalAccesses, portalSessions, portalFamilyAccesses: familyAccesses, portalFamilySessions: familySessions, collectionFollowUps: followUps, portalReceipts, unmatchedReceipts: unmatched, vipServiceRequests: serviceRequests, vipRecords, ...bookings, sales: [saleId], contracts: [contractId], auditEvents: auditIds,
  };
  return {
    type: "sale", recordIds: [saleId], recordLabel: label, saleId, contractId,
    contractDetails, paymentDetails: payments.map((row) => row.details), payoutLists: lists, tables,
    counts: {
      sales: 1, contracts: 1, payments: paymentIds.length, paymentAdjustments: paymentAdjustments.length,
      saleAdjustments: saleAdjustments.length, commissions: commissions.length, commissionClawbacks: clawbacks.length,
      memberships: memberships.length, portalAccesses: portalAccesses.length, portalSessions: portalSessions.length, portalFamilyAccesses: familyAccesses.length, portalFamilySessions: familySessions.length, collectionFollowUps: followUps.length, portalReceipts: portalReceipts.length, unmatchedReceipts: unmatched.length, vipServiceRequests: serviceRequests.length, vipRecords: vipRecords.length, ...bookingCounts(bookings), auditEvents: auditIds.length,
    },
    files: payments.filter((row) => row.details?.evidence).length + contractDetails.reduce((sum, details) => sum + signedAgreementFilesOf(details as never).length, 0) + portalFiles + receiptPhotos,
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
  await requirePermanentDelete(actor);
  return planSale(saleId);
}

export async function purgeSale(actor: Actor, input: { saleId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planSale(input.saleId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the sale reference exactly: ${plan.recordLabel}`);
  const rowsRemoved = Object.fromEntries(Object.entries(plan.tables).filter(([, ids]) => ids.length > 0).map(([table, ids]) => [table, ids.length]));
  const noteId = newId();
  const occurredAt = nowIso();
  const jobPayload: PurgeJobPayload = { paymentDetails: plan.paymentDetails, contractDetails: plan.contractDetails, portalAccessIds: plan.tables.portalAccesses, receiptIds: plan.tables.portalReceipts, expectedFiles: plan.files };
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
  deleteBookings(plan.tables, definitions, fields, variables);
  deleteStep("portalReceiptIds", "portalReceipt", plan.tables.portalReceipts);
  deleteStep("portalSessionIds", "portalSession", plan.tables.portalSessions);
  deleteStep("portalAccessIds", "portalAccess", plan.tables.portalAccesses);
  deleteStep("familySessionIds", "portalFamilySession", plan.tables.portalFamilySessions);
  deleteStep("familyAccessIds", "portalFamilyAccess", plan.tables.portalFamilyAccesses);
  deleteStep("vipRecordIds", "vipRecord", plan.tables.vipRecords);
  deleteStep("membershipIds", "membership", plan.tables.memberships);
  deleteStep("saleIds", "sale", plan.tables.sales);
  deleteStep("serviceRequestIds", "vipServiceRequest", plan.tables.vipServiceRequests);
  deleteStep("followUpIds", "collectionFollowUp", plan.tables.collectionFollowUps);
  cleanOldRecords(actor, { savedIds: plan.tables.contracts }, definitions, fields, variables);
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
  await transactPurge(actor, {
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
  await requirePermanentDelete(actor);
  return planMember(memberId);
}

export async function purgeMember(actor: Actor, input: { memberId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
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
  cleanOldRecords(actor, { savedIds: [plan.memberId], accountIds: plan.accountIds }, definitions, fields, variables);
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
  await transactPurge(actor, {
    variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables,
    audit: [
      ...plan.closedMonths.map((month) => ({ action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE", entityType: "month", entityId: month, details: { module: "finance", reason } })),
    ],
  }, plan.accountIds.length > 0);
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
  await requirePermanentDelete(actor);
  return planStaff(staffId);
}

export async function purgeStaff(actor: Actor, input: { staffId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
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
  cleanOldRecords(actor, { accountIds: plan.accountIds }, definitions, fields, variables);
  deleteStep("accountIds", "userAccount", plan.tables.userAccounts);
  deleteStep("staffIds", "staffMember", plan.tables.staffMembers);
  deleteStep("auditIds", "auditEvent", plan.tables.auditEvents);
  await transactPurge(actor, {
    variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [],
  }, plan.accountIds.length > 0);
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
  await requirePermanentDelete(actor);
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
  const needsReversal = !job.payload?.receiptReversed && plan.verified && plan.adjustableCentavos > 0;
  if (needsReversal) {
    try {
      await adjustPayment(actor, plan.paymentId, { kind: "reversal", amountCentavos: plan.adjustableCentavos, reason: `Permanent delete: ${reason}` }, { key: job.key, payload: job.payload ?? {} });
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "duplicate_adjustment")) throw error;
    }
  }
  const auditIds = await auditIdsFor([plan.paymentId, ...plan.unmatchedIds]);
  const rowsRemoved = receiptRowsRemoved(plan, auditIds.length, needsReversal);
  await transactPurge(actor, {
    variableDefinitions: "$paymentId: UUID!, $auditIds: [UUID!]!, $jobKey: String!, $rowsRemoved: Any!",
    fields: [
      "adjustments: paymentAdjustment_deleteMany(where: { payment: { id: { eq: $paymentId } } })",
      "unmatched: unmatchedReceipt_deleteMany(where: { matchedPayment: { id: { eq: $paymentId } } })",
      'payment: payment_deleteMany(where: { id: { eq: $paymentId } }) @check(expr: "this == 1", message: "STALE_ROW")',
      'job: purgeJob_updateMany(where: { key: { eq: $jobKey } }, data: { rowsRemoved: $rowsRemoved }) @check(expr: "this == 1", message: "STALE_ROW")',
      "audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })",
    ].join("\n"),
    variables: { paymentId: plan.paymentId, auditIds, jobKey: job.key, rowsRemoved },
    audit: [
      ...plan.closedMonths.map((month) => ({ action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE", entityType: "month", entityId: month, details: { module: "finance", reason } })),
    ],
  });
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
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planReceipt(input.paymentId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the receipt reference exactly: ${plan.recordLabel}`);
  // A receipt's UUID is also its new job key. The unique key admits only one
  // intent; read older jobs too so upgrades do not strand a pending cleanup.
  const pending = async () => (await listAll<PurgeJobRow>(
    "purgeJobs", "key actorId occurredAt recordType recordIds reason rowsRemoved payload",
    { where: '{ recordType: { eq: "receipt" } }' },
  )).find((job) => job.recordIds?.[0] === input.paymentId);
  let job = await pending();
  if (!job) {
    const key = input.paymentId;
    const occurredAt = nowIso();
    const rowsRemoved = receiptRowsRemoved(plan, plan.auditIds.length, plan.verified && plan.adjustableCentavos > 0);
    const payload: PurgeJobPayload = { paymentDetails: plan.paymentDetails ? [plan.paymentDetails] : [], expectedFiles: plan.files };
    try {
      await createPurgeJob({ key, actor, occurredAt, recordType: "receipt", recordIds: plan.recordIds, reason, rowsRemoved, payload });
      job = { key, actorId: actor.userId, occurredAt, recordType: "receipt", recordIds: plan.recordIds, reason, rowsRemoved, payload };
    } catch (error) {
      if (!uniqueViolation(error)) throw error;
      job = await pending();
      if (!job) throw error;
    }
  }
  try {
    return await executeReceiptPurge(actor, await planReceipt(input.paymentId), job, job.reason ?? reason);
  } catch (error) {
    // A failure after commit (including the payment reread) cannot prove that
    // the reversal did not happen. Keep the durable intent for reconciliation.
    const completed = await dbRead<{ purgeRecord: PurgeRecordRow | null }>(
      `query($id: UUID!) { purgeRecord(id: $id) { id occurredAt recordType recordIds filter reason rowsRemoved filesRemoved failures actor { displayName } } }`,
      { id: job.key },
    ).catch(() => null);
    if (completed?.purgeRecord) return purgeRecordView(completed.purgeRecord);
    if (error instanceof ApiError && error.code === "testing_mode_off") throw error;
    throw new ApiError(409, "cleanup_pending", "Receipt cleanup did not finish. The job is saved; retry from Data Cleanup when permanent delete is on.");
  }
}

const BULK_LABELS: Record<Exclude<PurgeType, "audit">, string> = {
  customer: "customers",
  receipt: "receipts",
  sale: "sales",
  member: "members",
  staff: "staff",
  department: "departments",
  role: "roles",
  account: "accounts",
  tierLevel: "card levels",
  product: "products",
  outlet: "outlets",
  referenceEntry: "list entries",
  igpUnit: "units or lots",
  igpProject: "IGP projects",
};

type DepartmentPlan = PurgePreview & {
  departmentId: string;
  roleIds: string[];
  staffIds: string[];
};

/** A department's own roles go with it; staff stay and only lose the department link (owner decision, 2026-12-13). */
async function planDepartment(departmentId: string): Promise<DepartmentPlan> {
  const department = (await dbRead<{ department: { id: string; name: string } | null }>(
    `query($id: UUID!) { department(id: $id) { id name } }`, { id: departmentId },
  )).department;
  if (!department) throw new ApiError(404, "not_found", "Department not found.");
  const roleIds = await listIds("departmentRoles", "{ department: { id: { eq: $id } } }", "$id: UUID!", { id: departmentId });
  const staffIds = await listIds("staffMembers", "{ department: { id: { eq: $id } } }", "$id: UUID!", { id: departmentId });
  const head = (await dbRead<{ department: { headStaffId: string | null } | null }>(
    `query($id: UUID!) { department(id: $id) { headStaffId } }`, { id: departmentId },
  )).department?.headStaffId ?? null;
  const auditIds = await auditIdsFor([departmentId, ...roleIds]);
  return {
    type: "department",
    recordIds: [departmentId],
    recordLabel: department.name,
    departmentId,
    roleIds,
    staffIds,
    counts: {
      departments: 1,
      departmentRoles: roleIds.length,
      staffMembersUnlinked: staffIds.length,
      auditEvents: auditIds.length,
    },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [
      ...(roleIds.length ? [`${roleIds.length} department role(s) will be deleted. Any staff using them lose that role.`] : []),
      ...(staffIds.length ? [`${staffIds.length} staff member(s) will be left without a department.`] : []),
      ...(head ? ["The department head link is cleared."] : []),
    ],
  };
}

async function planOne(type: Exclude<PurgeType, "audit">, id: string): Promise<PurgePreview> {
  if (type === "customer") return planCustomer(id);
  if (type === "receipt") return planReceipt(id);
  if (type === "sale") return planSale(id);
  if (type === "member") return planMember(id);
  if (type === "department") return planDepartment(id);
  if (type === "role") return planRole(id);
  if (type === "account") return planAccount(id);
  if (type === "tierLevel") return planTierLevel(id);
  if (type === "product") return planProduct(id);
  if (type === "igpProject") return planIgpProject(id);
  return planStaff(id);
}

type RolePlan = PurgePreview & {
  roleId: string;
  staffIds: string[];
};

/** A role is removed; staff who held it keep their employee record and department, and lose only the role link (owner decision, 2026-12-13). */
async function planRole(roleId: string): Promise<RolePlan> {
  const role = (await dbRead<{ departmentRole: { id: string; name: string } | null }>(
    `query($id: UUID!) { departmentRole(id: $id) { id name } }`, { id: roleId },
  )).departmentRole;
  if (!role) throw new ApiError(404, "not_found", "Role not found.");
  const staffIds = await listIds("staffMembers", "{ departmentRole: { id: { eq: $id } } }", "$id: UUID!", { id: roleId });
  const auditIds = await auditIdsFor([roleId]);
  return {
    type: "role",
    recordIds: [roleId],
    recordLabel: role.name,
    roleId,
    staffIds,
    counts: {
      departmentRoles: 1,
      staffMembersUnlinked: staffIds.length,
      auditEvents: auditIds.length,
    },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [
      ...(staffIds.length ? [`${staffIds.length} staff member(s) lose this role. They keep their department.`] : []),
    ],
  };
}

export async function previewRole(actor: Actor, roleId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planRole(roleId);
}

export async function purgeRole(actor: Actor, input: { roleId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planRole(input.roleId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the role name exactly: ${plan.recordLabel}`);
  const rowsRemoved: Record<string, number> = { departmentRoles: 1 };
  if (plan.staffIds.length) rowsRemoved.staffMembersUnlinked = plan.staffIds.length;
  const auditIds = await auditIdsFor([input.roleId]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const noteId = newId();
  const occurredAt = nowIso();
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$roleId: UUID!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    "role: departmentRole_deleteMany(where: { id: { eq: $roleId } })",
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "role", recordIds: plan.recordIds, reason, rowsRemoved, payload: {} }),
    roleId: input.roleId,
  };
  // Staff keep their row. The role link is cleared through the id field, the form the department purge uses.
  plan.staffIds.forEach((staffId, index) => {
    definitions.push(`$staff${index}: UUID!`);
    fields.push(`staff${index}: staffMember_update(id: $staff${index}, data: { departmentRoleId: null })`);
    variables[`staff${index}`] = staffId;
  });
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] });
  return finishOrPending({ noteId, occurredAt, recordType: "role", recordIds: plan.recordIds, reason, rowsRemoved });
}

type AccountPlan = PurgePreview & {
  accountId: string;
  accountIds: string[];
  firebaseUids: string[];
  statusEventIds: string[];
  reviewIds: string[];
  waiverIds: string[];
};

/**
 * A standalone sign-in account (one not linked to an employee). Its role links and status history are removed with it.
 * Allowance reviews and waiver requests it made are reassigned to the actor, as the staff purge does.
 */
async function planAccount(accountId: string): Promise<AccountPlan> {
  const account = (await dbRead<{ userAccount: { id: string; displayName: string; firebaseUid: string | null; staff: { id: string } | null } | null }>(
    `query($id: UUID!) { userAccount(id: $id) { id displayName firebaseUid staff { id } } }`, { id: accountId },
  )).userAccount;
  if (!account) throw new ApiError(404, "not_found", "Account not found.");
  if (account.staff) throw new ApiError(409, "linked_to_staff", "This account belongs to an employee. Delete the employee record to remove it.");
  const statusEventIds = await listIds("accountStatusEvents", "{ account: { id: { eq: $id } } }", "$id: UUID!", { id: accountId });
  const reviewIds = await listIds("allowanceReviews", "{ reviewedBy: { id: { eq: $id } } }", "$id: UUID!", { id: accountId });
  const waiverIds = await listIds("stayPointsWaivers", "{ requestedBy: { id: { eq: $id } } }", "$id: UUID!", { id: accountId });
  const auditIds = await auditIdsFor([accountId, ...statusEventIds]);
  return {
    type: "account",
    recordIds: [accountId],
    recordLabel: account.displayName,
    accountId,
    accountIds: [accountId],
    firebaseUids: account.firebaseUid ? [account.firebaseUid] : [],
    statusEventIds,
    reviewIds,
    waiverIds,
    counts: {
      userAccounts: 1,
      accountStatusEvents: statusEventIds.length,
      auditEvents: auditIds.length,
      reassigned: reviewIds.length + waiverIds.length,
    },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [
      ...(account.firebaseUid ? ["The sign-in is removed from Firebase too."] : []),
      ...(reviewIds.length + waiverIds.length ? ["Allowance reviews and waiver requests this account made are reassigned to you so they are not erased."] : []),
    ],
  };
}

export async function previewAccount(actor: Actor, accountId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planAccount(accountId);
}

export async function purgeAccount(actor: Actor, input: { accountId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planAccount(input.accountId);
  await assertSafeAccountTargets(actor, plan.accountIds);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the account name exactly: ${plan.recordLabel}`);
  const rowsRemoved: Record<string, number> = { userAccounts: 1 };
  if (plan.statusEventIds.length) rowsRemoved.accountStatusEvents = plan.statusEventIds.length;
  if (plan.reviewIds.length + plan.waiverIds.length) rowsRemoved.reassigned = plan.reviewIds.length + plan.waiverIds.length;
  const auditIds = await auditIdsFor([input.accountId, ...plan.statusEventIds]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const noteId = newId();
  const occurredAt = nowIso();
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$accountId: UUID!", "$statusEventIds: [UUID!]!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    "statusEvents: accountStatusEvent_deleteMany(where: { id: { in: $statusEventIds } })",
    "account: userAccount_deleteMany(where: { id: { eq: $accountId } })",
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "account", recordIds: plan.recordIds, reason, rowsRemoved, payload: { firebaseUids: plan.firebaseUids, expectedFiles: 0 } }),
    accountId: input.accountId,
    statusEventIds: plan.statusEventIds,
  };
  if (plan.reviewIds.length) {
    definitions.push("$reviewIds: [UUID!]!", "$reviewer: UUID!");
    fields.push("reviews: allowanceReview_updateMany(where: { id: { in: $reviewIds } }, data: { reviewedById: $reviewer })");
    variables.reviewIds = plan.reviewIds;
    variables.reviewer = actor.userId;
  }
  if (plan.waiverIds.length) {
    definitions.push("$waiverIds: [UUID!]!", "$requester: UUID!");
    fields.push("waivers: stayPointsWaiver_updateMany(where: { id: { in: $waiverIds } }, data: { requestedById: $requester })");
    variables.waiverIds = plan.waiverIds;
    variables.requester = actor.userId;
  }
  const handover: string[] = [];
  cleanOldRecords(actor, { accountIds: plan.accountIds }, definitions, handover, variables);
  fields.unshift(...handover);
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] }, true);
  return finishOrPending({ noteId, occurredAt, recordType: "account", recordIds: plan.recordIds, reason, rowsRemoved });
}

/** Products that have a contract or sale cannot be removed (owner decision, 2026-12-13): finalized records must not break. */
async function productsInUse(codes: readonly string[]): Promise<string[]> {
  if (codes.length === 0) return [];
  const contracts = await listAll<{ productCode: string }>("contracts", "productCode", { where: "{ productCode: { in: $codes } }", variableDefinitions: "$codes: [String!]!", variables: { codes: [...codes] } });
  const sales = await listAll<{ productCode: string }>("sales", "productCode", { where: "{ productCode: { in: $codes } }", variableDefinitions: "$codes: [String!]!", variables: { codes: [...codes] } });
  return [...new Set([...contracts, ...sales].map((row) => row.productCode))];
}

type ProductPlan = PurgePreview & {
  productCode: string;
};

async function planProduct(productCode: string): Promise<ProductPlan> {
  const product = (await dbRead<{ products: Array<{ code: string; name: string }> }>(
    `query($c: String!) { products(where: { code: { eq: $c } }, limit: 1) { code name } }`, { c: productCode },
  )).products[0] ?? null;
  if (!product) throw new ApiError(404, "not_found", "Product not found.");
  const inUse = await productsInUse([productCode]);
  return {
    type: "product",
    recordIds: [productCode],
    recordLabel: product.name,
    productCode,
    counts: { products: 1 },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: inUse.length ? [`${product.name} is used by a contract or sale. It cannot be deleted.`] : [],
  };
}

export async function previewProduct(actor: Actor, productCode: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planProduct(productCode);
}

export async function purgeProduct(actor: Actor, input: { productCode: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planProduct(input.productCode);
  if (await productsInUse([input.productCode]).then((rows) => rows.length > 0)) {
    throw new ApiError(409, "product_in_use", `${plan.recordLabel} is used by a contract or sale and cannot be deleted.`);
  }
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the product name exactly: ${plan.recordLabel}`);
  const noteId = newId();
  const occurredAt = nowIso();
  const rowsRemoved: Record<string, number> = { products: 1 };
  const auditIds = await auditIdsFor([input.productCode]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$code: String!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    "product: product_deleteMany(where: { code: { eq: $code } })",
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "product", recordIds: plan.recordIds, reason, rowsRemoved, payload: {} }),
    code: input.productCode,
  };
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] });
  return finishOrPending({ noteId, occurredAt, recordType: "product", recordIds: plan.recordIds, reason, rowsRemoved });
}

type TierPlan = PurgePreview & {
  tierLevelId: string;
  productCodes: string[];
};

/** A card level goes with its products. Blocked when any of those products has a contract or sale. */
async function planTierLevel(tierLevelId: string): Promise<TierPlan> {
  const tier = (await dbRead<{ tierLevels: Array<{ id: string; key: string; name: string }> }>(
    `query($key: String!) { tierLevels(where: { key: { eq: $key } }, limit: 1) { id key name } }`, { key: tierLevelId },
  )).tierLevels[0] ?? null;
  if (!tier) throw new ApiError(404, "not_found", "Card level not found.");
  const products = await listAll<{ code: string }>("products", "code", { where: "{ tierLevel: { key: { eq: $key } } }", variableDefinitions: "$key: String!", variables: { key: tier.key } });
  const productCodes = products.map((row) => row.code);
  const inUse = await productsInUse(productCodes);
  return {
    type: "tierLevel",
    recordIds: [tierLevelId],
    recordLabel: tier.name,
    tierLevelId,
    productCodes,
    counts: { tierLevels: 1, products: productCodes.length },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [
      ...(productCodes.length ? [`${productCodes.length} product(s) under this card level will be deleted.`] : []),
      ...(inUse.length ? [`These products are used by a contract or sale and block the delete: ${inUse.join(", ")}.`] : []),
    ],
  };
}

export async function previewTierLevel(actor: Actor, tierLevelId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planTierLevel(tierLevelId);
}

export async function purgeTierLevel(actor: Actor, input: { tierLevelId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planTierLevel(input.tierLevelId);
  if (plan.warnings.some((line) => line.startsWith("These products are used"))) {
    throw new ApiError(409, "product_in_use", "A product under this card level is used by a contract or sale. Remove it from the catalog first, or deactivate this level.");
  }
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the card level name exactly: ${plan.recordLabel}`);
  const noteId = newId();
  const occurredAt = nowIso();
  const rowsRemoved: Record<string, number> = { tierLevels: 1 };
  if (plan.productCodes.length) rowsRemoved.products = plan.productCodes.length;
  const auditIds = await auditIdsFor([input.tierLevelId, ...plan.productCodes]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$tierId: String!", "$codes: [String!]!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    "products: product_deleteMany(where: { code: { in: $codes } })",
    "tier: tierLevel_deleteMany(where: { key: { eq: $tierId } })",
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "tierLevel", recordIds: plan.recordIds, reason, rowsRemoved, payload: {} }),
    tierId: input.tierLevelId,
    codes: plan.productCodes,
  };
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] });
  return finishOrPending({ noteId, occurredAt, recordType: "tierLevel", recordIds: plan.recordIds, reason, rowsRemoved });
}

type ListRowPlan = PurgePreview & {
  rowId: string;
  table: "outlet" | "referenceEntry";
};

/**
 * An outlet or reference-list entry. Its row goes; nothing is kept that points at it, and the Lists page blocks
 * the delete while records use it (owner decision, 2026-12-13).
 */
async function planListRow(table: "outlet" | "referenceEntry", rowId: string): Promise<ListRowPlan> {
  const query = table === "outlet"
    ? `query($key: String!) { outlets(where: { key: { eq: $key } }, limit: 1) { id name } }`
    : `query($key: String!) { referenceEntries(where: { key: { eq: $key } }, limit: 1) { id label } }`;
  const found = (await dbRead<Record<string, Array<{ id: string; name?: string; label?: string }>>>(query, { key: rowId }));
  const row = (table === "outlet" ? found.outlets : found.referenceEntries)?.[0] ?? null;
  if (!row) throw new ApiError(404, "not_found", table === "outlet" ? "Outlet not found." : "List entry not found.");
  return {
    type: table,
    recordIds: [rowId],
    recordLabel: (row.name ?? row.label ?? rowId) as string,
    rowId,
    table,
    counts: { [table === "outlet" ? "outlets" : "referenceEntries"]: 1 },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [],
  };
}

export async function previewListRow(actor: Actor, table: "outlet" | "referenceEntry", rowId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planListRow(table, rowId);
}

export async function purgeListRow(actor: Actor, input: { table: "outlet" | "referenceEntry"; rowId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planListRow(input.table, input.rowId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the name exactly: ${plan.recordLabel}`);
  const noteId = newId();
  const occurredAt = nowIso();
  const rowsRemoved: Record<string, number> = { [input.table === "outlet" ? "outlets" : "referenceEntries"]: 1 };
  const auditIds = await auditIdsFor([input.rowId]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$rowId: String!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    `row: ${input.table}_deleteMany(where: { key: { eq: $rowId } })`,
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: input.table, recordIds: plan.recordIds, reason, rowsRemoved, payload: {} }),
    rowId: input.rowId,
  };
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] });
  return finishOrPending({ noteId, occurredAt, recordType: input.table, recordIds: plan.recordIds, reason, rowsRemoved });
}

type IgpProjectPlan = PurgePreview & {
  projectId: string;
  unitIds: string[];
};

/** An IGP project goes with its units. Blocked while any IGP sale uses the project or one of its units (owner decision, 2026-12-14). */
async function planIgpProject(projectId: string): Promise<IgpProjectPlan> {
  const project = (await dbRead<{ igpProject: { id: string; name: string } | null }>(
    `query($id: UUID!) { igpProject(id: $id) { id name } }`, { id: projectId },
  )).igpProject;
  if (!project) throw new ApiError(404, "not_found", "Project not found.");
  const unitIds = await listIds("igpUnits", "{ project: { id: { eq: $id } } }", "$id: UUID!", { id: projectId });
  const projectSales = await listIds("igpSales", "{ project: { id: { eq: $id } } }", "$id: UUID!", { id: projectId });
  const unitSales = unitIds.length ? await listIds("igpSales", "{ unit: { id: { in: $ids } } }", "$ids: [UUID!]!", { ids: unitIds }) : [];
  const sales = new Set([...projectSales, ...unitSales]).size;
  return {
    type: "igpProject",
    recordIds: [projectId],
    recordLabel: project.name,
    projectId,
    unitIds,
    counts: { igpProjects: 1, igpUnits: unitIds.length, igpSales: sales },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [
      ...(unitIds.length ? [`${unitIds.length} unit(s) or lot(s) in this project will be deleted.`] : []),
      ...(sales ? [`${sales} IGP sale(s) use this project. It cannot be deleted.`] : []),
    ],
  };
}

export async function previewIgpProject(actor: Actor, projectId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planIgpProject(projectId);
}

export async function purgeIgpProject(actor: Actor, input: { projectId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planIgpProject(input.projectId);
  if (plan.counts.igpSales > 0) throw new ApiError(409, "project_in_use", `${plan.recordLabel} is used by an IGP sale and cannot be deleted.`);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the project name exactly: ${plan.recordLabel}`);
  const noteId = newId();
  const occurredAt = nowIso();
  const rowsRemoved: Record<string, number> = { igpProjects: 1 };
  if (plan.unitIds.length) rowsRemoved.igpUnits = plan.unitIds.length;
  const auditIds = await auditIdsFor([input.projectId, ...plan.unitIds]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$projectId: UUID!", "$unitIds: [UUID!]!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    "units: igpUnit_deleteMany(where: { id: { in: $unitIds } })",
    "project: igpProject_deleteMany(where: { id: { eq: $projectId } })",
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "igpProject", recordIds: plan.recordIds, reason, rowsRemoved, payload: {} }),
    projectId: input.projectId,
    unitIds: plan.unitIds,
  };
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] });
  return finishOrPending({ noteId, occurredAt, recordType: "igpProject", recordIds: plan.recordIds, reason, rowsRemoved });
}

type IgpUnitPlan = PurgePreview & {
  unitId: string;
};

/** An IGP unit used by an IGP sale cannot be removed (owner decision, 2026-12-13): the sale is a finalized record. */
async function planIgpUnit(unitId: string): Promise<IgpUnitPlan> {
  const unit = (await dbRead<{ igpUnit: { id: string; unitOrLot: string } | null }>(
    `query($id: UUID!) { igpUnit(id: $id) { id unitOrLot } }`, { id: unitId },
  )).igpUnit;
  if (!unit) throw new ApiError(404, "not_found", "Unit or lot not found.");
  const sales = await listIds("igpSales", "{ unit: { id: { eq: $id } } }", "$id: UUID!", { id: unitId });
  return {
    type: "igpUnit",
    recordIds: [unitId],
    recordLabel: unit.unitOrLot,
    unitId,
    counts: { igpUnits: 1, igpSales: sales.length },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: sales.length ? [`${sales.length} IGP sale(s) use this unit. It cannot be deleted.`] : [],
  };
}

export async function previewIgpUnit(actor: Actor, unitId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planIgpUnit(unitId);
}

export async function purgeIgpUnit(actor: Actor, input: { unitId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planIgpUnit(input.unitId);
  if (plan.counts.igpSales > 0) throw new ApiError(409, "unit_in_use", `${plan.recordLabel} is used by an IGP sale and cannot be deleted.`);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the unit or lot exactly: ${plan.recordLabel}`);
  const noteId = newId();
  const occurredAt = nowIso();
  const rowsRemoved: Record<string, number> = { igpUnits: 1 };
  const auditIds = await auditIdsFor([input.unitId]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$unitId: UUID!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    "unit: igpUnit_deleteMany(where: { id: { eq: $unitId } })",
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "igpUnit", recordIds: plan.recordIds, reason, rowsRemoved, payload: {} }),
    unitId: input.unitId,
  };
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] });
  return finishOrPending({ noteId, occurredAt, recordType: "igpUnit", recordIds: plan.recordIds, reason, rowsRemoved });
}

export async function previewDepartment(actor: Actor, departmentId: string): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  return planDepartment(departmentId);
}

export async function purgeDepartment(actor: Actor, input: { departmentId: string; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  const plan = await planDepartment(input.departmentId);
  if (input.confirmation.trim() !== plan.recordLabel) throw new ApiError(422, "confirmation_mismatch", `Type the department name exactly: ${plan.recordLabel}`);
  const rowsRemoved: Record<string, number> = { departments: 1 };
  if (plan.roleIds.length) rowsRemoved.departmentRoles = plan.roleIds.length;
  if (plan.staffIds.length) rowsRemoved.staffMembersUnlinked = plan.staffIds.length;
  const auditIds = await auditIdsFor([input.departmentId, ...plan.roleIds]);
  if (auditIds.length) rowsRemoved.auditEvents = auditIds.length;
  const noteId = newId();
  const occurredAt = nowIso();
  // headStaffId is plain text (no foreign key), so the head filter takes a String, not a UUID.
  const definitions: string[] = ["$purgeJob: PurgeJob_Data!", "$deptId: UUID!", "$deptIdText: String!", "$roleIds: [UUID!]!"];
  const fields: string[] = [
    "purgeJob: purgeJob_insert(data: $purgeJob)",
    "heads: department_updateMany(where: { headStaffId: { eq: $deptIdText } }, data: { headStaffId: null })",
    "roles: departmentRole_deleteMany(where: { id: { in: $roleIds } })",
    "department: department_deleteMany(where: { id: { eq: $deptId } })",
  ];
  const variables: Record<string, unknown> = {
    purgeJob: purgeJobData({ noteId, actor, occurredAt, recordType: "department", recordIds: plan.recordIds, reason, rowsRemoved, payload: {} }),
    deptId: input.departmentId,
    deptIdText: input.departmentId,
    roleIds: plan.roleIds,
  };
  // Staff keep their row. The link is cleared through the id fields (the form the staff code uses); a relation null is rejected by the database.
  plan.staffIds.forEach((staffId, index) => {
    definitions.push(`$staff${index}: UUID!`);
    fields.push(`staff${index}: staffMember_update(id: $staff${index}, data: { departmentId: null, departmentRoleId: null })`);
    variables[`staff${index}`] = staffId;
  });
  if (auditIds.length) {
    definitions.push("$auditIds: [UUID!]!");
    fields.push("audits: auditEvent_deleteMany(where: { id: { in: $auditIds } })");
    variables.auditIds = auditIds;
  }
  await transactPurge(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: [] });
  return finishOrPending({ noteId, occurredAt, recordType: "department", recordIds: plan.recordIds, reason, rowsRemoved });
}

export async function previewBulk(actor: Actor, input: { type: Exclude<PurgeType, "audit">; ids: string[] }): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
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
  await requirePermanentDelete(actor);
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
      else if (input.type === "department") notes.push(await purgeDepartment(actor, { departmentId: id, confirmation: plan.recordLabel, reason }));
      else if (input.type === "role") notes.push(await purgeRole(actor, { roleId: id, confirmation: plan.recordLabel, reason }));
      else if (input.type === "igpProject") notes.push(await purgeIgpProject(actor, { projectId: id, confirmation: plan.recordLabel, reason }));
      else if (input.type === "account") notes.push(await purgeAccount(actor, { accountId: id, confirmation: plan.recordLabel, reason }));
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

/**
 * Audit log rows are deleted only one ticked selection at a time. They have no
 * linked files or child rows, so the plan is just the events that still exist.
 */
async function existingAuditIds(ids: readonly string[]): Promise<{ existing: string[]; missing: string[] }> {
  if (ids.length === 0) return { existing: [], missing: [] };
  const rows = await dbRead<{ auditEvents: Array<{ id: string }> }>(
    `query($ids: [UUID!]!) { auditEvents(where: { id: { in: $ids } }) { id } }`,
    { ids: [...ids] },
  );
  const found = new Set(rows.auditEvents.map((row) => row.id));
  return { existing: ids.filter((id) => found.has(id)), missing: ids.filter((id) => !found.has(id)) };
}

export async function previewAuditBulk(actor: Actor, idsInput: readonly string[]): Promise<PurgePreview> {
  await requirePermanentDelete(actor);
  const ids = [...new Set(idsInput)];
  if (ids.length === 0) throw new ApiError(422, "validation_failed", "Select at least one audit event.");
  if (ids.length > BULK_CAP) throw new ApiError(409, "bulk_cap", `Select ${BULK_CAP} records or fewer in one delete.`);
  const { existing, missing } = await existingAuditIds(ids);
  return {
    type: "audit",
    recordIds: existing,
    recordLabel: `${existing.length} audit event${existing.length === 1 ? "" : "s"}`,
    counts: { auditEvents: existing.length },
    files: 0,
    moneyCentavos: 0,
    vipNumbers: [],
    closedMonths: [],
    warnings: [],
    missingRecordIds: missing,
  };
}

export async function purgeAuditBulk(actor: Actor, input: { ids: readonly string[]; confirmation: string; reason: string }): Promise<PurgeRecordView> {
  await requirePermanentDelete(actor);
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(422, "validation_failed", "A reason is required.");
  if (input.confirmation.trim() !== "DELETE") throw new ApiError(422, "confirmation_mismatch", "Type DELETE to confirm a bulk delete.");
  const ids = [...new Set(input.ids)];
  if (ids.length === 0) throw new ApiError(422, "validation_failed", "Select at least one audit event.");
  if (ids.length > BULK_CAP) throw new ApiError(409, "bulk_cap", `Select ${BULK_CAP} records or fewer in one delete.`);
  const { existing, missing } = await existingAuditIds(ids);
  if (existing.length === 0) throw new ApiError(409, "already_deleted", "None of the selected audit events still exist. Refresh the list and choose again.");
  const noteId = newId();
  const occurredAt = nowIso();
  const failures = missing.length ? [`${missing.length} selected audit event(s) were already deleted and were skipped.`] : [];
  await transactPurge(actor, {
    variableDefinitions: "$ids: [UUID!]!, $note: PurgeRecord_Data!",
    fields: "audits: auditEvent_deleteMany(where: { id: { in: $ids } })\nnote: purgeRecord_insert(data: $note)",
    variables: {
      ids: existing,
      note: {
        id: noteId,
        actorId: actor.userId,
        occurredAt,
        recordType: "audit",
        recordIds: existing,
        reason,
        rowsRemoved: { auditEvents: existing.length },
        filesRemoved: 0,
        failures,
      },
    },
    audit: [],
  });
  return {
    id: noteId,
    occurredAt,
    recordType: "audit",
    recordIds: existing,
    filter: null,
    reason,
    rowsRemoved: { auditEvents: existing.length },
    filesRemoved: 0,
    failures,
    actorName: null,
  };
}

export async function previewPurge(actor: Actor, input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; departmentId?: string; roleId?: string; accountId?: string; tierLevelId?: string; productCode?: string; outletId?: string; referenceEntryId?: string; igpUnitId?: string; igpProjectId?: string; ids?: string[] }): Promise<PurgePreview> {
  if (input.type === "audit") {
    if (input.ids?.length) return previewAuditBulk(actor, input.ids);
    throw new ApiError(422, "validation_failed", "Select the audit events to delete.");
  }
  if (input.type === "department" && input.departmentId) return previewDepartment(actor, input.departmentId);
  if (input.type === "role" && input.roleId) return previewRole(actor, input.roleId);
  if (input.type === "account" && input.accountId) return previewAccount(actor, input.accountId);
  if (input.type === "tierLevel" && input.tierLevelId) return previewTierLevel(actor, input.tierLevelId);
  if (input.type === "product" && input.productCode) return previewProduct(actor, input.productCode);
  if (input.type === "outlet" && input.outletId) return previewListRow(actor, "outlet", input.outletId);
  if (input.type === "referenceEntry" && input.referenceEntryId) return previewListRow(actor, "referenceEntry", input.referenceEntryId);
  if (input.type === "igpUnit" && input.igpUnitId) return previewIgpUnit(actor, input.igpUnitId);
  if (input.type === "igpProject" && input.igpProjectId) return previewIgpProject(actor, input.igpProjectId);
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
  input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; departmentId?: string; roleId?: string; accountId?: string; tierLevelId?: string; productCode?: string; outletId?: string; referenceEntryId?: string; igpUnitId?: string; igpProjectId?: string; ids?: string[]; confirmation: string; reason: string },
): Promise<PurgeRecordView> {
  if (input.type === "audit") {
    if (input.ids?.length) return purgeAuditBulk(actor, { ids: input.ids, confirmation: input.confirmation, reason: input.reason });
    throw new ApiError(422, "validation_failed", "Select the audit events to delete.");
  }
  if (input.type === "department" && input.departmentId) return purgeDepartment(actor, { departmentId: input.departmentId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "role" && input.roleId) return purgeRole(actor, { roleId: input.roleId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "account" && input.accountId) return purgeAccount(actor, { accountId: input.accountId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "tierLevel" && input.tierLevelId) return purgeTierLevel(actor, { tierLevelId: input.tierLevelId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "product" && input.productCode) return purgeProduct(actor, { productCode: input.productCode, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "outlet" && input.outletId) return purgeListRow(actor, { table: "outlet", rowId: input.outletId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "referenceEntry" && input.referenceEntryId) return purgeListRow(actor, { table: "referenceEntry", rowId: input.referenceEntryId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "igpUnit" && input.igpUnitId) return purgeIgpUnit(actor, { unitId: input.igpUnitId, confirmation: input.confirmation, reason: input.reason });
  if (input.type === "igpProject" && input.igpProjectId) return purgeIgpProject(actor, { projectId: input.igpProjectId, confirmation: input.confirmation, reason: input.reason });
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
 * a cleanup can be forgotten completely. Super Administrator only.
 */
export async function deletePurgeRecords(actor: Actor, input: { ids?: string[]; all?: boolean }): Promise<{ deleted: number }> {
  await requirePermanentDelete(actor);
  const ids = input.all ? (await listAll<{ id: string }>("purgeRecords", "id")).map((row) => row.id) : (input.ids ?? []);
  if (!ids.length) throw new ApiError(422, "validation_failed", "Choose the delete notes to remove.");
  try {
    const result = await transactPurge<{ deleted: number }>(actor, {
      variableDefinitions: "$ids: [UUID!]!",
      fields: "deleted: purgeRecord_deleteMany(where: { id: { in: $ids } })",
      variables: { ids },
      audit: [],
    });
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
