import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { collectionState } from "@/modules/finance/application/collection-state";
import { totalVerifiedCentavos } from "@/modules/finance/rules";
import { canApproveHistoryBatch, nextBatchStatus, type HistoryBatchStatus } from "@/modules/history/batch";
import { checkRow, cleanNumber, firstProblem, isReady, MOST_ROWS, officialDifferences, oldSaleStages, oldTotals, openKeyOf, paidOf, parseOldNumber, personName, slotOf } from "@/modules/history/entry";
import { isOldSale, rowOf, type OldBatchSummary, type OldBatchView, type OldDecision, type OldInput, type OldKind, type OldOfficial, type OldRecordsAction, type OldRecordsOverview, type OldRecordsResult, type PaperNumberLine } from "@/modules/history/types";
import { activeRoles } from "@/modules/identity/active-roles";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { parseManilaDateOnly } from "@/shared/lib/dates";
import { centavosToInt64 } from "@/server/money";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction } from "@/server/auth/authorize";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { loadCustomers, loadSales, loadVerifiedPayments } from "@/server/repositories/records";
import { loadMembers } from "@/server/repositories/sales-network";
import { conflict, invalid, newId, notFound, nowIso, today, transact, type AuditSpec } from "@/server/services/common";
import { ROW, inputOf, loadFacts, loadRows, unsavedRows, type StoredRow } from "@/server/services/history-rows";
import { saveRemaining } from "@/server/services/history-save";
import { switchedOn } from "@/server/services/vip-work/store";

/**
 * Typing old sellers and VIP sales into the system (owner decisions 2026-12-13 and 2026-12-14): a batch is typed, submitted, then
 * approved by an Administrator who typed nothing in it. Its tables may not exist while the switch is off, so nothing is read then.
 */
export const oldRecordsOn = () => switchedOn("AFHOMES_OLD_RECORDS_LIVE");

type BatchDetails = { kind: OldKind; contributorIds: string[]; official?: OldOfficial | null; differenceNote?: string };
type Batch = {
  id: string; title: string; status: HistoryBatchStatus; version: number; rowCount: number; enteredAt: string; decisionReason: string | null;
  enteredBy: { id: string; displayName: string } | null; approvedBy: { id: string } | null; details: BatchDetails | null;
};
const BATCH = "id title status version rowCount enteredAt decisionReason enteredBy { id displayName } approvedBy { id } details";
const GUARD = `batch: historyBatch_updateMany(where: { id: { eq: $batch }, version: { eq: $version }, status: { eq: "draft" } }, data: { rowCount_update: { inc: $add }, details: $details, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")`;
const GUARD_DEFINITIONS = "$batch: UUID!, $version: Int!, $add: Int!, $details: Any!";

function gate(actor: Actor) {
  const may = (operation: "history.enter" | "history.approve" | "customers.viewAll") => hasOperationPermission(actor.identity, operation);
  // The checks name matching customers of every team, so the page is only for people who may see every customer.
  if ((!may("history.enter") && !may("history.approve")) || !may("customers.viewAll")) throw new ApiError(403, "forbidden", "Old Records is not available for this account.");
  requireModuleAction(actor, "sales", "view");
  const roles = activeRoles(actor.identity);
  return { canEnter: may("history.enter"), canDecide: may("history.approve") && canApproveHistoryBatch({ id: actor.userId, roles }, { enteredById: "" }).ok };
}

async function loadBatch(actor: Actor, id: string): Promise<Batch & { details: BatchDetails }> {
  const { historyBatch: batch } = await dbRead<{ historyBatch: Batch | null }>(`query($id: UUID!) { historyBatch(id: $id) { ${BATCH} } }`, { id });
  if (!batch?.details?.kind || (batch.enteredBy?.id !== actor.userId && !gate(actor).canDecide)) throw notFound("Batch");
  return batch as Batch & { details: BatchDetails };
}

const summary = (batch: Batch, saved: number): OldBatchSummary => ({
  id: batch.id, title: batch.title, kind: batch.details!.kind, status: batch.status, rows: batch.rowCount, saved,
  enteredBy: batch.enteredBy?.displayName ?? "", enteredOn: batch.enteredAt,
});

