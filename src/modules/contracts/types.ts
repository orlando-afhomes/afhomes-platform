import type { ContractClassification } from "@/modules/customers/types";
import type { PaymentPurpose } from "@/modules/finance/types";
import type { VipTierCode } from "@/modules/vip/types";

export type ContractStatus = "draft" | "submitted" | "under_review" | "returned" | "finalized" | "cancelled";

export type ScheduleItem = {
  seq: number;
  label: string;
  purpose: PaymentPurpose;
  amountCentavos: number;
  /** Due dates come from the contract Annex A; null until entered. */
  dueDate: string | null;
};

export type GenealogyEntry = { memberId: string; displayName: string; designation: string };

export type BenefitsSnapshot = {
  vipDiscountPercent: number;
  earningCycles: number;
  lifetimePoints: number;
  pointsPerCycle: number;
  weekdayPointsPerCycle: number;
  weekendPointsPerCycle: number;
  minSpendPerCycleCentavos: number;
  supplementaryHolders: number;
};

export type ContractEvent = { at: string; actorId: string; event: string; note: string | null };

export type ContractTermsAmendment = {
  status: "pending_admin" | "pending_finance" | "confirmed" | "returned";
  approvalReference?: string;
  returnReason?: string;
  previousPriceCentavos: number;
  priceCentavos: number;
  schemeId: string;
  schemeLabel: string;
  paymentCode: string | null;
  schedule: ScheduleItem[];
  requiredInitialCentavos: number | null;
  reason: string;
  signedReference: string | null;
  proposedBy: string;
  proposedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  financeReviewRequired?: boolean;
  financeReviewNote?: string | null;
  /** Card level change through the amendment workflow, allowed only while no VIP Number exists (doc 05 §13 item 7). */
  previousProductCode?: VipTierCode;
  standardPriceCentavos?: number;
  standardInstallments?: number;
  productCode?: VipTierCode;
  productConfigVersion?: number;
  validityYears?: number;
  benefits?: BenefitsSnapshot;
};

/**
 * A card level change after a VIP Number exists (doc 06 §9.3). The replacement
 * contract and sale are created at Finance confirmation; the old sale closes as
 * Upgraded or Downgraded. Stored in the contract's details JSON.
 */
export type TierChangeRequest = {
  status: "pending_admin" | "pending_finance" | "confirmed" | "returned";
  approvalReference?: string;
  returnReason?: string;
  previousProductCode: VipTierCode;
  productCode: VipTierCode;
  productConfigVersion: number;
  priceCentavos: number;
  schemeId: string;
  schemeLabel: string;
  paymentCode: string | null;
  schedule: ScheduleItem[];
  requiredInitialCentavos: number | null;
  benefits: BenefitsSnapshot;
  validityYears: number;
  signedReference: string;
  reason: string;
  sellerMemberId: string | null;
  referrerMemberId: string | null;
  proposedBy: string;
  proposedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  standardPriceCentavos?: number;
  standardInstallments?: number;
  replacementContractId?: string | null;
  financeReviewRequired?: boolean;
  financeReviewNote?: string | null;
};

/**
 * VIP contract (doc 05 section 11). Price, scheme, schedule, validity and
 * benefits are a fixed snapshot taken at preparation; later catalog changes
 * never rewrite a contract (05 section 3.1).
 */
