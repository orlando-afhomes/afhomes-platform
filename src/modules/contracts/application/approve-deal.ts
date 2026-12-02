import type { ContractRepository, ContractView } from "@/data/contracts/contract-repository";

type DealRepositories = {
  contracts: Pick<ContractRepository, "getById" | "approveDeal">;
};

export type ApproveDealOutcome = {
  contract: ContractView;
  customerApproved: boolean;
  saleApproved: boolean;
  vipNumberIssued: boolean;
  /** Step 1 of the Non-Standard approval was recorded in this run (doc 05 §10.2). */
  nonStandardApproved: boolean;
  finalized: boolean;
  /** Reasons finalization is still held; the VIP Number is issued but the contract stays in review. */
  finalizeHeld: string[];
};

/**
 * One Administrator action for a deal whose signed Reservation Agreement is on file
 * (owner decision 2026-11-16). The server performs the combined rate and cancellation
 * check before its first write, then runs the existing steps, each keeping its own
 * status change and audit entry. Every step is skipped when already done, so after a
 * failure partway, running it again resumes where it stopped.
 */
export async function approveDeal(repositories: DealRepositories, contractId: string, approvalReference?: string): Promise<ApproveDealOutcome> {
  const outcome = await repositories.contracts.approveDeal(contractId, approvalReference);
  const contract = await repositories.contracts.getById(contractId);
  if (!contract) throw new Error("Contract not found.");
  return { ...outcome, contract };
}