export async function oldRecords(actor: Actor): Promise<OldRecordsOverview> {
  const may = gate(actor);
  if (!oldRecordsOn()) return { enabled: false, ...may, batches: [], decisions: [] };
  const own = may.canDecide ? {} : { where: "{ enteredBy: { id: { eq: $me } } }", variableDefinitions: "$me: UUID!", variables: { me: actor.userId } };
  const [batches, saved] = await Promise.all([
    listAll<Batch>("historyBatches", BATCH, { ...own, orderBy: "[{ enteredAt: DESC }]" }),
    listAll<StoredRow>("historyBatchRows", ROW, { where: "{ savedRecordId: { isNull: false } }" }),
  ]);
  return {
    enabled: true, ...may,
    batches: batches.filter((batch) => batch.details?.kind).map((batch) => summary(batch, saved.filter((row) => row.batch.id === batch.id).length)),
    decisions: may.canDecide ? await decisions(saved) : [],
  };
}

/** Old sales that moved past 40% or 100%, fell back, or ended after they were saved. The system makes no commission for them. */
async function decisions(saved: readonly StoredRow[]): Promise<OldDecision[]> {
  const rows = saved.filter((row) => row.kind === "sale" && row.payload?.contractId);
  if (!rows.length) return [];
  const [sales, payments] = await Promise.all([loadSales(), loadVerifiedPayments()]);
  return rows.flatMap((row) => {
    const { contractId, percentAtEntryBp } = row.payload as { contractId: string; percentAtEntryBp: number };
    const sale = sales.find((item) => item.contractId === contractId);
    if (!sale || sale.valueCentavos <= 0) return [];
    const own = payments.filter((item) => item.contractId === contractId);
    const state = collectionState({ priceCentavos: sale.valueCentavos }, own, sale);
    const stages = oldSaleStages({
      saleStatus: sale.status, atEntryBp: percentAtEntryBp, nowBp: Math.floor((totalVerifiedCentavos(own) * 10_000) / sale.valueCentavos),
      endedOn: sale.adjustments.filter((item) => item.kind === "reversal").at(-1)?.date ?? null, reached40: state.release?.date ?? null, reached100: state.fullPayment?.date ?? null,
    });
    return stages.filter((item) => !row.followUp?.some((done) => done.stage === item.stage))
      .map((item) => ({ rowId: row.id, name: row.customerName, vipNumber: row.officialNumber, contractId, ...item }));
  });
}

export async function oldBatch(actor: Actor, id: string): Promise<OldBatchView> {
  const may = gate(actor);
  if (!oldRecordsOn()) throw notFound("Batch");
  const [batch, rows, facts] = await Promise.all([loadBatch(actor, id), loadRows(id), loadFacts()]);
  const ownBatch = batch.enteredBy?.id === actor.userId || batch.details.contributorIds.includes(actor.userId);
  const open = batch.status === "rejected" ? [] : unsavedRows(rows);
  const typed = rows.map((row) => inputOf(row)).filter((input): input is OldInput => Boolean(input));
  return {
    ...summary(batch, rows.filter((row) => row.savedRecordId).length), version: batch.version, decisionReason: batch.decisionReason,
    official: batch.details.official ?? null, differenceNote: batch.details.differenceNote ?? "",
    // After saving, only the sums stay in the batch; the receipts are in the real records.
    totals: typed.length === rows.length ? oldTotals(typed.map((input) => ({ input }))) : { ...oldTotals([]), rows: rows.length, priceCentavos: sum(rows, "priceCentavos"), paidCentavos: sum(rows, "totalPaidCentavos") },
    rowsView: rows.map((row) => {
      const current = open.find((item) => item.id === row.id);
      return {
        id: row.id, number: row.officialNumber, name: row.customerName, date: row.date, priceCentavos: Number(row.priceCentavos), paidCentavos: Number(row.totalPaidCentavos),
        savedRecordId: row.kind === "sale" ? (row.payload?.contractId as string | undefined) ?? row.savedRecordId : row.savedRecordId,
        lastError: row.lastError, input: inputOf(row), check: current ? checkRow(current, open, facts) : null,
      };
    }),
    can: { edit: may.canEnter && batch.status === "draft", decide: may.canDecide && !ownBatch && batch.status === "submitted", ownBatch, save: may.canDecide && batch.status === "approved" && rows.some((row) => !row.savedRecordId) },
  };
}

