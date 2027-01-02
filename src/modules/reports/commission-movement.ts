import type { Commission, CommissionRole } from "@/modules/commissions/types";
import type { Contract } from "@/modules/contracts/types";
import type { IgpSale } from "@/modules/igp/types";
import type { Sale } from "@/modules/sales/types";
import { manilaDateOf } from "@/shared/lib/dates";

/** Monthly commission figures for the graphs (doc 11, amendment 2026-12-23): VIP, and property (IGP) once those are created here. Approved and Paid are never added together. */
export type CommissionMovementRow = {
  month: string;
  /** Closing seller's team recorded at the time of the sale; null is "No team". */
  svdId: string | null;
  recipientId: string;
  role: CommissionRole | null;
  /** Position stored on the commission when it was earned; a later promotion does not move it. */
  position: string;
  approvedCentavos: number;
  paidCentavos: number;
};
export type CommissionMovement = {
  from: string;
  to: string;
  teams: { id: string; name: string }[];
  people: { id: string; name: string }[];
  rows: CommissionMovementRow[];
  /** Property (IGP) commissions are in the figures. */
  property?: boolean;
};

/** Paid date of a commission: confirmed disbursement only, on its counted date or payout date (doc 08). */
export function commissionPaidDate(item: Pick<Commission, "payout">): string | null {
  return item.payout?.confirmedAt ? item.payout.countedDate ?? item.payout.payoutDate : null;
}

export function commissionMovement(input: {
  from: string;
  to: string;
  commissions: readonly Commission[];
  sales: readonly Pick<Sale, "contractId" | "team">[];
  contracts: readonly Pick<Contract, "id" | "genealogy">[];
  /** Given only when property (IGP) commissions count; without it those rows are left out. */
  igpSales?: readonly Pick<IgpSale, "id" | "genealogy">[];
}): CommissionMovement {
  const saleTeams = new Map(input.sales.map((sale) => [sale.contractId, sale.team]));
  const genealogies = new Map(input.contracts.map((contract) => [contract.id, contract.genealogy]));
  const igpTeams = new Map(input.igpSales?.map((sale) => [sale.id, sale.genealogy]));
  const teams = new Map<string, string>();
  const people = new Map<string, string>();
  const rows = new Map<string, CommissionMovementRow>();

  for (const item of input.commissions) {
    if (item.product === "IGP" && !input.igpSales) continue;
    const team = item.product === "IGP" ? igpTeams.get(item.saleId) : saleTeams.get(item.contractId) ?? genealogies.get(item.contractId);
    const svd = team?.find((entry) => entry.designation === "SVD");
    for (const [field, at] of [["approvedCentavos", item.approvedAt], ["paidCentavos", commissionPaidDate(item)]] as const) {
      const date = at ? manilaDateOf(at) : null;
      if (!date || date < input.from || date > input.to) continue;
      const month = date.slice(0, 7);
      const svdId = svd?.memberId ?? null;
      const role = item.role ?? null;
      const position = item.recipientDesignation;
      const key = `${month}|${svdId}|${item.recipientMemberId}|${role}|${position}`;
      let row = rows.get(key);
      if (!row) rows.set(key, (row = { month, svdId, recipientId: item.recipientMemberId, role, position, approvedCentavos: 0, paidCentavos: 0 }));
      row[field] += item.amountCentavos;
      if (svd) teams.set(svd.memberId, svd.displayName);
      people.set(item.recipientMemberId, item.recipientName);
    }
  }
  return {
    from: input.from,
    to: input.to,
    teams: [...teams].map(([id, name]) => ({ id, name })),
    people: [...people].map(([id, name]) => ({ id, name })),
    rows: [...rows.values()].sort((a, b) => a.month.localeCompare(b.month)),
    ...(input.igpSales ? { property: true } : {}),
  };
}
