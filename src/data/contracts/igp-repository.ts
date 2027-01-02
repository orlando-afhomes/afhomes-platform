import type { PaymentMethod } from "@/modules/finance/types";
import type { CommissionRole, CommissionStage, CommissionStatus } from "@/modules/commissions/types";
import type { IgpCommissionDue } from "@/modules/igp/commissions";
import type { IgpBuyerMembership, IgpDocumentKey, IgpGrantTierRule, IgpIntake, IgpReceipt, IgpSale, JadAccreditation } from "@/modules/igp/types";
import type { Designation } from "@/modules/organization/types";
import type { MockAsyncOptions } from "./async-options";
import type { SubmitPaymentInput } from "./payment-repository";

export type IgpSaleView = IgpSale & {
  buyerName: string; referrerName: string | null; collectedCentavos: number; defaultReviewDue: boolean;
  /** The sale's receipts, kept in its details until a receipt table exists. */
  receipts: IgpReceipt[];
  /** Seller commission of this number. Only for people who may approve or see all commissions. */
  commission?: IgpSaleCommission;
};
export type IgpSaleCommission = {
  rows: Array<{ id: string; role: CommissionRole; recipientName: string; stage: CommissionStage; amountCentavos: number; status: CommissionStatus; releaseDate: string | null }>;
  /** Reached but not created yet. Filled only for a person who may create them. */
  due: Array<Omit<IgpCommissionDue, "memberId"> & { recipientName: string }>;
  /** Why a commission that is due cannot be created. */
  problem: string | null;
};
export type IgpRegister = {
  sales: IgpSaleView[];
  buyers: Array<{ value: string; label: string }>;
  sellers: Array<{ value: string; label: string; designation: Designation; branchId: string }>;
  accreditations: JadAccreditation[];
  thresholdBp: number;
  grantTierRules: IgpGrantTierRule[];
  /** IGP buyer memberships, created when each Formal VIP Grant is first signed. No Stay Points, no VIP Numbers. */
  buyerMemberships: IgpBuyerMembership[];
};

/** The project, unit and owner names are copied from the catalog when the sale is saved. */
type CatalogCopy = "project" | "unit" | "propertyOwner";
export type RecordIgpSale = Omit<IgpIntake, CatalogCopy | "referralReference"> & { payment: Omit<SubmitPaymentInput, "contractId" | "purpose"> };
export type ReissueIgpSale = Pick<IgpIntake, "projectId" | "unitId" | "priceCentavos" | "scheme" | "termMonths" | "clauses" | "date"> & { reason: string };
export type CorrectIgpSale = Pick<IgpIntake, "priceCentavos" | "referrerMemberId" | "referralDate"> & { reason: string };
/** A later IGP receipt: down payment, installment or full payment (docs 07, 14 §7). */
export type SubmitIgpReceipt = {
  saleId: string;
  purpose: "down_payment" | "installment" | "full";
  amountCentavos: number;
  method: PaymentMethod;
  paidDate: string;
  documentNo?: string | null;
};

export type IgpAction =
  | { type: "record"; input: RecordIgpSale }
  | ({ type: "submitReceipt" } & SubmitIgpReceipt)
  | { type: "verifyReceipt"; saleId: string; receiptId: string }
  | { type: "rejectReceipt"; saleId: string; receiptId: string; reason: string }
  | { type: "accredit"; memberId: string; number: string; approvedDate: string }
  | { type: "threshold"; basisPoints: number; reason: string }
  | { type: "grantTierRules"; rules: IgpGrantTierRule[]; reason: string }
  | { type: "approve"; id: string }
  | { type: "default"; id: string; reason: string }
  | { type: "cancel"; id: string; refundCentavos: number; refundDate: string | null; reason: string }
  | { type: "reissue"; id: string; input: ReissueIgpSale }
  | { type: "correct"; id: string; input: CorrectIgpSale }
  | { type: "createCommissions"; id: string; reason: string }
  | { type: "document"; id: string; key: IgpDocumentKey; signedDate: string; signers: string };

export interface IgpRepository {
  list(options?: MockAsyncOptions): Promise<IgpRegister>;
  act(action: IgpAction, options?: MockAsyncOptions): Promise<IgpSale | null>;
}
