import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { ListPageQuery, ListPageResult } from "@/data/contracts/list-page";
import type { Contract, ContractCancellationGround } from "@/modules/contracts/types";
import type { Sale } from "@/modules/sales/types";
import type { CommissionRole } from "@/modules/commissions/types";

export type SignedAgreementFileView = {
  fileId: string;
  fileName: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  uploadedByName: string;
  version: number;
  reason: string | null;
  /** Authenticated API address for this stored version. */
  url: string;
};

/** Contract plus joined display values, so roles without customer access never need the customer record. */
export type ContractView = Contract & {
  customerName: string;
  sellerName: string | null;
  sale: Pick<Sale, "id" | "status" | "confirmedDate"> | null;
  /** Reasons finalization is currently held; empty when the contract can be finalized. */
  holds: string[];
  missingCommissionRates: { role: CommissionRole; memberName: string | null }[];
  /** Stored signed Reservation Agreement PDFs in upload order. */
  signedAgreementFiles?: SignedAgreementFileView[];
  /** Since when the signed agreement is missing; null when it is recorded or not expected. */
  agreementWaitingSince?: string | null;
  /** Detail endpoint only: why the Grant cannot print, or what to check first, because of the citizenship on record. */
  grantCitizenship?: { block: boolean; text: string } | null;
  /** Detail endpoint only: who asked for the cancellation; null when that account no longer exists. */
  cancellationRequesterName?: string | null;
  /** Detail endpoint only; the paged list returns the same facts in `rowFlags`. */
  actionFlags?: ContractRowFlags;
};

export type ContractRowFlags = {
  hasVerifiedMoney: boolean;
  membershipActive: boolean;
  hasCard: boolean;
  saleUnapproved: boolean;
  saleDefaultEligible: boolean;
};

export type ContractPage = ListPageResult<ContractView> & { rowFlags?: Record<string, ContractRowFlags> };

export type ApproveDealResult = {
  customerApproved: boolean;
  saleApproved: boolean;
  vipNumberIssued: boolean;
  nonStandardApproved: boolean;
};

export type PrepareContractInput = {
  customerId: string;
  /** A stable request ID for an explicitly separate purchase. Retrying it reopens the same contract. */
  newPurchaseRequestId?: string;
  schemeId: string;
  productCode?: Sale["productCode"];
  classification?: Contract["classification"];
  sellerMemberId?: string;
  referrerMemberId?: string | null;
  /** Reservation date (YYYY-MM-DD, Asia/Manila) that due dates derive from; defaults to the preparation date. */
  reservationDate?: string;
  /** Optional due dates per schedule sequence (YYYY-MM-DD); they override the derived dates. */
  dueDates?: Record<number, string>;
  customerAccepted: boolean;
  /** Required for a Non-Standard (N) contract and refused for Standard (doc 05 §10.2). */
  nonStandardTerms?: NonStandardTermsInput;
};

/** Non-Standard price, number of monthly payments and reason (doc 05 §10.2). */
export type NonStandardTermsInput = { priceCentavos: number; months: number; justification: string };

export type UpdateContractInput = {
  dueDates?: Record<number, string>;
  customerAccepted?: boolean;
  /** New Non-Standard terms; allowed only while Draft or Returned, and they clear both approvals. */
  nonStandardTerms?: NonStandardTermsInput;
};

export type ProposeTermsAmendmentInput = { priceCentavos: number; schemeId: string; reason: string; signedReference?: string; months?: number; dueDates?: Record<number, string>; productCode?: string };

/** Request a card level change after the VIP Number exists (doc 06 §9.3). */
export type TierChangeInput = {
  productCode: string;
  schemeId: string;
  /** Optional: the server issues AM-YYYY-NNNN when it is left out (owner decision, 2026-12-14). */
  signedReference?: string;
  reason: string;
  priceCentavos?: number;
  months?: number;
  sellerMemberId?: string;
  referrerMemberId?: string | null;
};

export interface ContractRepository {
  list(options?: MockAsyncOptions): Promise<ContractView[]>;
  listPage(query: ListPageQuery, options?: MockAsyncOptions): Promise<ContractPage>;
  getById(id: string, options?: MockAsyncOptions): Promise<ContractView | null>;
  prepare(input: PrepareContractInput, options?: MockAsyncOptions): Promise<ContractView>;
  /** Edits a Draft or Returned contract. */
  update(id: string, input: UpdateContractInput, options?: MockAsyncOptions): Promise<ContractView>;
  proposeTermsAmendment(id: string, input: ProposeTermsAmendmentInput, options?: MockAsyncOptions): Promise<ContractView>;
  approveTermsAmendment(id: string, reference?: string): Promise<ContractView>;
  confirmTermsAmendment(id: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Request a card level change after the VIP Number exists; the Administrator approves and Finance confirms. */
  requestTierChange(id: string, input: TierChangeInput, options?: MockAsyncOptions): Promise<ContractView>;
  approveTierChange(id: string, reference?: string): Promise<ContractView>;
  returnLevelChange(id: string, reason: string): Promise<ContractView>;
  confirmTierChange(id: string, options?: MockAsyncOptions): Promise<ContractView>;
  submit(id: string, options?: MockAsyncOptions): Promise<ContractView>;
  returnForCorrection(id: string, reason: string, options?: MockAsyncOptions): Promise<ContractView>;
  finalize(id: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Direct cancellation; refused once the contract has verified payments or a Confirmed sale. */
  cancel(id: string, reason: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Admin requests a cancellation with forfeiture on a Reservation Agreement ground (OD-2). */
  requestCancellation(id: string, ground: ContractCancellationGround, reason: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Finance (not the requester) confirms or declines a requested cancellation (OD-2). */
  decideCancellation(id: string, decision: "confirm" | "decline", reason: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Records the signed Reservation Agreement date with its required signed PDF. */
  recordSignedAgreement(id: string, input: { file: File }): Promise<ContractView>;
  /** Attaches the missing signed PDF for a contract recorded before file storage was required. */
  attachSignedAgreement(id: string, input: { file: File }): Promise<ContractView>;
  /** Replaces the signed PDF, keeping every earlier version, with a required reason. */
  replaceSignedAgreement(id: string, input: { file: File; reason: string }): Promise<ContractView>;
  /** One server-side Approve Deal action; the rate and cancellation checks run before any write. */
  approveDeal(id: string, approvalReference?: string, options?: MockAsyncOptions): Promise<ApproveDealResult>;
  /** Super Admin records the written approval of a Move arrangement (owner decision 2026-11-09). */
  approveArrangement(id: string, approvalReference: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Step 1 of doc 05 §10.2: the Administrator or Super Administrator approves Non-Standard terms with the signed-approval reference. */
  approveNonStandard(id: string, approvalReference: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Step 2 of doc 05 §10.2: Finance confirms the Non-Standard price and payments. */
  confirmNonStandard(id: string, options?: MockAsyncOptions): Promise<ContractView>;
  /** Auditable recode of the Card ID payment segment for pre-resolution Move contracts; new contracts snapshot it at prepare. */
  resolvePaymentCode(id: string, approvalReference: string, options?: MockAsyncOptions): Promise<ContractView>;
}