export type Contract = {
  id: string;
  customerId: string;
  newPurchaseRequestId?: string;
  productCode: VipTierCode;
  productConfigVersion: number;
  priceCentavos: number;
  priceStatus: "contract_stated" | "conflict";
  schemeId: string;
  schemeLabel: string;
  schemeStatus: "configured" | "pending_owner_decision";
  paymentCode: string | null;
  classification: ContractClassification;
  validityYears: number;
  benefits: BenefitsSnapshot;
  /** Late payments counted under replaced payment schedules (doc 07, 2026-12-27). */
  lateCarry?: { count: number; days: number; through: string };
  schedule: ScheduleItem[];
  /** Cumulative verified amount that confirms the sale. Interim rule D25. */
  requiredInitialCentavos: number | null;
  /** Reservation Agreement reference entered from the signed form. Format pending D2/D11. */
  raNumber: string | null;
  vipNumber?: string;
  vipNumberIssuedDate?: string;
  vipNumberIssueBlocker?: string;
  signedAgreementRecordedDate?: string;
  sellerMemberId: string | null;
  referrerMemberId?: string | null;
  /** Seller and upline at recording time; later transfers never change it (02, 13 section 4.3). */
  genealogy: GenealogyEntry[];
  status: ContractStatus;
  customerAccepted: boolean;
  preparedBy: string;
  createdAt: string;
  submittedAt: string | null;
  reviewedBy: string | null;
  finalizedAt: string | null;
  returnReason: string | null;
  cancelReason: string | null;
  /** Two-step cancellation with forfeiture (owner decision OD-2); absent or null when none was requested. */
  cancellation?: ContractCancellation | null;
  /**
   * Special arrangement (Move A or Move B), tracked separately from the payment code,
   * which records only the pricing category (owner decision 2026-11-09). Legacy:
   * standard Move A/B need no arrangement since the owner ruling; the field is
   * retained (null for new contracts) for historical contracts only.
   */
  arrangement?: SpecialArrangement | null;
  /** Non-Standard terms and their two approvals (doc 05 §10.2); absent or null for Standard contracts. */
  nonStandard?: NonStandardTerms | null;
  termsAmendment?: ContractTermsAmendment | null;
  /** Card level change after the VIP Number exists (doc 06 §9.3); absent until requested. */
  tierChange?: TierChangeRequest | null;
  /** Set when the sale came from company records before this system: no commission is computed for it. Lives in details JSON. */
  oldRecord?: { batchId: string; rowId: string; percentAtEntryBp: number; paidAtEntryCentavos: number };
  /** The earlier contract this one replaces after a card level change; lives in details JSON. */
  replacesContractId?: string;
  /** The later contract that replaced this one after a card level change; lives in details JSON. */
  replacedByContractId?: string;
  history: ContractEvent[];
};

/**
 * Non-Standard (N) terms (doc 05 §10.2, item 32). The normal price and number of
 * payments are a snapshot of the chosen card level and payment plan. Step 1: the
 * Administrator or Super Administrator approves with the signed-approval
 * reference. Step 2: Finance confirms. A return clears both steps.
 */
export type NonStandardTerms = {
  justification: string;
  standardPriceCentavos: number;
  standardInstallments: number;
  approvedBy: string | null;
  approvedAt: string | null;
  approvalReference: string | null;
  /** The approver also prepared the contract (allowed; the history shows it). */
  selfApproved: boolean;
  confirmedBy: string | null;
  confirmedAt: string | null;
};

/** Written approval of a Move arrangement by Super Admin (deck slide 16; owner decision 2026-11-09). Legacy: retained for historical contracts; new contracts carry no arrangement. */
export type SpecialArrangement = {
  schemeLabel: string;
  status: "pending" | "approved";
  approvedBy: string | null;
  approvedAt: string | null;
  /** Reference to the signed written approval. */
  approvalReference: string | null;
};

/** Grounds from the Reservation Agreement CANCELLATION clause. */
export const CANCELLATION_GROUNDS = ["non_payment", "false_information", "voluntary_withdrawal"] as const;
export type ContractCancellationGround = (typeof CANCELLATION_GROUNDS)[number];
export const CANCELLATION_GROUND_LABELS: Record<ContractCancellationGround, string> = {
  non_payment: "Non-payment within the required period",
  false_information: "False or misleading information",
  voluntary_withdrawal: "Voluntary withdrawal",
};

export type ContractCancellation = {
  ground: ContractCancellationGround;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status: "requested" | "confirmed";
  decidedBy: string | null;
  decidedAt: string | null;
  /** Net verified money retained at confirmation; payments stay Verified and on record. */
  forfeitedCentavos: number | null;
};