const sum = (rows: readonly StoredRow[], field: "priceCentavos" | "totalPaidCentavos") => rows.reduce((total, row) => total + Number(row[field]), 0);
const audit = (action: string, id: string, newValue: string, more: Record<string, unknown> = {}): AuditSpec => ({ action, entityType: "history-batch", entityId: id, details: { module: "sales", newValue, ...more } });
const contribute = (batch: { details: BatchDetails }, actor: Actor): BatchDetails => ({ ...batch.details, contributorIds: [...new Set([...batch.details.contributorIds, actor.userId])] });

export async function actOnOldRecords(actor: Actor, input: OldRecordsAction): Promise<OldRecordsResult> {
  const may = gate(actor);
  if (!oldRecordsOn()) throw conflict("switched_off", "Old Records is not switched on yet.");
  const needs = (allowed: boolean) => {
    if (!allowed) throw new ApiError(403, "forbidden", "Only an Administrator or Super Administrator can do this.");
  };
  switch (input.action) {
    case "create-batch": {
      needs(may.canEnter);
      const title = input.title.trim();
      if (!title) throw invalid("Write a name for the batch.");
      const id = newId();
      await transact(actor, {
        variableDefinitions: "$b: HistoryBatch_Data!", fields: "batch: historyBatch_insert(data: $b)",
        variables: { b: { id, title, status: "draft", enteredById: actor.userId, rowCount: 0, version: 0, details: { kind: input.kind, contributorIds: [actor.userId] } satisfies BatchDetails } },
        audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CREATED, id, input.kind)],
      });
      return { batchId: id };
    }
    case "check-numbers":
      needs(may.canDecide);
      return { lines: (await paperLines(input.type, input.numbers)).lines };
    case "keep-numbers":
      needs(may.canDecide);
      return keepNumbers(actor, input);
    case "handled":
      needs(may.canDecide);
      return markHandled(actor, input);
    default: break;
  }

  const batch = await loadBatch(actor, input.batchId);
  if (input.action === "save-remaining") {
    needs(may.canDecide);
    if (batch.status !== "approved" || !batch.approvedBy) throw conflict("not_approved", "Only an approved batch can be saved.");
    return saveRemaining(actor, batch.id, batch.approvedBy.id);
  }
  if (batch.version !== input.version) throw conflict("retry", "This batch was changed by someone else. Reload and try again.");

  if (input.action === "move-failed") {
    needs(may.canDecide);
    return moveFailed(actor, batch);
  }
  if (input.action === "decide") {
    needs(may.canDecide);
    return decide(actor, batch, input.decision, input.reason.trim());
  }
  needs(may.canEnter);
  if (batch.status !== "draft") throw conflict("not_draft", "Only a draft batch can be changed.");

  if (input.action === "save-row") return saveDraftRow(actor, batch, input.rowId, input.input);
  if (input.action === "remove-row") {
    await transact(actor, {
      variableDefinitions: `${GUARD_DEFINITIONS}, $row: UUID!`,
      fields: `${GUARD}\nrow: historyBatchRow_deleteMany(where: { id: { eq: $row }, batch: { id: { eq: $batch } } }) @check(expr: "this == 1", message: "STALE_ROW")`,
      variables: { batch: batch.id, version: batch.version, add: -1, details: contribute(batch, actor), row: input.rowId },
      audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CHANGED, batch.id, "record_removed", { relatedRecordIds: [input.rowId] })],
    });
    return {};
  }
  if (input.action === "remove-batch") {
    await transact(actor, {
      variableDefinitions: GUARD_DEFINITIONS,
      fields: `${GUARD}\nrows: historyBatchRow_deleteMany(where: { batch: { id: { eq: $batch } } })\ngone: historyBatch_delete(id: $batch)`,
      variables: { batch: batch.id, version: batch.version, add: 0, details: batch.details },
      audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CHANGED, batch.id, "batch_removed")],
    });
    return {};
  }
  if (input.action === "save-official") {
    const { official } = input;
    if (![official.rows, official.receipts, official.priceCentavos, official.paidCentavos].every((value) => Number.isSafeInteger(value) && value >= 0)) throw invalid("Check the official totals.");
    if (!official.source.trim()) throw invalid("Write which official record the totals come from.");
    await transact(actor, {
      variableDefinitions: GUARD_DEFINITIONS, fields: GUARD,
      // Typing the totals is also part of the entry, so this person cannot approve the batch.
      variables: { batch: batch.id, version: batch.version, add: 0, details: { ...contribute(batch, actor), official: { ...official, source: official.source.trim() }, differenceNote: input.note.trim() } },
      audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CHANGED, batch.id, "official_totals")],
    });
    return {};
  }
  await assertReady(batch, await loadRows(batch.id));
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $version: Int!, $status: String!",
    fields: `batch: historyBatch_updateMany(where: { id: { eq: $id }, version: { eq: $version }, status: { eq: "draft" } }, data: { status: $status, decisionReason: null, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")`,
    variables: { id: batch.id, version: batch.version, status: nextBatchStatus("draft", "submit") },
    audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_STATUS_CHANGED, batch.id, "submitted", { previousValue: "draft" })],
  });
  return {};
}

