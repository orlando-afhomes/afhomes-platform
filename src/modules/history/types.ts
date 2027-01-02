import type { PaymentPurpose } from "@/modules/finance/types";
import type { Designation } from "@/modules/organization/types";
import type { HistoryBatchStatus } from "./batch";

/** What one batch holds: sellers with their AA Numbers, or VIP sales with their receipts. */
export type OldKind = "accreditation" | "sale";

export type OldPerson = { firstName: string; middleName: string; lastName: string; suffix: string; mobile: string; email: string; birthDate: string };

/** What staff answered: ids of look-alikes that are another person, and the questions they ticked. */
type Answers = { different: string[]; confirmed: string[] };

/** A reference to another record of the same batch instead of a saved one. */
export const rowRef = (rowId: string) => `row:${rowId}`;
export const rowOf = (reference: string): string | null => (reference.startsWith("row:") ? reference.slice(4) : null);

export type OldSeller = Answers & {
  /** An existing person without accreditation ("Same person"); empty for a new one. */
  memberId: string;
  person: OldPerson;
  designation: Designation | "";
  /** A member id, or another record of this batch. Empty for a Sales Vice Director. */
  parentId: string;
  teamName: string;
  aaNumber: string;
  startDate: string;
  validUntil: string;
  previous: { number: string; date: string; replacedOn: string }[];
  endedOn: string;
  endReason: string;
};

/** Saved when the paper does not say how the money was paid. Never offered for a new receipt. */
export const METHOD_UNKNOWN = "Not On Record";

export type OldReceipt = { number: string; noNumber: boolean; date: string; amountCentavos: number; method: string; purpose: PaymentPurpose };
export type OldGift = { weekday: number; weekend: number } | null;

export type OldSale = Answers & {
  /** A saved customer, another record of this batch, or empty for a new customer. */
  customerId: string;
  person: OldPerson;
  customerNumber: string;
  vipNumber: string;
  contractDate: string;
  productCode: string;
  schemeId: string;
  classification: "S" | "N";
  priceCentavos: number;
  reservationCentavos: number;
  downCentavos: number;
  /** Number of monthly payments; 0 for a cash sale. */
  months: number;
  /** Contract due dates by payment line; empty unless staff type them. */
  dueDates: Record<string, string>;
  validityYears: number;
  raNumber: string;
  sellerId: string;
  referrerId: string;
  receipts: OldReceipt[];
  /** Why some receipts have no number. */
  receiptNote: string;
  card: "none" | "pending" | "active";
  activationDate: string;
  claimDate: string;
  endDate: string;
  /** First use of the card (PAD), when known. */
  padDate: string;
  padStay: boolean;
  /** Points left of each gift year that was given; null when not given or not on record. */
  gifts: OldGift[];
};

export type OldInput = OldSeller | OldSale;
export type OldRow = { id: string; input: OldInput };
export const isOldSale = (input: OldInput): input is OldSale => "vipNumber" in input;

export type OldMatch = { id: string; name: string; number: string; fields: string[]; answered: boolean };
export type OldAsk = { key: string; text: string; answer: string; confirmed: boolean };
export type OldCheck = { errors: string[]; warnings: string[]; matches: OldMatch[]; asks: OldAsk[] };

export type OldTotals = { rows: number; receipts: number; priceCentavos: number; paidCentavos: number; withoutNumber: number; months: { month: string; centavos: number }[] };
export type OldOfficial = { rows: number; receipts: number; priceCentavos: number; paidCentavos: number; source: string };

export type OldBatchSummary = { id: string; title: string; kind: OldKind; status: HistoryBatchStatus; rows: number; saved: number; enteredBy: string; enteredOn: string };

export type OldRowView = {
  id: string;
  number: string;
  name: string;
  date: string;
  priceCentavos: number;
  paidCentavos: number;
  savedRecordId: string | null;
  lastError: string | null;
  /** What was typed. After saving, the real records hold it and this is null. */
  input: OldInput | null;
  check: OldCheck | null;
};

export type OldBatchView = OldBatchSummary & {
  version: number;
  decisionReason: string | null;
  official: OldOfficial | null;
  differenceNote: string;
  totals: OldTotals;
  rowsView: OldRowView[];
  /** What this person may do now. */
  can: { edit: boolean; decide: boolean; ownBatch: boolean; save: boolean };
};

/** One old sale the company must decide about; the system makes no commission for it. */
export type OldDecision = { rowId: string; stage: string; name: string; vipNumber: string; contractId: string; text: string };

export type OldRecordsOverview = {
  enabled: boolean;
  canEnter: boolean;
  canDecide: boolean;
  batches: OldBatchSummary[];
  decisions: OldDecision[];
};

export type PaperNumberLine = { number: string; state: "new" | "kept" | "used" | "shared" | "wrong"; text: string };

export type OldRecordsAction =
  | { action: "create-batch"; title: string; kind: OldKind }
  | { action: "save-row"; batchId: string; version: number; rowId: string | null; input: OldInput }
  | { action: "remove-row"; batchId: string; version: number; rowId: string }
  | { action: "remove-batch"; batchId: string; version: number }
  | { action: "save-official"; batchId: string; version: number; official: OldOfficial; note: string }
  | { action: "submit"; batchId: string; version: number }
  | { action: "decide"; batchId: string; version: number; decision: "approve" | "return" | "reject"; reason: string }
  | { action: "save-remaining"; batchId: string }
  | { action: "move-failed"; batchId: string; version: number }
  | { action: "check-numbers"; type: "AA" | "VIP"; numbers: string[] }
  | { action: "keep-numbers"; type: "AA" | "VIP"; numbers: string[]; note: string; confirmed: boolean }
  | { action: "handled"; rowId: string; stage: string; note: string };

export type OldRecordsResult = {
  batchId?: string;
  rowId?: string;
  saved?: number;
  failed?: number;
  remaining?: number;
  lines?: PaperNumberLine[];
  /** A question to tick before the numbers are kept. */
  ask?: string;
};
