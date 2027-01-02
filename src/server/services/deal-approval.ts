import "server-only";
import type { Actor } from "@/server/auth/actor";
import type { Contract } from "@/modules/contracts/types";
import type { Customer } from "@/modules/customers/types";
import { loadCustomer, loadContract } from "@/server/repositories/records";
import { approveCustomer } from "@/server/services/customers";
import { approveSale } from "@/server/services/sales";
import { approveNonStandard } from "@/server/services/contracts";
import { issueReadyVipNumber } from "@/server/services/commissions";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { loadScopeMembersByIds, requireOperation } from "@/server/auth/authorize";
import { loadPaymentSchemes, loadProducts } from "@/server/repositories/catalog";
import { dealReadiness, missingRateMessage } from "@/server/services/deal-readiness";
import { conflict, invalid, notFound } from "@/server/services/common";

export type ServerApproveDealOutcome = {
  contract: Contract;
  customerApproved: boolean;
  saleApproved: boolean;
  vipNumberIssued: boolean;
  nonStandardApproved: boolean;
};

const ALREADY_APPROVED_CUSTOMER = new Set(["approved", "active_member"]);

const CONTRACT_TYPES: Record<string, string> = { S: "Standard", N: "Non-Standard" };

/**
 * A customer corrected after the contract was prepared keeps the old contract, so the deal would be approved with the old card, plan,
 * type or closing seller (doc 04 §7.8, doc 05 item 27). A separate purchase and a replacement contract have their own terms, and a card
 * or plan change Finance confirmed after the last submission is newer than the customer record.
 */
async function assertContractMatchesCustomer(contract: Contract, customer: Customer): Promise<void> {
  if (contract.newPurchaseRequestId || contract.replacesContractId) return;
  const lastSubmitted = [...(customer.statusHistory ?? [])].reverse().find((entry) => entry.status === "submitted")?.at ?? "";
  const termsChangedSince = contract.history.some((entry) => entry.event === "CONTRACT_TERMS_AMENDMENT_CONFIRMED" && entry.at > lastSubmitted);
  const clean = (value: string | null | undefined) => value?.trim() || null;
  const differs = (recorded: string | null, used: string | null) => recorded !== null && recorded.toUpperCase() !== used?.toUpperCase();
  const card = { recorded: clean(customer.vipPlan), used: clean(contract.productCode) };
  const plan = { recorded: clean(customer.paymentSchemeId), used: clean(contract.schemeId) };
  const type = { recorded: clean(customer.contractClassification), used: clean(contract.classification) ?? "S" };
  const seller = { recorded: clean(customer.ownerMemberId), used: clean(contract.sellerMemberId) };
  const wrong = {
    card: !termsChangedSince && differs(card.recorded, card.used), plan: !termsChangedSince && differs(plan.recorded, plan.used),
    type: differs(type.recorded, type.used), seller: differs(seller.recorded, seller.used),
  };
  if (!Object.values(wrong).some(Boolean)) return;
  const [products, schemes, members] = await Promise.all([loadProducts(), loadPaymentSchemes(), loadScopeMembersByIds([seller.recorded, seller.used].filter((id): id is string => id !== null))]);
  const named = (label: string, pair: { recorded: string | null; used: string | null }, name: (id: string) => string | undefined) =>
    `${label}: ${name(pair.recorded!) ?? pair.recorded} on the customer, ${pair.used ? name(pair.used) ?? pair.used : "none"} on the contract.`;
  const found = [
    wrong.card && named("Card", card, (id) => products.find((item) => item.code === id)?.name),
    wrong.plan && named("Payment plan", plan, (id) => schemes.find((item) => item.id === id)?.label),
    wrong.type && named("Contract type", type, (id) => CONTRACT_TYPES[id]),
    wrong.seller && named("Closing seller", seller, (id) => members.find((item) => item.id === id)?.displayName),
  ].filter(Boolean).join(" ");
  // No screen changes the type or closing seller of a contract. Receipts wait for the sale approval, so the contract can still be cancelled.
  const next = wrong.type || wrong.seller
    ? "If the customer record is right, cancel this contract and prepare a new one."
    : "If the customer record is right, use Request Fix on the contract so the Clerk can use Change Card or Change Terms.";
  throw conflict("contract_mismatch", `The contract does not match the customer record. ${found} ${next} If the contract is right, correct the customer record.`);
}

/**
 * One server-side Approve Deal action (doc 05 item 30). The rate and cancellation check runs
 * before the first write and again at each write boundary; each existing step keeps its own
 * transaction and audit entry, so a partly completed deal can resume.
 */
export async function approveDealOnServer(actor: Actor, contractId: string, approvalReference?: string): Promise<ServerApproveDealOutcome> {
  requireOperation(actor, "contracts.approve");
  const loaded = await loadContract(contractId);
  if (!loaded || !canSeeContractRecord(actor.identity, loaded.contract)) throw notFound("Contract");
  const first = await dealReadiness(contractId);
  if (first.contract.replacedByContractId || !["submitted", "under_review", "finalized"].includes(first.contract.status)) throw conflict("not_approvable", "Only an open submitted contract can be approved.");
  if (first.cancellationOpen) throw conflict("cancellation_open", "A cancellation is awaiting Finance confirmation. Approve the deal after Finance decides.");
  if (first.missing.length > 0) throw conflict("rate_missing", missingRateMessage(first.missing[0]));
  if (!first.sale) throw conflict("sale_missing", "This contract has no recorded sale.");
  const sale = first.sale;
  if (sale.status === "cancelled" || sale.status === "rejected") throw conflict("sale_not_approvable", "This sale cannot be approved.");
  const customer = await loadCustomer(first.contract.customerId);
  if (!customer) throw conflict("customer_missing", "Customer not found.");
  if (customer.status !== "submitted" && !ALREADY_APPROVED_CUSTOMER.has(customer.status)) throw conflict("customer_not_submitted", "The customer registration must be submitted before the deal can be approved.");
  if (!sale.approval) await assertContractMatchesCustomer(first.contract, customer);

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

  const vipNumberIssued = await issueReadyVipNumber(actor, contractId);
  const current = await loadContract(contractId);
  if (!current) throw notFound("Contract");
  return { contract: current.contract, customerApproved, saleApproved, vipNumberIssued, nonStandardApproved: needsNonStandardApproval };
}
