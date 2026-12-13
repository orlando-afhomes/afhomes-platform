import "server-only";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { dbRead } from "@/server/db";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { ApiError } from "@/server/api/errors";
import { canApproveHistoryBatch, nextBatchStatus, type HistoryBatchStatus } from "@/modules/history/batch";
import { conflict, invalid, newId, notFound, transact } from "@/server/services/common";

/**
 * Staff history-entry batches (owner decisions 2026-12-13). A batch is entered as a draft, submitted,
 * then approved by an Administrator or Super Administrator who did not enter it. Only approval writes
 * records. This module handles the batch lifecycle; approval writes are added in the next step.
 */

type BatchRow = { id: string; title: string; status: HistoryBatchStatus; version: number; enteredBy: { id: string } | null; rowCount: number };

const BATCH_FIELDS = "id title status version enteredBy { id } rowCount";

async function loadBatch(id: string): Promise<BatchRow> {
  const result = await dbRead<{ historyBatches: BatchRow[] }>(`query($id: UUID!) { historyBatches(where: { id: { eq: $id } }, limit: 1) { ${BATCH_FIELDS} } }`, { id });
  const batch = result.historyBatches[0];
  if (!batch) throw notFound("History batch");
  return batch;
}

export async function createHistoryBatch(actor: Actor, title: string): Promise<{ id: string }> {
  requireOperation(actor, "history.approve");
  const clean = title.trim();
  if (!clean) throw invalid("Enter a title for the batch.");
  const id = newId();
  await transact(actor, {
    variableDefinitions: "$b: HistoryBatch_Data!",
    fields: "batch: historyBatch_insert(data: $b)",
    variables: { b: { id, title: clean, status: "draft", enteredById: actor.userId, rowCount: 0, version: 0 } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_CREATED, entityType: "history-batch", entityId: id, details: { module: "history", newValue: clean } }],
  });
  return { id };
}

/** Moves a batch along its lifecycle. Approval is handled separately so its writes stay together. */
export async function moveHistoryBatch(actor: Actor, id: string, action: "submit" | "return" | "reject"): Promise<void> {
  requireOperation(actor, "history.approve");
  const batch = await loadBatch(id);
  const next = nextBatchStatus(batch.status, action);
  if (!next) throw conflict("invalid_transition", "This batch cannot be moved that way from its current status.");
  // Only a decision (return or reject) needs an approver; submitting is the entrant's own step.
  if (action !== "submit") {
    const decision = canApproveHistoryBatch({ id: actor.userId, roles: actor.identity.roles }, { enteredById: batch.enteredBy?.id ?? "" });
    if (!decision.ok) throw new ApiError(403, "forbidden", decision.reason);
  }
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $status: String!, $expected: Int!",
    fields: `batch: historyBatch_updateMany(where: { id: { eq: $id }, version: { eq: $expected } }, data: { status: $status, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")`,
    variables: { id, status: next, expected: batch.version },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.HISTORY_BATCH_STATUS_CHANGED, entityType: "history-batch", entityId: id, details: { module: "history", newValue: next } }],
  });
}
