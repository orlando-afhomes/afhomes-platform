"use client";

import { useAccessSnapshot } from "@/data/access-snapshot";
import { manilaToday } from "@/shared/lib/dates";

import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { notify } from "@/shared/components/modern/app-toaster";
import type { FollowUpInput } from "@/modules/finance/follow-up";
import { duplicateText, type DuplicateInput } from "@/modules/customers/duplicates";
import type { VipRequestAction } from "@/data/contracts/vip-requests";
import type { PosUploadInput } from "@/data/contracts/pos-upload";
import type { VipActionInput, VipArea } from "@/data/contracts/vip-work";
import type { ListPageQuery } from "@/data/contracts/list-page";
import type { CommissionRatePairEditInput, CommissionRatePairRemoveInput, CommissionRatePeriodCreateInput, CommissionRatePeriodEditInput, CommissionRateSetting } from "@/modules/commissions/types";
import type { AllowanceReviewInput } from "@/modules/commissions/allowances";
import type { PrepareContractInput, UpdateContractInput } from "@/data/contracts/contract-repository";
import type { PaymentSchemeInput, ProductCreateInput, ProductUpdateInput } from "@/data/contracts/product-repository";
import type { ReportExportInput } from "@/data/contracts/report-repository";
import type { MatchUnmatchedReceiptInput, PaymentView, SubmitPaymentInput, UnmatchedReceiptView } from "@/data/contracts/payment-repository";
import type { SubmitUnmatchedReceiptInput } from "@/modules/finance/types";
import { CUSTOMER_LOOKUP_MIN_LENGTH } from "@/data/contracts/membership-repository";
import type { CardAction } from "@/data/contracts/card-service";
import type { LatePaymentAction } from "@/data/contracts/late-payment";
import type { BookingAction, BookingSetupAction } from "@/modules/booking/types";
import type { StayPointsAction } from "@/data/contracts/stay-points";
import type { Repositories } from "@/data/contracts/repositories";
import { useRepositories } from "@/data/queries";
import { queryKeys } from "@/data/query-keys";
import type { ContractCancellationGround } from "@/modules/contracts/types";
import { approveDeal } from "@/modules/contracts/application/approve-deal";
import { registerCustomer, type CustomerRegistrationInput } from "@/modules/customers/application/register-customer";
import type { CustomerDraftInput } from "@/modules/customers/types";
import type { VipTierCode } from "@/modules/vip/types";
import type { CardClaimInput, CardServiceInput } from "@/modules/membership/types";
import { type AdminOperation } from "@/modules/identity/permissions";
import type { OldRecordsAction } from "@/modules/history/types";
import { useDevIdentity } from "@/shared/providers/identity-provider";

/**
 * Business-module hooks (customers through stay points). Every query key is
 * partitioned by the active dev identity so one identity's records never appear
 * under another. Mutations refresh every business view, because one workflow
 * step (a payment verification, for example) moves sales, holds and commissions.
 */
function invalidateBusiness(queryClient: QueryClient) {
  for (const key of [queryKeys.business.all, ["customers"], ["products"], ["public-vip-products"], queryKeys.audit.all]) {
    queryClient.invalidateQueries({ queryKey: key });
  }
}

function useBusinessQuery<T>(namespace: string, load: (repositories: Repositories, signal?: AbortSignal) => Promise<T>, enabled = true) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: queryKeys.business.list(namespace, identity.id),
    queryFn: ({ signal }) => load(repositories, signal),
    enabled,
  });
}

function useBusinessMutation<V, R>(run: (repositories: Repositories, variables: V) => Promise<R>) {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: V) => run(repositories, variables),
    onSuccess: () => invalidateBusiness(queryClient),
  });
}

// Customers
export function useRegisterCustomer() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CustomerRegistrationInput) => registerCustomer(repositories, input),
    // A failed registration can still leave a saved draft or a prepared contract.
    onSettled: () => invalidateBusiness(queryClient),
  });
}