/** Every record must be complete and the totals must agree with the official record, or a note must say why not. */
async function assertReady(batch: Batch & { details: BatchDetails }, rows: readonly StoredRow[]): Promise<void> {
  if (!rows.length) throw invalid("Add at least one record first.");
  const open = unsavedRows(rows);
  const facts = await loadFacts();
  const problems = open.flatMap((row) => {
    const check = checkRow(row, open, facts);
    return isReady(check) ? [] : [`${rows.find((item) => item.id === row.id)!.officialNumber || "Record"}: ${firstProblem(check)}`];
  });
  if (problems.length) throw conflict("not_ready", `${problems.length} ${problems.length === 1 ? "record needs" : "records need"} a correction. ${problems.slice(0, 3).join(" ")}`);
  const { official, differenceNote } = batch.details;
  if (!official) throw invalid("Enter the official totals first.");
  if (officialDifferences(oldTotals(open), official).length && !differenceNote) throw invalid("The totals differ from the official record. Write why in Official Totals.");
}

async function saveDraftRow(actor: Actor, batch: Batch & { details: BatchDetails }, rowId: string | null, typed: OldInput): Promise<OldRecordsResult> {
  const sale = isOldSale(typed);
  if (sale !== (batch.details.kind === "sale")) throw invalid("This record does not belong in this batch.");
  const rows = await loadRows(batch.id);
  if (!rowId && rows.length >= MOST_ROWS) throw conflict("batch_full", `A batch can hold at most ${MOST_ROWS} records. Start a new batch.`);
  const id = rowId ?? newId();
  const known = async () => {
    const reference = sale ? typed.customerId : typed.memberId;
    if (!reference) return personName(typed.person);
    const sibling = rows.find((row) => row.id === rowOf(reference));
    if (sibling) return sibling.customerName;
    const found = sale ? (await loadCustomers()).find((item) => item.id === reference) : (await loadMembers()).find((item) => item.id === reference);
    return found?.displayName ?? "";
  };
  const date = sale ? typed.contractDate : typed.startDate;
  const data = {
    kind: batch.details.kind, officialNumber: cleanNumber(sale ? typed.vipNumber : typed.aaNumber), customerName: await known(),
    // A draft may miss its date; the check on the record then says so.
    date: parseManilaDateOnly(date) ? date : today(),
    priceCentavos: centavosToInt64(sale ? typed.priceCentavos : 0), totalPaidCentavos: centavosToInt64(sale ? paidOf(typed) : 0),
    payload: typed, openKey: openKeyOf(typed), enteredByUser: actor.userId, lastError: null,
  };
  try {
    await transact(actor, {
      variableDefinitions: `${GUARD_DEFINITIONS}, $data: HistoryBatchRow_Data!${rowId ? ", $row: UUID!" : ""}`,
      fields: `${GUARD}\n${rowId
        ? 'row: historyBatchRow_updateMany(where: { id: { eq: $row }, batch: { id: { eq: $batch } }, savedRecordId: { isNull: true } }, data: $data) @check(expr: "this == 1", message: "STALE_ROW")'
        : "row: historyBatchRow_insert(data: $data)"}`,
      variables: { batch: batch.id, version: batch.version, add: rowId ? 0 : 1, details: contribute(batch, actor), data: rowId ? data : { id, batchId: batch.id, ...data }, ...(rowId ? { row: rowId } : {}) },
      audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CHANGED, batch.id, rowId ? "record_changed" : "record_added", { relatedRecordIds: [id] })],
    });
  } catch (error) {
    if (uniqueViolation(error)?.startsWith("history_batch_row")) throw conflict("number_open", "This number is already in an old records batch.");
    throw error;
  }
  return { rowId: id };
}

