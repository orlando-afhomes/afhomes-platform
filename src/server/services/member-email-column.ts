import "server-only";
import { dbWrite, listAll } from "@/server/db";

export type MemberEmailReport = { total: number; mismatched: number; repaired: number; skipped: number };

type Row = { id: string; normalizedEmail: string | null; details: { sellerProfile?: { email?: string | null } | null } | null };

const expectedEmail = (row: Row): string | null => row.details?.sellerProfile?.email?.trim().toLowerCase() || null;

/**
 * Compares Member.normalizedEmail with the lowercased seller-profile email in each member's details. With `apply` it repairs only
 * the rows that differ, and only while the column still holds the value that was read (a member saved in the meantime is skipped
 * and the next run picks it up). Safe to run again. The duplicate-seller-email check relies on this column.
 */
export async function reconcileMemberEmails(options: { apply: boolean }): Promise<MemberEmailReport> {
  const rows = await listAll<Row>("members", "id normalizedEmail details");
  const report: MemberEmailReport = { total: rows.length, mismatched: 0, repaired: 0, skipped: 0 };
  for (const row of rows) {
    const expected = expectedEmail(row);
    if (row.normalizedEmail === expected) continue;
    report.mismatched += 1;
    if (!options.apply) continue;
    const unchanged = row.normalizedEmail === null ? "{ isNull: true }" : "{ eq: $current }";
    const result = await dbWrite<{ updated: number }>(
      `mutation($id: UUID!, $email: String${row.normalizedEmail === null ? "" : ", $current: String!"}) { updated: member_updateMany(where: { id: { eq: $id }, normalizedEmail: ${unchanged} }, data: { normalizedEmail: $email }) }`,
      { id: row.id, email: expected, ...(row.normalizedEmail === null ? {} : { current: row.normalizedEmail }) },
    );
    if (result.updated === 1) report.repaired += 1;
    else report.skipped += 1;
  }
  return report;
}