export function useUpdateCustomerDraft() {
  return useBusinessMutation((r, v: { id: string; input: CustomerDraftInput }) => r.customers.updateDraft(v.id, v.input));
}
export function useDiscardCustomerDraft() {
  return useBusinessMutation((r, id: string) => r.customers.discardDraft(id));
}
export function useSubmitCustomer() {
  return useBusinessMutation((r, v: { id: string; input: CustomerDraftInput }) => r.customers.submit(v.id, v.input));
}
export function useApproveCustomer() {
  return useBusinessMutation((r, id: string) => r.customers.approve(id));
}
export function useSendBackCustomer() {
  return useBusinessMutation((r, v: { id: string; reason: string }) => r.customers.sendBack(v.id, v.reason));
}
export function useRejectCustomer() {
  return useBusinessMutation((r, v: { id: string; reason: string }) => r.customers.reject(v.id, v.reason));
}
export function useDeleteRejectedCustomer() {
  return useBusinessMutation((r, id: string) => r.customers.deleteRejected(id));
}
export function usePaymentSlips(customerId: string) {
  return useBusinessQuery(`payment-slips:${customerId}`, (r, signal) => r.customers.paymentSlips(customerId, { signal }));
}
/** Other customers with the same details, for the notice on a submitted customer's page. */
export function useDuplicates(customerId: string, enabled: boolean) {
  return useBusinessQuery(`duplicates:${customerId}`, (r, signal) => r.customers.duplicates({ customerId }, { signal }), enabled);
}
/**
 * Warning text to show before a submit or an approval, or undefined when nothing matches. It only warns: a check that fails or takes
 * over 5 seconds says so and lets the work go on.
 */
export function useDuplicateCheck() {
  const repositories = useRepositories();
  return useCallback(async (input: DuplicateInput): Promise<string | undefined> => {
    try {
      return duplicateText(await repositories.customers.duplicates(input, { signal: AbortSignal.timeout(5000) }));
    } catch {
      notify.warning("The duplicate check could not run.", "You can still continue.");
      return undefined;
    }
  }, [repositories]);
}
export function useAddPaymentSlip() {
  return useBusinessMutation((r, v: { customerId: string; file: File }) => r.customers.addPaymentSlip(v.customerId, v.file));
}
export function useExportCustomers() {
  return useBusinessMutation((r, v: { format: "xlsx" | "csv" | "pdf"; count: number; ids?: string[] }) => r.customers.exportCustomers(v));
}
export function useTeamsReport(range: { from: string; to: string }, enabled: boolean) {
  return useBusinessQuery(`teams-report:${range.from}:${range.to}`, (r, signal) => r.reports.teams(range, { signal }), enabled);
}
export function usePropertyPayments(range: { from: string; to: string }, enabled: boolean) {
  return useBusinessQuery(`property-payments:${range.from}:${range.to}`, (r, signal) => r.reports.propertyPayments(range, { signal }), enabled);
}
export function useCommissionMovement(range: { from: string; to: string }, enabled: boolean) {
  return useBusinessQuery(`commission-movement:${range.from}:${range.to}`, (r, signal) => r.reports.commissions(range, { signal }), enabled);
}
export function useRecordReportExport() {
  return useBusinessMutation((r, v: ReportExportInput) => r.reports.recordExport(v));
}
export function useCorrectCustomer() {
  return useBusinessMutation((r, v: { id: string; input: CustomerDraftInput; reason: string }) => r.customers.correct(v.id, v.input, v.reason));
}

// VIP products and schemes
export function useVipProducts() {
  return useBusinessQuery("products", (r, signal) => r.products.list({ signal }));
}
/** Public VIP cards: approved, active, explicitly listed products; no identity partition. */
export { usePublicVipProducts } from "./public-queries";
export function usePaymentSchemes() {
  return useBusinessQuery("schemes", (r, signal) => r.products.listSchemes({ signal }));
}
export function useUpdateProduct() {
  return useBusinessMutation((r, v: { code: VipTierCode; input: ProductUpdateInput; reason: string }) => r.products.update(v.code, v.input, v.reason));
}
export function useCreateProduct() {
  return useBusinessMutation((r, v: { input: ProductCreateInput; reason: string }) => r.products.create(v.input, v.reason));
}
export function useApproveProduct() {
  return useBusinessMutation((r, v: { code: VipTierCode; reason: string }) => r.products.approve(v.code, v.reason));
}
export function useDeleteProduct() {
  return useBusinessMutation((r, v: { code: VipTierCode; reason: string }) => r.products.delete(v.code, v.reason));
}
/** Per product code: why it cannot be deleted, or null when unused. */
export function useProductDeleteBlockers() {
  return useBusinessQuery("product-delete-blockers", (r, signal) => r.products.deleteBlockers({ signal }));
}
export function useCreatePaymentScheme() {
  return useBusinessMutation((r, input: PaymentSchemeInput & { label: string }) => r.products.createScheme(input));
}
export function useUpdatePaymentScheme() {
  return useBusinessMutation((r, v: { id: string; input: PaymentSchemeInput; reason: string }) => r.products.updateScheme(v.id, v.input, v.reason));
}