async function decide(actor: Actor, batch: Batch & { details: BatchDetails }, decision: "approve" | "return" | "reject", reason: string): Promise<OldRecordsResult> {
  const typedHere = batch.enteredBy?.id === actor.userId || batch.details.contributorIds.includes(actor.userId);
  const allowed = canApproveHistoryBatch({ id: actor.userId, roles: activeRoles(actor.identity) }, { enteredById: typedHere ? actor.userId : batch.enteredBy?.id ?? "" });
  if (!allowed.ok) throw new ApiError(403, "second_person_required", "You entered records in this batch. Another Administrator must decide it.");
  const next = nextBatchStatus(batch.status, decision);
  if (!next) throw conflict("already_decided", "This batch was already decided.");
  if (decision !== "approve" && !reason) throw invalid("Write the reason.");
  const rows = await loadRows(batch.id);
  if (decision === "approve") await assertReady(batch, rows);
  const definitions = ["$id: UUID!", "$version: Int!", "$status: String!", "$reason: String", "$by: UUID", "$at: Timestamp"];
  const fields = [`batch: historyBatch_updateMany(where: { id: { eq: $id }, version: { eq: $version }, status: { eq: "submitted" } }, data: { status: $status, decisionReason: $reason, approvedById: $by, approvedAt: $at, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")`];
  const variables: Record<string, unknown> = { id: batch.id, version: batch.version, status: next, reason: reason || null, by: decision === "approve" ? actor.userId : null, at: decision === "approve" ? nowIso() : null };
  if (decision === "reject") {
    // A rejected record frees its number, and its contact data is not kept.
    rows.forEach((row, index) => {
      const typed = inputOf(row);
      definitions.push(`$r${index}: UUID!`, `$p${index}: Any`);
      fields.push(`row${index}: historyBatchRow_update(id: $r${index}, data: { openKey: null, payload: $p${index} })`);
      variables[`r${index}`] = row.id;
      variables[`p${index}`] = typed ? { ...typed, person: { ...typed.person, mobile: "", email: "", birthDate: "" } } : null;
    });
  }
  await transact(actor, {
    variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables,
    audit: [audit(decision === "approve" ? BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_APPROVED : BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_STATUS_CHANGED, batch.id, next, { previousValue: batch.status, ...(reason ? { reason } : {}) })],
  });
  return decision === "approve" ? saveRemaining(actor, batch.id, actor.userId) : {};
}

/** Records that could not be saved go to a new draft, where they can be corrected and approved again. */
async function moveFailed(actor: Actor, batch: Batch & { details: BatchDetails }): Promise<OldRecordsResult> {
  if (batch.status !== "approved") throw conflict("not_approved", "Only records of an approved batch can be moved.");
  const ids = (await loadRows(batch.id)).filter((row) => !row.savedRecordId).map((row) => row.id);
  if (!ids.length) throw conflict("nothing_to_move", "Every record of this batch is saved.");
  const id = newId();
  await transact(actor, {
    variableDefinitions: "$new: HistoryBatch_Data!, $newId: UUID!, $old: UUID!, $version: Int!, $ids: [UUID!]!, $less: Int!",
    fields: `batch: historyBatch_insert(data: $new)
old: historyBatch_updateMany(where: { id: { eq: $old }, version: { eq: $version } }, data: { rowCount_update: { inc: $less }, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")
rows: historyBatchRow_updateMany(where: { id: { in: $ids }, batch: { id: { eq: $old } }, savedRecordId: { isNull: true } }, data: { batchId: $newId, lastError: null }) @check(expr: "this == ${ids.length}", message: "STALE_ROW")`,
    variables: {
      new: { id, title: `${batch.title} (corrections)`, status: "draft", enteredById: actor.userId, rowCount: ids.length, version: 0, details: { kind: batch.details.kind, contributorIds: contribute(batch, actor).contributorIds } satisfies BatchDetails },
      newId: id, old: batch.id, version: batch.version, ids, less: -ids.length,
    },
    audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CHANGED, batch.id, "records_moved", { relatedRecordIds: [id] }), audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CREATED, id, batch.details.kind, { relatedRecordIds: [batch.id] })],
  });
  return { batchId: id };
}

