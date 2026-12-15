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
};

/**
 * Approves the customer and sale without recording a signature or finalizing the contract.
 * The server keeps the checks and audit for each existing approval step.
 */
export async function approveDeal(repositories: DealRepositories, contractId: string, approvalReference?: string): Promise<ApproveDealOutcome> {
  const outcome = await repositories.contracts.approveDeal(contractId, approvalReference);
  const contract = await repositories.contracts.getById(contractId);
  if (!contract) throw new Error("Contract not found.");
  return { ...outcome, contract };
}