// Contracts
export function useContracts() {
  return useBusinessQuery("contracts", (r, signal) => r.contracts.list({ signal }));
}
/**
 * One server-searched, filtered and sorted page of contracts (IR-4B0E), with each row's verified-money and membership flags.
 * It sits under the business prefix, so every business change refreshes it; the previous page stays on screen while the next loads.
 */
export function useContractsPage(query: ListPageQuery, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("contracts-page", identity.id), query],
    queryFn: ({ signal }) => repositories.contracts.listPage(query, { signal }),
    enabled,
    placeholderData: keepPreviousData,
  });
}
export function usePrepareContract() {
  return useBusinessMutation((r, input: PrepareContractInput) => r.contracts.prepare(input));
}
export function useUpdateContract() {
  return useBusinessMutation((r, v: { id: string; input: UpdateContractInput }) => r.contracts.update(v.id, v.input));
}
export type ContractAction =
  | { id: string; action: "submit" | "finalize" | "confirmNonStandard" | "confirmTermsAmendment" | "confirmTierChange" }
  | { id: string; action: "approveTermsAmendment" | "approveTierChange"; reference?: string }
  | { id: string; action: "proposeTermsAmendment"; priceCentavos: number; schemeId: string; reason: string; signedReference?: string; months?: number; dueDates?: Record<number, string>; productCode?: string }
  | { id: string; action: "requestTierChange"; productCode: string; schemeId: string; signedReference?: string; reason: string; priceCentavos?: number; months?: number; sellerMemberId?: string; referrerMemberId?: string | null }
  | { id: string; action: "return" | "cancel" | "returnLevelChange"; reason: string }
  | { id: string; action: "requestCancel"; ground: ContractCancellationGround; reason: string }
  | { id: string; action: "decideCancel"; decision: "confirm" | "decline"; reason: string }
  | { id: string; action: "approveArrangement"; reference: string }
  | { id: string; action: "resolvePaymentCode"; reference: string };
export function useRecordSignedAgreement() {
  return useBusinessMutation((r, v: { id: string; file: File }) => r.contracts.recordSignedAgreement(v.id, { file: v.file }));
}
export function useAttachSignedAgreement() {
  return useBusinessMutation((r, v: { id: string; file: File }) => r.contracts.attachSignedAgreement(v.id, { file: v.file }));
}
export function useReplaceSignedAgreement() {
  return useBusinessMutation((r, v: { id: string; file: File; reason: string }) => r.contracts.replaceSignedAgreement(v.id, { file: v.file, reason: v.reason }));
}
export function useContractAction() {
  return useBusinessMutation((r, v: ContractAction) => {
    switch (v.action) {
      case "submit": return r.contracts.submit(v.id);
      case "finalize": return r.contracts.finalize(v.id);
      case "confirmNonStandard": return r.contracts.confirmNonStandard(v.id);
      case "approveTermsAmendment": return r.contracts.approveTermsAmendment(v.id, v.reference);
      case "confirmTermsAmendment": return r.contracts.confirmTermsAmendment(v.id);
      case "proposeTermsAmendment": return r.contracts.proposeTermsAmendment(v.id, v);
      case "requestTierChange": return r.contracts.requestTierChange(v.id, v);
      case "approveTierChange": return r.contracts.approveTierChange(v.id, v.reference);
      case "returnLevelChange": return r.contracts.returnLevelChange(v.id, v.reason);
      case "confirmTierChange": return r.contracts.confirmTierChange(v.id);
      case "return": return r.contracts.returnForCorrection(v.id, v.reason);
      case "cancel": return r.contracts.cancel(v.id, v.reason);
      case "requestCancel": return r.contracts.requestCancellation(v.id, v.ground, v.reason);
      case "decideCancel": return r.contracts.decideCancellation(v.id, v.decision, v.reason);
      case "approveArrangement": return r.contracts.approveArrangement(v.id, v.reference);
      case "resolvePaymentCode": return r.contracts.resolvePaymentCode(v.id, v.reference);
    }
  });
}
/** Approve the customer and sale before Finance verifies the reservation. */
export function useApproveDeal() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { contractId: string; approvalReference?: string }) => approveDeal(repositories, input.contractId, input.approvalReference),
    // A step that fails partway still leaves the earlier steps done.
    onSettled: () => invalidateBusiness(queryClient),
  });
}