async function markHandled(actor: Actor, input: { rowId: string; stage: string; note: string }): Promise<OldRecordsResult> {
  const note = input.note.trim();
  if (!note) throw invalid("Write what was decided.");
  const row = (await listAll<StoredRow>("historyBatchRows", ROW, { where: "{ id: { eq: $id }, savedRecordId: { isNull: false } }", variableDefinitions: "$id: UUID!", variables: { id: input.rowId } }))[0];
  if (!row || !(await decisions([row])).some((item) => item.stage === input.stage)) throw conflict("already_handled", "This was already handled. Reload the page.");
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $followUp: Any!", fields: "row: historyBatchRow_update(id: $id, data: { followUp: $followUp })",
    variables: { id: row.id, followUp: [...(row.followUp ?? []), { stage: input.stage, note, by: actor.userId, at: nowIso() }] },
    audit: [audit(BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CHANGED, row.batch.id, `handled_${input.stage}`, { reason: note, relatedRecordIds: [String(row.payload?.contractId)] })],
  });
  return {};
}

// ---------------------------------------------------------------- numbers used on paper

async function paperLines(type: "AA" | "VIP", numbers: readonly string[]) {
  const facts = await loadFacts();
  const month = facts.today.slice(2, 4) + facts.today.slice(5, 7);
  const slots = new Map(facts.slots);
  const seen = new Set<string>();
  const keep: NonNullable<ReturnType<typeof parseOldNumber>>[] = [];
  const lines = numbers.map(cleanNumber).filter((number) => number && !seen.has(number) && seen.add(number)).map((number): PaperNumberLine => {
    const parsed = parseOldNumber(type, number);
    if (!parsed) return { number, state: "wrong", text: "Wrong format" };
    if (parsed.month > month) return { number, state: "wrong", text: "This month has not started" };
    if (facts.numbers.get(number) === "held") return { number, state: "used", text: "Already in the system" };
    if (facts.numbers.get(number) === "free") return { number, state: "kept", text: "Already kept" };
    const holder = slots.get(slotOf(parsed));
    if (holder) return { number, state: "shared", text: `Same sequence as ${holder}, already safe` };
    if (type === "VIP" && parsed.month === month && parsed.sequence >= 99_999) return { number, state: "wrong", text: "No new number could be given this month" };
    slots.set(slotOf(parsed), number);
    keep.push(parsed);
    return { number, state: "new", text: "Will be kept" };
  });
  return { lines, keep, current: keep.filter((item) => item.month === month) };
}

async function keepNumbers(actor: Actor, input: { type: "AA" | "VIP"; numbers: string[]; note: string; confirmed: boolean }): Promise<OldRecordsResult> {
  const note = input.note.trim();
  if (!note) throw invalid("Write where these numbers come from.");
  const { lines, keep, current } = await paperLines(input.type, input.numbers);
  if (lines.some((line) => line.state === "wrong")) throw invalid("Correct or remove the numbers with a wrong format.");
  if (!keep.length) throw invalid("There is no new number to keep.");
  if (input.type === "VIP" && current.length && !input.confirmed) {
    const last = current.reduce((a, b) => (b.sequence > a.sequence ? b : a));
    return { lines, ask: `${last.number} is from this month. The next VIP Number will start after it.` };
  }
  const reservedAt = nowIso();
  try {
    await transact(actor, {
      variableDefinitions: "$numbers: [IssuedNumberReservation_Data!]!", fields: "numbers: issuedNumberReservation_insertMany(data: $numbers)",
      variables: { numbers: keep.map(({ numberType, number, month, sequence }) => ({ numberType, number, month, sequence, source: "paper", note, reservedByUser: actor.userId, reservedAt })) },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.HISTORY_NUMBERS_RESERVED, entityType: "history-batch", entityId: newId(), details: { module: "sales", newValue: `${keep.length} ${input.type}`, months: [...new Set(keep.map((item) => item.month))], reason: note } }],
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("retry", "One of these numbers was just used. Check the list again.");
    throw error;
  }
  return { saved: keep.length, lines };
}
