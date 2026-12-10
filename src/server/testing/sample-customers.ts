import { randomUUID } from "node:crypto";
import { TEST_EMULATOR_HOSTS } from "./emulator";

/** Create and release only the customer rows owned by this suite. */
export function testCustomers() {
  const ids: string[] = [];
  return {
    async create(options: { ownerMemberId?: string; branchId?: string; status?: "approved" | "draft" } = {}): Promise<{ id: string; ownerMember: { id: string } }> {
      if (process.env.FIREBASE_PROJECT_ID !== "demo-afhomes" || process.env.DATA_CONNECT_EMULATOR_HOST !== TEST_EMULATOR_HOSTS.dataconnect) {
        throw new Error("Test customers require the disposable SQL Connect emulator.");
      }
      const { dbRead, dbWrite } = await import("@/server/db");
      const { userAccounts } = await dbRead<{ userAccounts: { member: { id: string } }[] }>(
        `query { userAccounts(where: { firebaseUid: { eq: "sample-ost" } }, limit: 1) { member { id } } }`,
      );
      const ownerMember = options.ownerMemberId ? { id: options.ownerMemberId } : userAccounts[0]?.member;
      if (!ownerMember) throw new Error("Sample OST missing. Run npm run db:seed:test.");
      const id = randomUUID().replaceAll("-", "");
      await dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, {
        d: { id, displayName: `Test Customer ${id}`, ownerMemberId: ownerMember.id, branchId: options.branchId ?? "branch-a", status: options.status ?? "approved" },
      });
      ids.push(id);
      return { id, ownerMember };
    },
    async remove() {
      if (!ids.length) return;
      const { dbWrite } = await import("@/server/db");
      await dbWrite(`mutation($ids: [UUID!]!) { customer_deleteMany(where: { id: { in: $ids } }) }`, { ids });
    },
  };
}