/** One contract by id, from the single-record endpoint (IR-4B0E: detail pages never load the whole list). */
export function useContract(contractId: string | undefined) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("contract", identity.id), contractId],
    queryFn: ({ signal }) => repositories.contracts.getById(contractId!, { signal }),
    enabled: Boolean(contractId),
  });
}

/** Every payment of one contract (a contract has a handful of receipts). */
export function useContractPayments(contractId: string | undefined) {
  return usePaymentsPage({ limit: 500, page: 1, contractId }, { enabled: Boolean(contractId) });
}

/** The sale of one contract, or undefined once loaded when it has none. */
export function useSaleOfContract(contractId: string | undefined) {
  const query = useSalesPage({ limit: 1, page: 1, contractId }, { enabled: Boolean(contractId) });
  return { ...query, sale: query.data?.items[0] };
}

/** Everything a dashboard takes from customers, contracts, payments and sales, worked out on the server for one date range. */
export function useDashboardOverview(range: { from: string; to: string; valid: boolean }) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  // An invalid range still needs the snapshot counts, so it asks for today alone; the pages ignore the period figures then.
  const effective = range.valid ? { from: range.from, to: range.to } : { from: manilaToday(), to: manilaToday() };
  return useQuery({
    queryKey: [...queryKeys.business.list("dashboard-overview", identity.id), effective.from, effective.to],
    queryFn: ({ signal }) => repositories.summaries.overview(effective, { signal }),
    placeholderData: keepPreviousData,
  });
}

/** The payments that belong to a period (a report's rows): counted in it, or undone or refunded in it. */
export function usePeriodPayments(range: { from: string; to: string }, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("payments-period", identity.id), range.from, range.to],
    queryFn: ({ signal }) => repositories.payments.listPeriod(range, { signal }),
    enabled,
  });
}

/** The sales that belong to a period (a report's rows): recorded in it, or with money confirmed or reversed in it. */
export function usePeriodSales(range: { from: string; to: string }, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("sales-period", identity.id), range.from, range.to],
    queryFn: ({ signal }) => repositories.sales.listPeriod(range, { signal }),
    enabled,
  });
}

