import { expect, it } from "vitest";
import { payoutFileRows } from "./payout-file";
import type { CommissionPayoutList } from "./types";

const item = (id: string, seller: string, amountCentavos: number, extra: Record<string, unknown> = {}) => ({ id, recipientMemberId: seller, recipientName: seller, amountCentavos, status: "approved", payout: null, ...extra }) as unknown as Parameters<typeof payoutFileRows>[1][number];
const items = [item("1", "Ramon", 1_000_000), item("2", "Ramon", 500_000), item("3", "Lucia", 700_000)];
const list = (approvedAt: string | null) => ({
  id: "l", month: "2026-12", approvedAt, approvedCommissionIds: items.map(({ id }) => id), offsets: [{ recipientMemberId: "Ramon", clawbackId: "k", amountCentavos: 600_000 }],
  entries: items.map(({ id, recipientMemberId, amountCentavos }) => ({ commissionId: id, saleId: "s", recipientMemberId, amountCentavos, recipientAaNumber: `AA-${recipientMemberId}` })),
}) as unknown as CommissionPayoutList;
const amounts = (commissions: typeof items, approvedAt: string | null) => Object.fromEntries(payoutFileRows(list(approvedAt), commissions).map((row) => [row.name, [row.aaNumber, row.grossCentavos, row.paybackCentavos, row.netCentavos, row.leftCentavos]]));

it("writes one line per seller with the payback taken out", () => {
  expect(amounts(items, "2026-12-31T00:00:00Z")).toEqual({ Ramon: ["AA-Ramon", 1_500_000, 600_000, 900_000, 900_000], Lucia: ["AA-Lucia", 700_000, 0, 700_000, 700_000] });
});

it("leaves nothing to pay for a list that is not approved and for money already sent", () => {
  expect(amounts(items.map((row) => ({ ...row, status: "released" as const })), null)).toMatchObject({ Ramon: [expect.anything(), expect.anything(), expect.anything(), expect.anything(), 0], Lucia: [expect.anything(), expect.anything(), expect.anything(), expect.anything(), 0] });
  const paid = [items[0], items[1], item("3", "Lucia", 700_000, { status: "paid", payout: { payoutDate: "2027-01-02" } })];
  expect(amounts(paid, "2026-12-31T00:00:00Z").Lucia[4]).toBe(0);
});
