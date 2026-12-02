import "server-only";
import type { Contract } from "@/modules/contracts/types";
import type { Sale } from "@/modules/sales/types";
import { missingCommissionRatesFor, type MissingCommissionRate } from "@/modules/commissions/readiness";
import { loadCommissionRateSettings, loadContract, loadMembersFull, loadSales } from "@/server/repositories/records";
import { notFound } from "@/server/services/common";

export { missingCommissionRatesFor, missingRateMessage, type MissingCommissionRate } from "@/modules/commissions/readiness";

export type DealReadiness = {
  contract: Contract;
  version: number;
  sale: Sale | null;
  missing: MissingCommissionRate[];
  cancellationOpen: boolean;
};

/** One server-side readiness read shared by the contract view and the Approve Deal write. */
export async function dealReadiness(contractId: string): Promise<DealReadiness> {
  const loaded = await loadContract(contractId);
  if (!loaded) throw notFound("Contract");
  const [sales, rates, members] = await Promise.all([loadSales(), loadCommissionRateSettings(), loadMembersFull()]);
  const sale = sales.find((item) => item.contractId === contractId) ?? null;
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  return {
    contract: loaded.contract,
    version: loaded.version,
    sale,
    missing: missingCommissionRatesFor(loaded.contract, sale, loaded.contract.sellerMemberId, rates, names),
    cancellationOpen: loaded.contract.cancellation?.status === "requested",
  };
}