/** Sales cards (Confirmed, Pending, Overall, period value) computed on the server for one scope and period. */
export function useSalesSummary(query: { from: string; to: string; scope?: ListPageQuery["scope"] }, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("sales-summary", identity.id), query],
    queryFn: ({ signal }) => repositories.summaries.sales(query, { signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Receipts cards: the waiting queue and a period's verified and adjusted money, computed on the server. */
export function useReceiptsSummary(range: { from: string; to: string }, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    // Only the two dates: a report's range object also carries its date fields (React elements), which must never reach a query key.
    queryKey: [...queryKeys.business.list("receipts-summary", identity.id), range.from, range.to],
    queryFn: ({ signal }) => repositories.summaries.receipts({ from: range.from, to: range.to }, { signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One page of the Payment Status list (finalized contracts with their collection state). */
export function useCollectionsPage(query: ListPageQuery, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("collections-page", identity.id), query],
    queryFn: ({ signal }) => repositories.summaries.collections(query, { signal }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** The notes of one contract, read only while its details are open. */
export function useFollowUps(contractId: string | null) {
  return useBusinessQuery(`follow-ups:${contractId}`, (r, signal) => r.summaries.followUps(contractId!, { signal }), contractId !== null);
}
export function useRecordFollowUp() {
  return useBusinessMutation((r, input: FollowUpInput & { contractId: string }) => {
    const { contractId, ...note } = input;
    return r.summaries.recordFollowUp(contractId, note);
  });
}
/** Every Payment Status row of the filter on screen, read when a download is prepared. */
export function useCollectionsFile() {
  const repositories = useRepositories();
  return useMutation({ mutationFn: (query: { q?: string; status?: string }) => repositories.summaries.collectionsAll(query) });
}

/** One payment by id, fresh after any business change (the details panel of a receipt). */
export function usePayment(paymentId: string | null) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("payment", identity.id), paymentId],
    queryFn: ({ signal }) => repositories.payments.getById(paymentId!, { signal }),
    enabled: Boolean(paymentId),
  });
}

/** One page of sales, searched, filtered and scoped by the server (IR-4B0E). */
export function useSalesPage(query: ListPageQuery, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("sales-page", identity.id), query],
    queryFn: ({ signal }) => repositories.sales.listPage(query, { signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One page of payments: any status, `waiting` (the Finance queue) or `exceptions`; filter by contract or by who submitted. */
export function usePaymentsPage(query: ListPageQuery, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("payments-page", identity.id), query],
    queryFn: ({ signal }) => repositories.payments.listPage(query, { signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

// Sales
export function useSales() {
  return useBusinessQuery("sales", (r, signal) => r.sales.list({ signal }));
}
export function useCorrectVipCommission() {
  return useBusinessMutation((r, { id, ...input }: import("@/data/contracts/sale-repository").VipCommissionCorrection & { id: string }) => r.sales.correctCommission(id, input));
}
export function useMarkSaleDefaulted() {
  return useBusinessMutation((r, input: { id: string; reason: string }) => r.sales.markDefaulted(input.id, input.reason));
}
export function useClosedMonths() {
  return useBusinessQuery("closed-months", (r, signal) => r.sales.listClosedMonths({ signal }));
}
export function useCloseMonth() {
  return useBusinessMutation((r, month: string) => r.sales.closeMonth(month));
}

// Payments
export function usePayments() {
  return useBusinessQuery("payments", (r, signal) => r.payments.list({ signal }));
}
export function useSubmitPayment() {
  return useBusinessMutation((r, input: SubmitPaymentInput) => r.payments.submit(input));
}
export function useUnmatchedReceipts() {
  return useBusinessQuery("unmatched-receipts", (r, signal) => r.payments.listUnmatched({ signal }));
}
export function useSubmitUnmatchedReceipt() {
  return useBusinessMutation((r, input: SubmitUnmatchedReceiptInput) => r.payments.submitUnmatched(input));
}
export type PaymentAction =
  | { id: string; action: "verify"; exceptionReason?: string }
  | { id: string; action: "reject" | "return"; reason: string }
  | { id: string; action: "adjust"; kind: "reversal" | "refund"; amountCentavos: number; reason: string }
  | { id: string; action: "resubmit"; input: Partial<Omit<SubmitPaymentInput, "contractId">> }
  | { id: string; action: "matchUnmatched"; input: MatchUnmatchedReceiptInput }
  | { id: string; action: "rejectUnmatched"; reason: string };
export function usePaymentAction() {
  return useBusinessMutation<PaymentAction, PaymentView | UnmatchedReceiptView>((r, v: PaymentAction) => {
    switch (v.action) {
      case "verify": return r.payments.verify(v.id, { exceptionReason: v.exceptionReason });
      case "reject": return r.payments.reject(v.id, v.reason);
      case "return": return r.payments.returnForCorrection(v.id, v.reason);
      case "adjust": return r.payments.adjust(v.id, { kind: v.kind, amountCentavos: v.amountCentavos, reason: v.reason });
      case "resubmit": return r.payments.resubmit(v.id, v.input);
      case "matchUnmatched": return r.payments.matchUnmatched(v.id, v.input);
      case "rejectUnmatched": return r.payments.rejectUnmatched(v.id, v.reason);
    }
  });
}

// Memberships
export function useMemberships({ enabled = true } = {}) {
  return useBusinessQuery("memberships", (r, signal) => r.memberships.list({ signal }), enabled);
}
/** Staff Customer Search (UI21): runs only from the minimum search length. */
export function useCustomerLookup(term: string) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  const trimmed = term.trim();
  return useQuery({
    queryKey: [...queryKeys.business.list("customer-lookup", identity.id), trimmed.toLowerCase()],
    queryFn: ({ signal }) => repositories.memberships.lookupActiveVip(trimmed, { signal }),
    enabled: trimmed.length >= CUSTOMER_LOOKUP_MIN_LENGTH,
  });
}
/** Finds a card from its QR code. Nothing is cached: the code and the card can change at any time. */
export function useCardScan() {
  const repositories = useRepositories();
  return useMutation({ mutationFn: (code: string) => repositories.memberships.scanCard(code) });
}
export function useActivateMembership() {
  return useBusinessMutation((r, id: string) => r.memberships.activate(id));
}
export function useRecordCardClaim() {
  return useBusinessMutation((r, input: { id: string; claim: CardClaimInput }) => r.memberships.recordCardClaim(input.id, input.claim));
}
export function useServiceCard() {
  return useBusinessMutation((r, input: { id: string; service: CardServiceInput }) => r.memberships.serviceCard(input.id, input.service));
}
/**
 * A new member app code. The result holds the code, so it is never kept after use (`gcTime: 0`, then `issue.reset()`).
 * The caller runs `refresh` once the code is off the screen.
 */
export function useIssueAppCode(secondHolder = false) {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const issue = useMutation({
    mutationFn: (id: string) => (secondHolder ? repositories.memberships.issueFamilyCode(id, { idChecked: true }) : repositories.memberships.issueAppCode(id, { idChecked: true })),
    gcTime: 0,
  });
  return { issue, refresh: () => invalidateBusiness(queryClient) };
}

/** Ends the member app access of the second cardholder of a card. */
export function useStopFamily() {
  return useBusinessMutation((r, { id, reason }: { id: string; reason: string }) => r.memberships.stopFamilyAccess(id, { reason }));
}

// Commissions
export function useCommissions(enabled = true) {
  return useBusinessQuery("commissions", (r, signal) => r.commissions.list({ signal }), enabled);
}

/** Payout proof for one commission's open detail panel; the lists never include the bytes. */
export function useCommissionPayoutEvidence(commissionId: string | null) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("commission-evidence", identity.id), commissionId],
    queryFn: ({ signal }) => repositories.commissions.payoutEvidence(commissionId!, { signal }),
    enabled: Boolean(commissionId),
    staleTime: 5 * 60_000,
  });
}
function useCommissionQuery<T>(namespace: string, enabled: boolean, load: (r: Repositories, signal: AbortSignal) => Promise<T>) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: queryKeys.business.list(namespace, identity.id),
    queryFn: ({ signal }) => load(repositories, signal),
    enabled,
  });
}

