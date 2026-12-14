import "server-only";
import { randomUUID } from "node:crypto";
import { activeRoles } from "@/modules/identity/active-roles";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { recordAudit } from "@/server/audit";
import { normalizeId } from "@/server/repositories/records";
import { deletePayrollEvidence, downloadPayrollEvidence, savePayrollEvidence, statPayrollEvidence, type PayrollEvidenceFile } from "@/server/storage";
import { notFound } from "./common";
import { PayrollMonth } from "./payroll-input";

const forbidden = () => new ApiError(403, "forbidden", "You do not have permission to do this.");

/** Staff who may see payroll proofs: the same role set that reads leader payroll (Administrator, Super Administrator, Finance). */
function canReadEvidence(actor: Actor): boolean {
  const roles = activeRoles(actor.identity);
  const staffRole = roles.some((role) => role === "admin" || role === "super_admin" || role === "finance");
  return staffRole && hasOperationPermission(actor.identity, "commission.approve");
}

/** Uploading or replacing a payout proof is a payout action, so it also needs the payout operation. */
function canUploadEvidence(actor: Actor): boolean {
  return canReadEvidence(actor) && hasOperationPermission(actor.identity, "commission.payout");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A member id in either spelling; returns the stored 32-hex form or throws 422. */
function memberOf(value: string): string {
  const id = normalizeId(value);
  if (!id) throw new ApiError(422, "validation_failed", "The leader id is not valid.");
  return id;
}

function monthOf(value: string): string {
  const parsed = PayrollMonth.safeParse(value);
  if (!parsed.success) throw new ApiError(422, "validation_failed", "The payroll month must be YYYY-MM.");
  return parsed.data;
}

function proofOf(value: string): string {
  if (!UUID.test(value)) throw new ApiError(422, "validation_failed", "The proof id must be a UUID.");
  return value.toLowerCase();
}

export type PayrollEvidenceView = Pick<PayrollEvidenceFile, "proofId" | "month" | "fileName" | "size" | "contentType" | "uploadedAt">;

function viewOf(meta: PayrollEvidenceFile): PayrollEvidenceView {
  return { proofId: meta.proofId, month: meta.month, fileName: meta.fileName, size: meta.size, contentType: meta.contentType, uploadedAt: meta.uploadedAt };
}

/** Fails fast for an actor who may not upload, before any body is read or stored under an idempotency key. */
export function assertCanUploadPayrollEvidence(actor: Actor): void {
  if (!canUploadEvidence(actor)) throw forbidden();
}

/**
 * Stores one payroll proof for a leader and month. A new UUID is always created, so an upload can never
 * overwrite an earlier proof. The audit entry is written in the same database transaction as the check.
 */
export async function uploadPayrollEvidence(actor: Actor, monthInput: string, memberInput: string, bytes: Buffer, originalName: string | null): Promise<PayrollEvidenceView> {
  if (!canUploadEvidence(actor)) throw forbidden();
  const month = monthOf(monthInput);
  const memberId = memberOf(memberInput);
  const proofId = randomUUID();
  const meta = await savePayrollEvidence(actor, month, memberId, proofId, bytes, originalName);
  try {
    await recordAudit({
      actorUserId: actor.userId,
      action: BUSINESS_AUDIT_ACTIONS.PAYROLL_EVIDENCE_UPLOADED,
      entityType: "leader_payroll",
      entityId: month,
      details: { module: "commissions", relatedId: memberId, newValue: proofId, contentType: meta.contentType },
    });
  } catch (error) {
    // The audit entry did not save, so the new object must not stay behind as an unlogged proof.
    await deletePayrollEvidence(month, memberId, proofId);
    throw error;
  }
  return viewOf(meta);
}

/**
 * Checks that a proof exists for this exact month, leader and proof id, and that the actor may see it.
 * Returns the proof view for the caller. Anything that fails the binding is reported as "not found".
 */
export async function assertPayrollEvidence(actor: Actor, monthInput: string, memberInput: string, proofInput: string): Promise<PayrollEvidenceView> {
  if (!canReadEvidence(actor)) throw forbidden();
  const month = monthOf(monthInput);
  const memberId = memberOf(memberInput);
  const proofId = proofOf(proofInput);
  const meta = await statPayrollEvidence(month, memberId, proofId);
  if (!meta) throw notFound("Payroll proof");
  return viewOf(meta);
}

/** Streams one payroll proof's bytes after `assertPayrollEvidence` has passed. */
export async function readPayrollEvidence(actor: Actor, monthInput: string, memberInput: string, proofInput: string) {
  await assertPayrollEvidence(actor, monthInput, memberInput, proofInput);
  const { bytes, meta } = await downloadPayrollEvidence(monthOf(monthInput), memberOf(memberInput), proofOf(proofInput));
  return { bytes, meta: viewOf(meta) };
}
