/** A ready set of boxes for a new role. Each one covers one job at the VIP counters (VIP guide, "Roles to create on the Roles screen"). */
export type RoleTemplate = { name: string; grants: readonly string[]; hint?: string };

const MEMBERSHIP = ["crud:dashboard:view", "crud:membership:view"];
/** Without this record scope the list of cards is empty. */
const ALL_SALES = "op:sales.viewAll";
const SEPARATE = "Do not give one person both the VIP Officer and the VIP Cashier role.";

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  { name: "VIP Officer", grants: [...MEMBERSHIP, "op:vip.counter.approve", ALL_SALES], hint: SEPARATE },
  { name: "VIP Cashier", grants: [...MEMBERSHIP, "op:vip.counter.collect", ALL_SALES], hint: SEPARATE },
  { name: "VIP Supervisor", grants: [...MEMBERSHIP, "op:vip.entrance.supervise", "op:vip.counter.supervise", ALL_SALES], hint: "For hotel stays, also tick Hotel stays and View on Stay Points." },
  { name: "VIP Accounting", grants: [...MEMBERSHIP, "op:vip.accounting", "op:vip.reports.view"] },
];