export function useCommissionRates(enabled: boolean) {
  return useCommissionQuery("commission-rates", enabled, (r, signal) => r.commissions.rateDirectory({ signal }));
}

export function useSaveCommissionRate() {
  return useBusinessMutation((r, input: CommissionRateSetting & { reason?: string }) => r.commissions.setRate(input));
}

export function useRemoveCommissionRate() {
  return useBusinessMutation((r, input: Pick<CommissionRateSetting, "memberId" | "product" | "role"> & { reason?: string }) => r.commissions.removeRate(input));
}

export function useCreateRatePeriod() {
  return useBusinessMutation((r, input: CommissionRatePeriodCreateInput) => r.commissions.createRatePeriod(input));
}

export function useEditRatePeriod() {
  return useBusinessMutation((r, input: { id: string; period: CommissionRatePeriodEditInput }) => r.commissions.editRatePeriod(input.id, input.period));
}

export function useEditRatePair() {
  return useBusinessMutation((r, input: CommissionRatePairEditInput) => r.commissions.editRatePair(input));
}

export function useRemoveRatePair() {
  return useBusinessMutation((r, input: CommissionRatePairRemoveInput) => r.commissions.removeRatePair(input));
}

export function useRemoveRatePeriod() {
  return useBusinessMutation((r, input: { id: string; version: number; reason?: string }) => r.commissions.removeRatePeriod(input.id, { version: input.version, reason: input.reason }));
}

export function useCommissionPayoutLists(enabled: boolean) {
  return useCommissionQuery("commission-payout-lists", enabled, (r, signal) => r.commissions.payoutLists({ signal }));
}

export function useCommissionPayoutListAction() {
  return useBusinessMutation((r, input: { kind: "prepare"; month: string } | { kind: "approve"; id: string }) => (
    input.kind === "prepare" ? r.commissions.preparePayoutList(input.month) : r.commissions.approvePayoutList(input.id)
  ));
}

export function useCommissionClawbacks(enabled: boolean) {
  return useCommissionQuery("commission-clawbacks", enabled, (r, signal) => r.commissions.clawbacks({ signal }));
}

