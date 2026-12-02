import "server-only";
import type { Actor } from "@/server/auth/actor";
import type { Contract } from "@/modules/contracts/types";
import { finalizationHolds } from "@/modules/contracts/rules";
import { loadCustomer, loadContract } from "@/server/repositories/records";
import { approveCustomer } from "@/server/services/customers";
import { approveSale } from "@/server/services/sales";
import { approveNonStandard, finalizeContract, recordSignedAgreement } from "@/server/services/contracts";
import { dealReadiness, missingRateMessage } from "@/server/services/deal-readiness";
import { conflict, invalid } from "@/server/services/common";

export type ServerApproveDealOutcome = {
  contract: Contract;
  customerApproved: boolean;
  saleApproved: boolean;
  vipNumberIssued: boolean;
  nonStandardApproved: boolean;
  finalized: boolean;
  finalizeHeld: string[];
};

const ALREADY_APPROVED_CUSTOMER = new Set(["approved", "active_member"]);

/**
 * One server-side Approve Deal action (doc 05 item 30). The rate and cancellation check runs
 * before the first write and again at each write boundary; each existing step keeps its own
 * transaction and audit entry, so a partly completed deal can resume.
 */
export async function approveDealOnServer(actor: Actor, contractId: string, approvalReference?: string): Promise<ServerApproveDealOutcome> {
  const first = await dealReadiness(contractId);
  if (!["submitted", "under_review", "finalized"].includes(first.contract.status)) throw conflict("not_approvable", "Only a submitted contract can be approved.");
  if (first.cancellationOpen) throw conflict("cancellation_open", "A cancellation is awaiting Finance confirmation. Approve the deal after Finance decides.");
  if (first.missing.length > 0) throw conflict("rate_missing", missingRateMessage(first.missing[0]));
  if (!first.sale) throw conflict("sale_missing", "This contract has no recorded sale.");
  const sale = first.sale;
  if (sale.status === "cancelled" || sale.status === "rejected") throw conflict("sale_not_approvable", "This sale cannot be approved.");
  const customer = await loadCustomer(first.contract.customerId);
  if (!customer) throw conflict("customer_missing", "Customer not found.");
  if (customer.status !== "submitted" && !ALREADY_APPROVED_CUSTOMER.has(customer.status)) throw conflict("customer_not_submitted", "The customer registration must be submitted before the deal can be approved.");

  const needsNonStandardApproval = first.contract.classification === "N" && !first.contract.nonStandard?.approvedBy && first.contract.status !== "finalized";
  if (needsNonStandardApproval && !approvalReference?.trim()) throw invalid("Enter the signed approval reference for the Non-Standard terms on the contract page.");
  if (needsNonStandardApproval) await approveNonStandard(actor, contractId, approvalReference!.trim());

  const latestSale = await dealReadiness(contractId);
  if (latestSale.missing.length > 0) throw conflict("rate_missing", missingRateMessage(latestSale.missing[0]));
  if (latestSale.cancellationOpen) throw conflict("cancellation_open", "A cancellation is awaiting Finance confirmation. Approve the deal after Finance decides.");

  const customerApproved = customer.status === "submitted";
  if (customerApproved) await approveCustomer(actor, customer.id);
  const saleApproved = !sale.approval;
  if (saleApproved) await approveSale(actor, sale.id);

  // Recheck at the write boundary before the agreement and number issuance.
  const beforeAgreement = await dealReadiness(contractId);
  if (beforeAgreement.missing.length > 0) throw conflict("rate_missing", missingRateMessage(beforeAgreement.missing[0]));
  if (beforeAgreement.cancellationOpen) throw conflict("cancellation_open", "A cancellation is awaiting Finance confirmation. Approve the deal after Finance decides.");

  let current = (await loadContract(contractId))!.contract;
  const vipNumberIssued = !current.vipNumber;
  if (!current.vipNumber) current = await recordSignedAgreement(actor, contractId);

  let finalized = false;
  let finalizeHeld: string[] = [];
  if (current.status !== "finalized") {
    finalizeHeld = finalizationHolds(current);
    if (finalizeHeld.length === 0) {
      current = await finalizeContract(actor, contractId);
      finalized = true;
    }
  }

  return {
    contract: current,
    customerApproved,
    saleApproved,
    vipNumberIssued: vipNumberIssued && Boolean(current.vipNumber),
    nonStandardApproved: needsNonStandardApproval,
    finalized,
    finalizeHeld,
  };
}
