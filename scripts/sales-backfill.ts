// Backfills missing sales roles on accounts already linked to sales members.
// Dry run by default; pass --apply to write. Local demo projects only.
// Run: npm run db:backfill:sales-roles -- --apply
import { planSalesRoleBackfill } from "@/modules/sales-network/role-backfill";
import { AUDIT_ACTIONS } from "@/modules/audit/types";
import { loadAccounts } from "@/server/repositories/organization";
import { loadMembers } from "@/server/repositories/sales-network";
import { transact } from "@/server/services/common";
import { loadAssignment, roleAssignmentFields, superAdminLock, SUPER_ADMIN_MARKERS } from "@/server/services/role-approval";

const PROJECT = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
const HOST = process.env.DATA_CONNECT_EMULATOR_HOST ?? "127.0.0.1:9399";
if (!PROJECT.startsWith("demo-")) throw new Error(`Refusing to backfill project "${PROJECT}": only demo- projects are allowed.`);
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) throw new Error(`Refusing to backfill host "${HOST}": only the local emulator is allowed.`);

const [members, accounts] = await Promise.all([loadMembers(), loadAccounts()]);
const plans = planSalesRoleBackfill(members, accounts);
console.log(`Sales role backfill: ${plans.length} missing assignment(s).`);
for (const plan of plans) console.log(`${plan.displayName} (${plan.memberId}) -> ${plan.role} on ${plan.accountId}`);

if (!process.argv.includes("--apply")) {
  console.log("Dry run only. Re-run with --apply to write role assignments.");
  process.exit(0);
}

let applied = 0;
for (const plan of plans) {
  const baseAssignment = await loadAssignment(plan.accountId, plan.role);
  if (baseAssignment?.status === "active") continue;
  const assignment = roleAssignmentFields("role", { userId: plan.accountId, role: plan.role, status: "active", baseAssignment });
  await transact(null, {
    variableDefinitions: `${assignment.variableDefinitions}, $account: UUID!, $member: UUID!, $designation: String!`,
    fields: [superAdminLock,
      'query @redact { target: userAccounts(where: { id: { eq: $account }, status: { ne: "deleted" }, member: { id: { eq: $member }, designation: { eq: $designation }, status: { ne: "deleted" } } }, limit: 1) @check(expr: "this.size() == 1", message: "STALE_ROLE_ASSIGNMENT") { id } }',
      assignment.fields,
    ].join("\n"),
    variables: { ...assignment.variables, account: plan.accountId, member: plan.memberId, designation: plan.role.toUpperCase() },
    markers: SUPER_ADMIN_MARKERS,
    audit: [{
      action: AUDIT_ACTIONS.ACCOUNT_ROLE_ASSIGNED,
      entityType: "account",
      entityId: plan.accountId,
      details: { module: "organization", reason: "sales role backfill", memberId: plan.memberId, newValue: plan.role },
    }],
  });
  applied++;
}
console.log(`Applied ${applied} role assignment(s).`);