export function useCommissionClawbackAction() {
  return useBusinessMutation((r, input: { kind: "collect"; id: string; amountCentavos: number; reference: string } | { kind: "writeOff" | "refundUndo"; id: string; reason: string } | { kind: "refundPaid"; id: string; date: string; method: string; reference: string }) => (
    input.kind === "collect" ? r.commissions.recordRecovery(input.id, { amountCentavos: input.amountCentavos, reference: input.reference })
      : input.kind === "refundPaid" ? r.commissions.recordRefundPaid(input.id, { date: input.date, method: input.method, reference: input.reference })
        : input.kind === "refundUndo" ? r.commissions.undoRefundPaid(input.id, input.reason)
          : r.commissions.writeOff(input.id, input.reason)
  ));
}

export function useSetClawbackAddendum() {
  return useBusinessMutation((r, input: { memberId: string; signedDate: string | null }) => r.commissions.setClawbackAddendum(input.memberId, input.signedDate));
}

export function useSetContractStartDate() {
  return useBusinessMutation((r, input: { memberId: string; startDate: string | null }) => r.commissions.setContractStartDate(input.memberId, input.startDate));
}

export function useAllowanceReviews(enabled: boolean) {
  return useCommissionQuery("allowance-reviews", enabled, (r, signal) => r.commissions.allowanceReviews({ signal }));
}

export function useSaveAllowanceReview() {
  return useBusinessMutation((r, input: AllowanceReviewInput) => r.commissions.saveAllowanceReview(input));
}

/** Month figures per IST leader assembled from the month's business data (doc 08 section 15; F8.6). Read-only. */
export function useAssembledAllowanceInputs(month: string, enabled: boolean) {
  return useCommissionQuery(`allowance-assembly:${month}`, enabled && month.trim().length > 0, (r, signal) => r.commissions.assembleAllowanceInputs(month, { signal }));
}
export type CommissionAction =
  | { id: string; action: "adjust"; percentBp: number; reason: string }
  | { id: string; action: "hold"; decision: "keep" | "cancel" | "restore"; reason: string }
  | { id: string; action: "cancel"; reason: string }
  | { id: string; action: "payout"; reference: string; method: string | null; payoutDate: string; evidenceFileName?: string; evidenceDataUrl?: string }
  | { id: string; action: "void"; reason: string }
  | { id: string; action: "confirm" };
export function useCommissionAction() {
  return useBusinessMutation((r, v: CommissionAction) => {
    switch (v.action) {
      case "adjust": return r.commissions.adjust(v.id, v.percentBp, v.reason);
      case "hold": return r.commissions.resolveHold(v.id, v.decision, v.reason);
      case "cancel": return r.commissions.cancel(v.id, v.reason);
      case "payout": return r.commissions.recordPayout(v.id, v);
      case "void": return r.commissions.voidPayout(v.id, v.reason);
      case "confirm": return r.commissions.confirmPayout(v.id);
    }
  });
}

/** Pays one released commission at once, outside the month-end list (doc 08 amendment 2026-12-08). */
export function usePayCommissionEarly() {
  return useBusinessMutation((r, v: { id: string; reference: string; method: string; payoutDate: string; reason: string; evidenceFileName?: string; evidenceDataUrl?: string }) =>
    r.commissions.payEarly(v.id, { reference: v.reference, method: v.method, payoutDate: v.payoutDate, reason: v.reason, evidenceFileName: v.evidenceFileName, evidenceDataUrl: v.evidenceDataUrl }));
}

