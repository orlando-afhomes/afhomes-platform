import "server-only";
import { customerCreatedOn, customerListRank } from "@/modules/customers/rules";
import { dbWrite, listAll } from "@/server/db";

export type CustomerListColumnsReport = { total: number; wrongDate: number; wrongRank: number; mismatched: number; repaired: number; skipped: number };

type Row = { id: string; status: string; createdOn: string | null; listRank: number | null; profile: { createdAt?: unknown } | null };

/**
 * Compares createdOn and listRank on every customer with the values the writers derive from the record (the normalized creation
 * date and the current status). With `apply` it repairs only the rows that differ, and only while the row still has the status that
 * was read (a customer changed in the meantime is skipped and the next run picks it up). Safe to run again: a repaired row matches
 * and is not touched. The Customers SQL list reader must stay off until `mismatched` is 0.
 */
export async function reconcileCustomerListColumns(options: { apply: boolean }): Promise<CustomerListColumnsReport> {
  const rows = await listAll<Row>("customers", "id status createdOn listRank profile");
  const report: CustomerListColumnsReport = { total: rows.length, wrongDate: 0, wrongRank: 0, mismatched: 0, repaired: 0, skipped: 0 };
  for (const row of rows) {
    const createdOn = customerCreatedOn(row.profile?.createdAt);
    const listRank = customerListRank(row.status);
    const wrongDate = row.createdOn !== createdOn;
    const wrongRank = row.listRank !== listRank;
    if (wrongDate) report.wrongDate += 1;
    if (wrongRank) report.wrongRank += 1;
    if (!wrongDate && !wrongRank) continue;
    report.mismatched += 1;
    if (!options.apply) continue;
    const result = await dbWrite<{ updated: number }>(
      "mutation($id: UUID!, $status: String!, $createdOn: Date!, $rank: Int!) { updated: customer_updateMany(where: { id: { eq: $id }, status: { eq: $status } }, data: { createdOn: $createdOn, listRank: $rank }) }",
      { id: row.id, status: row.status, createdOn, rank: listRank },
    );
    if (result.updated === 1) report.repaired += 1;
    else report.skipped += 1;
  }
  return report;
}
