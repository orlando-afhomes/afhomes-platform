import "server-only";
import type { Contract } from "@/modules/contracts/types";
import type { Sale } from "@/modules/sales/types";
import { missingCommissionRatesFor, missingRateMessage, type MissingCommissionRate } from "@/modules/commissions/readiness";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { loadCommissionRatePeriods, loadCommissionRateSettings, loadContract, loadMemberDesignations, loadMembersFull, loadSale, loadSales } from "@/server/repositories/records";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { conflict, notFound, today } from "@/server/services/common";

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
  const [sales, overrides, periods, designations, members] = await Promise.all([
    loadSales(), loadCommissionRateSettings(), loadCommissionRatePeriods(), loadMemberDesignations(), loadMembersFull(),
  ]);
  const sale = sales.find((item) => item.contractId === contractId) ?? null;
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  return {
    contract: loaded.contract,
    version: loaded.version,
    sale,
    missing: missingCommissionRatesFor({
      contract: loaded.contract, sale, sellerId: loaded.contract.sellerMemberId,
      overrides, periods, designations, asOfDate: today(), memberNames: names,
    }),
    cancellationOpen: loaded.contract.cancellation?.status === "requested",
  };
}

/**
 * The same rate and cancellation gate used by Approve Deal, applied to the direct approval routes after they have
 * checked the caller's permission and record scope. A draft or returned contract keeps its normal lifecycle error;
 * only an approvable contract is rate-gated.
 */
function assertReady(readiness: DealReadiness): void {
  // A finalized contract is already past this gate; the service keeps its idempotent retry behavior.
  if (readiness.contract.status === "finalized") return;
  if (!["submitted", "under_review"].includes(readiness.contract.status)) return;
  if (readiness.cancellationOpen) throw conflict("cancellation_open", "A cancellation is awaiting Finance confirmation. Approve the deal after Finance decides.");
  if (readiness.missing.length > 0) throw conflict("rate_missing", missingRateMessage(readiness.missing[0]));
}

/** Permission and record scope are checked first, so a caller who may not approve cannot learn the rate state. */
export async function assertSaleApprovalReady(actor: Actor, saleId: string): Promise<void> {
  requireOperation(actor, "contracts.approve");
  const sale = await loadSale(saleId);
  const contract = sale ? await loadContract(sale.contractId) : null;
  if (!sale || !contract || !canSeeContractRecord(actor.identity, contract.contract)) throw notFound("Sale");
  if (sale.approval) return;
  assertReady(await dealReadiness(sale.contractId));
}

export async function assertContractFinalizationReady(actor: Actor, contractId: string): Promise<void> {
  requireOperation(actor, "contracts.approve");
  const loaded = await loadContract(contractId);
  if (!loaded || !canSeeContractRecord(actor.identity, loaded.contract)) throw notFound("Contract");
  assertReady(await dealReadiness(contractId));
}
