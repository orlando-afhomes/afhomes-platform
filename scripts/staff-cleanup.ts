// Removes the staff records the earlier seller-staff plan created for IST
// sellers. Sellers are managed in Sales Network (owner decision 2026-12-06).
// Local demo projects only. Safe to run twice.
//
// A staff record counts as one of those only when ALL of these hold: it sits in
// the Sales department (code SLS), its account is linked to a sales member, and
// its legacy department role and position are exactly the member's own position
// (e.g. Senior Sales Manager). Department roles are retired and grant no access;
// the legacy label is inspected only to identify records created by that old plan.
// A real employee who works in Sales and also sells has a different role, so
// their record is never touched.
//
// Dry run by default: it only lists what it would remove.
// Run: npm run db:cleanup:sales-staff            (list only)
//      npm run db:cleanup:sales-staff -- --apply (remove)
import { AUDIT_ACTIONS } from "@/modules/audit/types";
import { designationLabel } from "@/modules/sales-network/display";
import { dbRead } from "@/server/db";
import { DELETED_STATUS, deletedEmail, loadDepartments, loadStaff } from "@/server/repositories/organization";
import { loadMembers } from "@/server/repositories/sales-network";
import { transact } from "@/server/services/common";

const PROJECT = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
const HOST = process.env.DATA_CONNECT_EMULATOR_HOST ?? "127.0.0.1:9399";
if (!PROJECT.startsWith("demo-")) throw new Error(`Refusing to clean project "${PROJECT}": only demo- projects are allowed.`);
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) throw new Error(`Refusing to clean host "${HOST}": only the local emulator is allowed.`);

const SALES_DEPARTMENT_CODE = "SLS";
const apply = process.argv.includes("--apply");

const [members, departments, staff, legacyRoles] = await Promise.all([
  loadMembers(),
  loadDepartments(),
  loadStaff(),
  dbRead<{ staffMembers: Array<{ id: string; departmentRole: { name: string } | null }> }>("query { staffMembers { id departmentRole { name } } }"),
]);
const memberByAccountId = new Map(members.flatMap((member) => (member.accountId ? [[member.accountId, member] as const] : [])));
const legacyRoleNameByStaffId = new Map(legacyRoles.staffMembers.map((row) => [row.id, row.departmentRole?.name ?? null]));
const sales = departments.find((department) => department.code.toUpperCase() === SALES_DEPARTMENT_CODE);
if (!sales) {
  console.log("No Sales department. Nothing to remove.");
  process.exit(0);
}

const candidates = staff.filter((member) => {
  if (member.accountId === null || member.departmentId !== sales.id) return false;
  const seller = memberByAccountId.get(member.accountId);
  if (!seller) return false;
  const position = designationLabel(seller.designation).toLowerCase();
  const roleName = legacyRoleNameByStaffId.get(member.id);
  return roleName?.toLowerCase() === position && member.position.trim().toLowerCase() === position;
});

if (candidates.length === 0) {
  console.log("No seller staff records to remove.");
  process.exit(0);
}

for (const member of candidates) {
  if (!apply) {
    console.log(`Would remove: ${member.displayName} (${member.email}) — ${member.position}, Sales department.`);
    continue;
  }
  const accountId = member.accountId!;
  await transact(null, {
    variableDefinitions: "$id: UUID!, $email: String!, $accountId: UUID!",
    fields: [
      `staff: staffMember_update(id: $id, data: { status: "${DELETED_STATUS}", email: $email })`,
      "account: userAccount_update(id: $accountId, data: { staffId: null })",
    ].join("\n"),
    variables: { id: member.id, email: deletedEmail(member.id), accountId },
    audit: [
      {
        action: AUDIT_ACTIONS.STAFF_DELETED,
        entityType: "staff",
        entityId: member.id,
        details: { module: "organization", newValue: DELETED_STATUS, accountId, reason: "seller records are managed in Sales Network" },
      },
    ],
  });
  console.log(`${member.displayName} (${member.email}) — staff record deleted; account link cleared.`);
}

console.log(apply ? `Removed ${candidates.length} seller staff record(s).` : `${candidates.length} record(s) would be removed. Run again with --apply to remove them.`);