// Stay points
export function useStayPoints() {
  return useBusinessQuery("stay-points", (r, signal) => r.stayPoints.list({ signal }));
}
export function useStayPointsVenues(enabled: boolean) {
  return useBusinessQuery("stay-points-venues", (r, signal) => r.stayPoints.venues({ signal }), enabled);
}
export function useMemberReceipts(enabled = true) {
  return useBusinessQuery("member-receipts", (r, signal) => r.stayPoints.memberReceipts({ signal }), enabled);
}
export function useCardInfo(membershipId: string) {
  return useBusinessQuery(`card-info-${membershipId}`, (r, signal) => r.memberships.cardInfo(membershipId, { signal }));
}
export function useCardAction() {
  return useBusinessMutation((r, v: { id: string; input: CardAction }) => r.memberships.cardAction(v.id, v.input));
}
export function usePosStatus() {
  return useBusinessQuery("pos-list", (r, signal) => r.memberships.posStatus({ signal }));
}
export function useExportPosList() {
  return useBusinessMutation((r) => r.memberships.exportPosList());
}
export function useVipRequests() {
  return useBusinessQuery("vip-requests", (r, signal) => r.memberships.vipRequests({ signal }));
}
export function useVipRequestAction() {
  return useBusinessMutation((r, input: VipRequestAction) => r.memberships.vipRequestAction(input));
}
export function useUploadNotice() {
  return useBusinessMutation((r, input: { file: File }) => r.memberships.uploadNotice(input));
}
export function usePosUpload() {
  return useBusinessMutation((r, input: PosUploadInput) => r.stayPoints.uploadPos(input));
}
export function useVipArea(area: VipArea) {
  return useBusinessQuery(`vip-${area}`, (r, signal) => r.memberships.vipArea(area, { signal }));
}
export function useVipAct(area: VipArea) {
  return useBusinessMutation((r, input: VipActionInput) => r.memberships.vipAct(area, input));
}
export function useOldRecords() {
  return useBusinessQuery("old-records", (r, signal) => r.oldRecords.overview({ signal }));
}
export function useOldBatch(id: string) {
  return useBusinessQuery(`old-batch-${id}`, (r, signal) => r.oldRecords.batch(id, { signal }));
}
export function useOldAction() {
  return useBusinessMutation((r, input: OldRecordsAction) => r.oldRecords.act(input));
}
export function useLatePayments() {
  return useBusinessQuery("late-payments", (r, signal) => r.stayPoints.latePayments({ signal }));
}
export function useLatePaymentAction() {
  return useBusinessMutation((r, input: LatePaymentAction) => r.stayPoints.lateAction(input));
}
export function useBookings(enabled = true) {
  return useBusinessQuery("bookings", (r, signal) => r.bookings.list({ signal }), enabled);
}
export function useBookingMembers() {
  return useBusinessQuery("booking-members", (r, signal) => r.bookings.members({ signal }));
}
export function useBookingMemberPlan(membershipId: string | undefined) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("booking-member", identity.id), membershipId],
    queryFn: ({ signal }) => repositories.bookings.memberPlan(membershipId!, { signal }),
    enabled: Boolean(membershipId),
  });
}
export function useBookingAction() {
  return useBusinessMutation((r, input: BookingAction) => r.bookings.act(input));
}
export function useBookingSetupAction() {
  return useBusinessMutation((r, input: BookingSetupAction) => r.bookings.changeSetup(input));
}
export function useStayPointsAction() {
  return useBusinessMutation((r, input: StayPointsAction) => r.stayPoints.act(input));
}

/** Whether the active identity holds an operation grant (presentation only; repositories enforce it). */
export function useOperation(operation: AdminOperation): boolean {
  return useAccessSnapshot().operations.has(operation);
}

// Month-end payouts in bulk
export type BulkCommissionPayout =
  | { kind: "payout"; ids: string[]; reference: string; method: string | null; payoutDate: string; evidenceFileName?: string; evidenceDataUrl?: string }
  | { kind: "confirm"; ids: string[] };
export type BulkCommissionResult = { done: number; failed: { id: string; reason: string }[] };

/**
 * Records or confirms each commission's payout one by one through the same repository
 * call as a single payout, so each keeps its own checks, duplicate guard and audit entry
 * (doc 08 §11.3, §11.6, §11.7). A failure skips that commission and is reported.
 */
export async function runBulkCommissionPayout(r: Pick<Repositories, "commissions">, input: BulkCommissionPayout): Promise<BulkCommissionResult> {
  const result: BulkCommissionResult = { done: 0, failed: [] };
  for (const id of input.ids) {
    try {
      if (input.kind === "payout") {
        // Send only the payout fields: the server rejects the bulk wrapper's `kind` and `ids`.
        const { reference, method, payoutDate, evidenceFileName, evidenceDataUrl } = input;
        await r.commissions.recordPayout(id, { reference, method, payoutDate, evidenceFileName, evidenceDataUrl });
      } else await r.commissions.confirmPayout(id);
      result.done += 1;
    } catch (error) {
      result.failed.push({ id, reason: error instanceof Error ? error.message : "Request failed." });
    }
  }
  return result;
}

export function useBulkCommissionPayout() {
  return useBusinessMutation(runBulkCommissionPayout);
}
