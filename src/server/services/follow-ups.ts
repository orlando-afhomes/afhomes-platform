import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { followUpErrors, type FollowUp, type FollowUpInput, type LatestFollowUp } from "@/modules/finance/follow-up";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll } from "@/server/db";
import { conflict, invalid, newId, today, transact } from "./common";
import { getContractView } from "./views";

/** Newest first. The contract itself decides who may read its notes. */
export async function listFollowUps(actor: Actor, contractId: string): Promise<FollowUp[]> {
  requireModuleAction(actor, "finance", "view");
  await getContractView(actor, contractId);
  const { collectionFollowUps } = await dbRead<{ collectionFollowUps: FollowUp[] }>(
    "query($c: UUID!) { collectionFollowUps(where: { contract: { id: { eq: $c } } }, orderBy: [{ createdAt: DESC }, { id: DESC }], limit: 100) { id contactDate result note nextCallDate recordedByName createdAt } }", { c: contractId });
  return collectionFollowUps;
}

/** The answer carries the id only, so the saved reply used for repeated requests never holds the note. */
export async function recordFollowUp(actor: Actor, contractId: string, input: FollowUpInput): Promise<{ id: string }> {
  requireModuleAction(actor, "finance", "view");
  requireOperation(actor, "finance.verify");
  const contract = await getContractView(actor, contractId);
  const notFollowable = conflict("not_followable", "Follow-up notes are for finalized contracts only.");
  if (contract.status !== "finalized" || contract.replacedByContractId) throw notFollowable;
  const errors = followUpErrors(input, today());
  if (Object.keys(errors).length) throw invalid("Check the follow-up note.", errors as Record<string, string>);
  const id = newId();
  await transact(actor, {
    variableDefinitions: "$row: CollectionFollowUp_Data!, $c: UUID!",
    fields: 'query @redact { contract(id: $c) @check(expr: "this != null && this.status == \'finalized\'", message: "NOT_FOLLOWABLE") { id status } }\nrow: collectionFollowUp_insert(data: $row)',
    variables: { c: contractId, row: { id, contractId, contactDate: input.contactDate, result: input.result, note: input.note.trim() || null, nextCallDate: input.nextCallDate || null, recordedByUser: actor.userId, recordedByName: actor.identity.displayName } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.COLLECTION_FOLLOW_UP_RECORDED, entityType: "contract", entityId: contractId, details: { module: "finance", newValue: input.result } }],
    markers: { NOT_FOLLOWABLE: notFollowable },
  });
  return { id };
}

/** The newest note of every contract, without its text. */
export async function latestFollowUps(): Promise<Map<string, LatestFollowUp>> {
  const rows = await listAll<LatestFollowUp & { contract: { id: string } }>("collectionFollowUps", "id contract { id } contactDate result nextCallDate recordedByName", { orderBy: "[{ createdAt: ASC }, { id: ASC }]" });
  return new Map(rows.map(({ contract, contactDate, result, nextCallDate, recordedByName }) => [contract.id, { contactDate, result, nextCallDate, recordedByName }]));
}
