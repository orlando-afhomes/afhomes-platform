import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { AccountRepository } from "@/data/contracts/account-repository";
import type { AccreditationRepository, AaNumberResolution, PublicVerifyOutcome } from "@/data/contracts/accreditation-repository";
import type { DataCleanupRepository } from "@/data/contracts/data-cleanup";
import type { PurgePreview, PurgeRecordView, PurgeSettings } from "@/modules/data-cleanup/types";
import { CustomerImageUploadError, CustomerValidationError, type CustomerPage, type CustomerRepository } from "@/data/contracts/customer-repository";
import type { ApproveDealResult, ContractPage, ContractRepository, ContractView } from "@/data/contracts/contract-repository";
import type { ListPageQuery, ListPageResult } from "@/data/contracts/list-page";
import type { CollectionPage, CollectionRow, DashboardOverview, ReceiptsSummary, SalesSummary, SummaryRepository } from "@/data/contracts/summary-repository";
import type { DepartmentRepository } from "@/data/contracts/department-repository";
import type { ExperienceInput, ExperienceRepository } from "@/data/contracts/experience-repository";
import type { MemberRepository, UplineSummary } from "@/data/contracts/member-repository";
import type { OutletRepository, OutletView } from "@/data/contracts/outlet-repository";
import type { PaymentRepository, PaymentView, SubmitPaymentInput, UnmatchedReceiptView } from "@/data/contracts/payment-repository";
import type { ReferenceEntryView, ReferenceListRepository } from "@/data/contracts/reference-list";
import type { ProductRepository } from "@/data/contracts/product-repository";
import type { TierLevelRepository, TierLevelView } from "@/data/contracts/tier-level";
import type { MembershipRepository, MembershipView, CustomerLookupResult } from "@/data/contracts/membership-repository";
import type { BookingRepository } from "@/data/contracts/booking-repository";
import type { BookingMember, BookingMemberPlan, StaffBookings } from "@/modules/booking/types";
import type { CardScanResult, MemberReceipt } from "@/modules/customer-portal/types";
import type { CardInfo, PosListFile, PosListStatus } from "@/data/contracts/card-service";
import type { LatePaymentRow } from "@/data/contracts/late-payment";
import type { MembershipPoints, StayPointsOverview, StayPointsRepository } from "@/data/contracts/stay-points";
import type { RegistrationRepository, RegistrationCorrectionView } from "@/data/contracts/registration-repository";
import type { ReportRepository } from "@/data/contracts/report-repository";
import type { AuditRepository } from "@/data/contracts/audit-repository";
import type { ReconciliationRepository } from "@/data/contracts/reconciliation-repository";
import type { AuditActorOption, AuditPage } from "@/modules/audit/types";
import type { ReconciliationEntry, SourceTotal } from "@/modules/reconciliation/rules";
import type { MonthSwitchSignOff, MonthSwitchStatus } from "@/modules/reconciliation/switch-signoff";
import type { Repositories } from "@/data/contracts/repositories";
import type { CustomRole, CustomRoleCatalog, CustomRoleRepository, CustomRoleRequestView } from "@/data/contracts/custom-role";
import type { BuiltInRoleAccess, BuiltInRoleAccessList, RoleAccessRepository, RoleAccessRequestView } from "@/data/contracts/role-access";
import type { SaleRepository, SaleView } from "@/data/contracts/sale-repository";
import type { ClosedMonth } from "@/modules/finance/month-close";
import type { StaffRepository } from "@/data/contracts/staff-repository";
import { getCurrentAccreditationRecord } from "@/modules/accreditation/eligibility";
import type { AccreditationRecord, RegistrationApplication } from "@/modules/accreditation/types";
import type { Account, AccountPolicies, AccountStatus } from "@/modules/accounts/types";
import type { AccountRoleChangeResult, RoleApprovalBoard, RoleApprovalView } from "@/modules/accounts/role-approval";
import type { AppCodeResult } from "@/modules/customer-portal/types";
import type { Customer, CustomerDraftInput } from "@/modules/customers/types";
import type { ScanResult } from "@/modules/ocr/types";
import type { Experience } from "@/modules/experiences/types";
import type { IgpCatalogRepository, IgpCatalog, IgpProjectView, IgpUnitView } from "@/data/contracts/igp-catalog";
import type { IgpRegister, IgpRepository } from "@/data/contracts/igp-repository";
import type { CommissionRateDirectory, CommissionRepository, CommissionView } from "@/data/contracts/commission-repository";
import type { CommissionClawback, CommissionPayoutList } from "@/modules/commissions/types";
import type { IgpSale } from "@/modules/igp/types";
import type { Department, OrgMember, StaffMember } from "@/modules/organization/types";
import type { AccreditedSellerResult, ReferralSponsorVerificationResult } from "@/modules/sales-network/types";
import type { SeatVacancy } from "@/modules/sales-network/vacancy";
import type { PaymentScheme, VipProduct } from "@/modules/vip/types";
import type { DuplicateResult } from "@/modules/customers/duplicates";
import type { FollowUp } from "@/modules/finance/follow-up";
import { ApiRequestError, NotConnectedError, apiFetch, fetchAllPages, fetchOrNull } from "./client";

import type { OldRecordsRepository } from "@/data/contracts/old-records";
import type { OldBatchView, OldRecordsOverview, OldRecordsResult } from "@/modules/history/types";
import type { NoticeUploadResult, VipRequestResult, VipRequestsOverview } from "@/data/contracts/vip-requests";
import type { PosUploadResult } from "@/data/contracts/pos-upload";
import { vipAreaPath, type VipActionResult, type VipView } from "@/data/contracts/vip-work";

const signalOf = (options?: MockAsyncOptions) => options?.signal;

/** `from` and `to` of a summary request. */
const rangeQuery = (range: { from: string; to: string }) => new URLSearchParams({ from: range.from, to: range.to }).toString();

/** The query string of one list page; empty search, status and sort are left out. */
function pageQueryString(query: ListPageQuery): string {
  const params = new URLSearchParams({ limit: String(query.limit) });
  if (query.afterId) params.set("after", query.afterId);
  if (query.page !== undefined) params.set("page", String(query.page));
  for (const key of ["q", "status", "sort", "dir", "contractId", "customerId", "submittedBy", "owner", "seller", "scope", "from", "to"] as const) if (query[key]) params.set(key, query[key]);
  return params.toString();
}

/**
 * A repository the real backend only partly serves. Any method that is not implemented rejects with
 * NotConnectedError, so a screen outside the pilot shows its normal error state and never mixes in sample data.
 */
function partial<T extends object>(name: string, implemented: Partial<T>): T {
  return new Proxy(implemented, {
    get(target, property) {
      if (property in target) return (target as Record<string | symbol, unknown>)[property];
      if (typeof property === "symbol" || property === "then") return undefined;
      return () => Promise.reject(new NotConnectedError(`${name}.${property}`));
    },
  }) as T;
}

/** A 422 with field messages is the form's own validation error; anything else keeps the server's safe message. */
async function withFieldErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 422 && error.fields) throw new CustomerValidationError(error.fields);
    throw error;
  }
}

type IdUpload = { holder: "primary" | "supplementary"; image: { dataUrl: string; fileName: string } };

/**
 * Splits data-URL images (primary and extra cardholder) out of the JSON body; each is uploaded to the private
 * file endpoint around the save. Image values never travel in the JSON body, including already-saved URLs.
 */
function splitCustomerImages(input: CustomerDraftInput): { body: CustomerDraftInput; uploads: IdUpload[] } {
  const uploads: IdUpload[] = [];
  const primary = input.governmentIdImage;
  if (primary?.dataUrl?.startsWith("data:")) uploads.push({ holder: "primary", image: primary });
  const { governmentIdImage: _image, supplementaryHolder, ...rest } = input;
  void _image;
  let holder = supplementaryHolder;
  if (holder) {
    const { governmentIdImage: extra, ...holderRest } = holder;
    if (extra?.dataUrl?.startsWith("data:")) uploads.push({ holder: "supplementary", image: extra });
    holder = holderRest;
  }
  return { body: { ...rest, ...(holder !== undefined ? { supplementaryHolder: holder } : {}) } as CustomerDraftInput, uploads };
}

async function uploadCustomerIdImages(customerId: string, uploads: IdUpload[]): Promise<void> {
  for (const { holder, image } of uploads) {
    const blob = await (await fetch(image.dataUrl)).blob();
    const form = new FormData();
    form.append("file", blob, image.fileName || "government-id");
    form.append("holder", holder);
    await apiFetch(`/customers/${customerId}/id-image`, { method: "POST", form });
  }
}

const customerView = async (id: string) => (await apiFetch<{ customer: Customer }>(`/customers/${id}`)).customer;

const customers = (): Partial<CustomerRepository> => ({
  duplicates: (input, options) => apiFetch<DuplicateResult>("/customers/duplicate-check", { method: "POST", body: input, signal: signalOf(options) }),
  scanIdPhoto: (image, options) => {
    const form = new FormData();
    form.append("file", image, "government-id");
    if (options?.probe) form.append("mode", "probe");
    return apiFetch<ScanResult>("/ocr/scan", { method: "POST", form, signal: signalOf(options) });
  },
  list: (options) => fetchAllPages<Customer>("/customers", 100, signalOf(options)),
  listPage: (query, options) => apiFetch<CustomerPage>(`/customers?${pageQueryString(query)}`, { signal: signalOf(options) }),
  listPeriod: (range, options) => fetchAllPages<Customer>("/customers", 100, signalOf(options), { from: range.from, to: range.to }),
  numberPreview: (query, options) => {
    const params = new URLSearchParams();
    if (query.check) params.set("check", query.check);
    if (query.selfId) params.set("selfId", query.selfId);
    return apiFetch<{ next: string | null; taken: boolean }>(`/customers/number-preview?${params.toString()}`, { signal: signalOf(options) });
  },
  getById: async (id, options) => (await fetchOrNull<{ customer: Customer }>(`/customers/${id}`, signalOf(options)))?.customer ?? null,
  createDraft: (input) =>
    withFieldErrors(async () => {
      const { body, uploads } = splitCustomerImages(input);
      const created = (await apiFetch<{ customer: Customer }>("/customers", { method: "POST", body })).customer;
      if (uploads.length) {
        try {
          await uploadCustomerIdImages(created.id, uploads);
          return customerView(created.id);
        } catch (error) {
          const reason = error instanceof Error ? error.message : "The upload failed.";
          throw new CustomerImageUploadError(created.id, `The draft was saved, but its ID image could not be uploaded: ${reason}`);
        }
      }
      return created;
    }),
  updateDraft: (id, input) =>
    withFieldErrors(async () => {
      const { body, uploads } = splitCustomerImages(input);
      const saved = (await apiFetch<{ customer: Customer }>(`/customers/${id}`, { method: "POST", body })).customer;
      if (uploads.length) {
        try {
          await uploadCustomerIdImages(id, uploads);
          return customerView(id);
        } catch (error) {
          const reason = error instanceof Error ? error.message : "The upload failed.";
          throw new CustomerImageUploadError(id, `The draft was saved, but its ID image could not be uploaded: ${reason}`);
        }
      }
      return saved;
    }),
  discardDraft: async (id) => {
    await apiFetch(`/customers/${id}/discard`, { method: "POST" });
  },
  submit: (id, input) =>
    withFieldErrors(async () => {
      const { body, uploads } = splitCustomerImages(input);
      await uploadCustomerIdImages(id, uploads);
      return (await apiFetch<{ customer: Customer }>(`/customers/${id}/submit`, { method: "POST", body })).customer;
    }),
  approve: async (id) => (await apiFetch<{ customer: Customer }>(`/customers/${id}/approve`, { method: "POST" })).customer,
  sendBack: async (id, reason) => (await apiFetch<{ customer: Customer }>(`/customers/${id}/send-back`, { method: "POST", body: { reason } })).customer,
  reject: async (id, reason) => (await apiFetch<{ customer: Customer }>(`/customers/${id}/reject`, { method: "POST", body: { reason } })).customer,
  deleteRejected: async (id) => {
    await apiFetch(`/customers/${id}/delete`, { method: "POST" });
  },
  paymentSlips: (id, options) => apiFetch(`/customers/${id}/payment-slips`, { signal: signalOf(options) }),
  addPaymentSlip: (id, file) => {
    const form = new FormData();
    form.append("file", file, file.name || "payment-slip");
    return apiFetch(`/customers/${id}/payment-slips`, { method: "POST", form });
  },
  correct: (id, input, reason) =>
    withFieldErrors(async () => {
      const { body, uploads } = splitCustomerImages(input);
      await uploadCustomerIdImages(id, uploads);
      return (await apiFetch<{ customer: Customer }>(`/customers/${id}/correct`, { method: "POST", body: { ...body, reason } })).customer;
    }),
  exportCustomers: async (input) => (await apiFetch<{ items: Customer[] }>("/customers/export", { method: "POST", body: input })).items,
});

const contractView = async (id: string) => (await apiFetch<{ contract: ContractView }>(`/contracts/${id}`)).contract;
const saleView = async (id: string) => (await apiFetch<{ sale: SaleView }>(`/sales/${id}`)).sale;
const paymentView = async (id: string) => (await apiFetch<{ payment: PaymentView }>(`/payments/${id}`)).payment;

const contracts = (): Partial<ContractRepository> => ({
  list: (options) => fetchAllPages<ContractView>("/contracts", 500, signalOf(options)),
  listPage: (query, options) => apiFetch<ContractPage>(`/contracts?${pageQueryString(query)}`, { signal: signalOf(options) }),
  getById: async (id, options) => (await fetchOrNull<{ contract: ContractView }>(`/contracts/${id}`, signalOf(options)))?.contract ?? null,
  prepare: async (input) => {
    const { contract } = await apiFetch<{ contract: { id: string } }>("/contracts", { method: "POST", body: input });
    return contractView(contract.id);
  },
  submit: async (id) => {
    await apiFetch(`/contracts/${id}/submit`, { method: "POST" });
    return contractView(id);
  },
  finalize: async (id) => {
    await apiFetch(`/contracts/${id}/finalize`, { method: "POST" });
    return contractView(id);
  },
  update: async (id, input) => {
    await apiFetch(`/contracts/${id}/update`, { method: "POST", body: input });
    return contractView(id);
  },
  proposeTermsAmendment: async (id, { priceCentavos, schemeId, reason, signedReference, months, dueDates, productCode }) => {
    await apiFetch(`/contracts/${id}/terms-amendment`, { method: "POST", body: { priceCentavos, schemeId, reason, signedReference, months, dueDates, productCode } });
    return contractView(id);
  },
  approveTermsAmendment: async (id, reference) => {
    await apiFetch(`/contracts/${id}/terms-amendment-approve`, { method: "POST", ...(reference ? { body: { reference } } : {}) });
    return contractView(id);
  },
  confirmTermsAmendment: async (id) => {
    await apiFetch(`/contracts/${id}/terms-amendment-confirm`, { method: "POST" });
    return contractView(id);
  },
  requestTierChange: async (id, { productCode, schemeId, signedReference, reason, priceCentavos, months, sellerMemberId, referrerMemberId }) => {
    await apiFetch(`/contracts/${id}/tier-change`, {
      method: "POST",
      body: { productCode, schemeId, ...(signedReference ? { signedReference } : {}), reason, priceCentavos, months, sellerMemberId, referrerMemberId },
    });
    return contractView(id);
  },
  approveTierChange: async (id, reference) => {
    await apiFetch(`/contracts/${id}/tier-change-approve`, { method: "POST", ...(reference ? { body: { reference } } : {}) });
    return contractView(id);
  },
  returnLevelChange: async (id, reason) => {
    await apiFetch(`/contracts/${id}/level-change-return`, { method: "POST", body: { reason } });
    return contractView(id);
  },
  confirmTierChange: async (id) => {
    await apiFetch(`/contracts/${id}/tier-change-confirm`, { method: "POST" });
    return contractView(id);
  },
  returnForCorrection: async (id, reason) => {
    await apiFetch(`/contracts/${id}/return`, { method: "POST", body: { reason } });
    return contractView(id);
  },
  cancel: async (id, reason) => {
    await apiFetch(`/contracts/${id}/cancel`, { method: "POST", body: { reason } });
    return contractView(id);
  },
  requestCancellation: async (id, ground, reason) => {
    await apiFetch(`/contracts/${id}/cancellation-request`, { method: "POST", body: { ground, reason } });
    return contractView(id);
  },
  decideCancellation: async (id, decision, reason) => {
    await apiFetch(`/contracts/${id}/cancellation-decision`, { method: "POST", body: { decision, reason } });
    return contractView(id);
  },
  approveArrangement: async (id, reference) => {
    await apiFetch(`/contracts/${id}/arrangement`, { method: "POST", body: { reference } });
    return contractView(id);
  },
  approveNonStandard: async (id, reference) => {
    await apiFetch(`/contracts/${id}/non-standard-approve`, { method: "POST", body: { reference } });
    return contractView(id);
  },
  confirmNonStandard: async (id) => {
    await apiFetch(`/contracts/${id}/non-standard-confirm`, { method: "POST" });
    return contractView(id);
  },
  resolvePaymentCode: async (id, reference) => {
    await apiFetch(`/contracts/${id}/payment-code`, { method: "POST", body: { reference } });
    return contractView(id);
  },
  recordSignedAgreement: async (id, input) => {
    const form = new FormData();
    form.append("file", input.file, input.file.name);
    await apiFetch(`/contracts/${id}/signed-agreement`, { method: "POST", form });
    return contractView(id);
  },
  attachSignedAgreement: async (id, input) => {
    const form = new FormData();
    form.append("file", input.file, input.file.name);
    await apiFetch(`/contracts/${id}/signed-agreement/attach`, { method: "POST", form });
    return contractView(id);
  },
  replaceSignedAgreement: async (id, input) => {
    const form = new FormData();
    form.append("file", input.file, input.file.name);
    form.append("reason", input.reason);
    await apiFetch(`/contracts/${id}/signed-agreement/replace`, { method: "POST", form });
    return contractView(id);
  },
  approveDeal: async (id, approvalReference, options) =>
    (await apiFetch<{ outcome: ApproveDealResult }>(`/contracts/${id}/approve-deal`, { method: "POST", body: { approvalReference }, signal: signalOf(options) })).outcome,
});

const sales = (): Partial<SaleRepository> => ({
  list: (options) => fetchAllPages<SaleView>("/sales", 500, signalOf(options)),
  listPage: (query, options) => apiFetch<ListPageResult<SaleView>>(`/sales?${pageQueryString(query)}`, { signal: signalOf(options) }),
  listPeriod: (range, options) => fetchAllPages<SaleView>("/sales", 500, signalOf(options), { from: range.from, to: range.to }),
  getById: async (id, options) => (await fetchOrNull<{ sale: SaleView }>(`/sales/${id}`, signalOf(options)))?.sale ?? null,
  approve: async (id) => {
    await apiFetch(`/sales/${id}/approve`, { method: "POST" });
    return saleView(id);
  },
  correctCommission: async (id, input) => {
    await apiFetch(`/sales/${id}/correct-commission`, { method: "POST", body: input });
    return saleView(id);
  },
  markDefaulted: async (id, reason) => {
    await apiFetch(`/sales/${id}/default`, { method: "POST", body: { reason } });
    return saleView(id);
  },
  listClosedMonths: async (options) => (await apiFetch<{ items: ClosedMonth[] }>("/closed-months", { signal: signalOf(options) })).items,
  closeMonth: async (month) => (await apiFetch<{ month: ClosedMonth }>("/closed-months", { method: "POST", body: { month } })).month,
});

/** Turns a receipt's data URL into a file and sends it to the private evidence endpoint. */
async function uploadEvidence(paymentId: string, dataUrl: string, fileName: string | null | undefined): Promise<void> {
  const blob = await (await fetch(dataUrl)).blob();
  const form = new FormData();
  form.append("file", blob, fileName?.trim() || "receipt");
  await apiFetch(`/payments/${paymentId}/evidence`, { method: "POST", form });
}

const payments = (): Partial<PaymentRepository> => ({
  list: (options) => fetchAllPages<PaymentView>("/payments", 500, signalOf(options)),
  listPage: (query, options) => apiFetch<ListPageResult<PaymentView>>(`/payments?${pageQueryString(query)}`, { signal: signalOf(options) }),
  getById: async (id, options) => (await fetchOrNull<{ payment: PaymentView }>(`/payments/${id}`, signalOf(options)))?.payment ?? null,
  listPeriod: (range, options) => fetchAllPages<PaymentView>("/payments", 500, signalOf(options), { from: range.from, to: range.to }),
  submit: async (input: SubmitPaymentInput) => {
    const { payment } = await apiFetch<{ payment: { id: string } }>("/payments", {
      method: "POST",
      body: { contractId: input.contractId, purpose: input.purpose, amountCentavos: input.amountCentavos, method: input.method, paidDate: input.paidDate, documentNo: input.documentNo ?? undefined, evidenceFileName: input.evidenceFileName ?? undefined, bankId: input.bankId ?? undefined },
    });
    if (input.evidenceDataUrl) {
      try {
        await uploadEvidence(payment.id, input.evidenceDataUrl, input.evidenceFileName);
      } catch (error) {
        const reason = error instanceof Error ? error.message : "The upload failed.";
        throw new Error(`The receipt was saved, but its file could not be uploaded: ${reason}`);
      }
    }
    return paymentView(payment.id);
  },
  verify: async (id, options) => {
    await apiFetch(`/payments/${id}/verify`, { method: "POST", body: options?.exceptionReason ? { exceptionReason: options.exceptionReason } : {} });
    return paymentView(id);
  },
  reject: async (id, reason) => {
    await apiFetch(`/payments/${id}/reject`, { method: "POST", body: { reason } });
    return paymentView(id);
  },
  returnForCorrection: async (id, reason) => {
    await apiFetch(`/payments/${id}/return`, { method: "POST", body: { reason } });
    return paymentView(id);
  },
  resubmit: async (id, input) => {
    // The corrected receipt keeps its stored reference; a new proof file replaces the old one.
    const { evidenceDataUrl, ...body } = input;
    await apiFetch(`/payments/${id}/resubmit`, { method: "POST", body });
    if (evidenceDataUrl) {
      try {
        await uploadEvidence(id, evidenceDataUrl, input.evidenceFileName);
      } catch (error) {
        const reason = error instanceof Error ? error.message : "The upload failed.";
        throw new Error(`The receipt was corrected, but its new file could not be uploaded: ${reason}`);
      }
    }
    return paymentView(id);
  },
  adjust: async (id, input) => {
    await apiFetch(`/payments/${id}/adjust`, { method: "POST", body: input });
    return paymentView(id);
  },
  listUnmatched: async (options) => (await apiFetch<{ items: UnmatchedReceiptView[] }>("/unmatched-receipts", { signal: signalOf(options) })).items,
  submitUnmatched: async (input) => {
    if (input.evidenceDataUrl?.startsWith("data:")) throw new Error("Receipt files for unmatched receipts are not connected to the real backend yet. Record the receipt without a file, or match it to a contract first.");
    return (await apiFetch<{ receipt: UnmatchedReceiptView }>("/unmatched-receipts", {
      method: "POST",
      body: { amountCentavos: input.amountCentavos, method: input.method, paidDate: input.paidDate, orNumber: input.orNumber, reason: input.reason, evidenceFileName: input.evidenceFileName ?? undefined },
    })).receipt;
  },
  matchUnmatched: async (id, input) => {
    const { payment } = await apiFetch<{ payment: { id: string } }>(`/unmatched-receipts/${id}/match`, { method: "POST", body: input });
    return paymentView(payment.id);
  },
  rejectUnmatched: async (id, reason) => (await apiFetch<{ receipt: UnmatchedReceiptView }>(`/unmatched-receipts/${id}/reject`, { method: "POST", body: { reason } })).receipt,
});

const igp = (): Partial<IgpRepository> => ({
  list: async (options) => apiFetch<IgpRegister>("/igp", { signal: signalOf(options) }),
  act: async (action) => (await apiFetch<{ sale: IgpSale | null }>("/igp/actions", { method: "POST", body: action })).sale,
});

const igpCatalog = (): Partial<IgpCatalogRepository> => ({
  list: async (options) => apiFetch<IgpCatalog>("/igp-catalog", { signal: signalOf(options) }),
  createProject: async (input) => (await apiFetch<{ project: IgpProjectView }>("/igp-catalog/projects", { method: "POST", body: input })).project,
  updateProject: async (id, input) => (await apiFetch<{ project: IgpProjectView }>(`/igp-catalog/projects/${encodeURIComponent(id)}`, { method: "POST", body: input })).project,
  deleteProject: async (id) => {
    await apiFetch(`/igp-catalog/projects/${encodeURIComponent(id)}/delete`, { method: "POST" });
  },
  createUnit: async (input) => (await apiFetch<{ unit: IgpUnitView }>("/igp-catalog/units", { method: "POST", body: input })).unit,
  updateUnit: async (id, input) => (await apiFetch<{ unit: IgpUnitView }>(`/igp-catalog/units/${encodeURIComponent(id)}`, { method: "POST", body: input })).unit,
  deleteUnit: async (id) => {
    await apiFetch(`/igp-catalog/units/${encodeURIComponent(id)}/delete`, { method: "POST" });
  },
});

const members = (): Partial<MemberRepository> => ({
  list: async (options) => (await apiFetch<{ items: OrgMember[] }>("/members", { signal: signalOf(options) })).items,
  getById: async (id, options) => (await fetchOrNull<{ member: OrgMember }>(`/members/${id}`, signalOf(options)))?.member ?? null,
  getByAaNumber: async (aaNumber, options) => (await apiFetch<{ member: OrgMember | null }>(`/members/resolve?number=${encodeURIComponent(aaNumber)}`, { signal: signalOf(options) })).member,
  listSeatVacancies: async (options) => (await apiFetch<{ items: SeatVacancy[] }>("/seat-vacancies", { signal: signalOf(options) })).items,
  recordSeatVacancy: async (seatMemberId, holderEndDate) => (await apiFetch<{ vacancy: SeatVacancy }>(`/members/${seatMemberId}/vacancy`, { method: "POST", body: { holderEndDate } })).vacancy,
  fillSeatVacancy: async (vacancyId, input) => (await apiFetch<{ vacancy: SeatVacancy }>(`/seat-vacancies/${vacancyId}/fill`, { method: "POST", body: input })).vacancy,
  listUplineSummaries: async (options) => (await apiFetch<{ items: UplineSummary[] }>("/members/uplines", { signal: signalOf(options) })).items,
  create: async (input) => (await apiFetch<{ member: OrgMember }>("/members", { method: "POST", body: input })).member,
  update: async (id, input) => (await apiFetch<{ member: OrgMember }>(`/members/${id}`, { method: "POST", body: input })).member,
  uploadAvatar: async (id, file) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch<{ avatarUrl: string }>(`/members/${id}/avatar`, { method: "POST", form });
  },
  deleteAvatar: async (id) => {
    await apiFetch(`/members/${id}/avatar/delete`, { method: "POST" });
  },
  transfer: async (id, newParentId, options) =>
    (await apiFetch<{ member: OrgMember }>(`/members/${id}/transfer`, { method: "POST", body: { newParentId, designation: options?.designation, teamName: options?.teamName }, signal: signalOf(options) })).member,
  changeStatus: async (id, status) => (await apiFetch<{ member: OrgMember }>(`/members/${id}/status`, { method: "POST", body: { status } })).member,
  delete: async (id) => {
    await apiFetch(`/members/${id}/delete`, { method: "POST" });
  },
  listEligibleParents: async (designation, options) => (await apiFetch<{ items: OrgMember[] }>(`/members/eligible-parents?designation=${designation}`, { signal: signalOf(options) })).items,
  getDirectDownline: async (id, options) => (await apiFetch<{ items: OrgMember[] }>(`/members/${id}/downline`, { signal: signalOf(options) })).items,
  getDescendants: async (id, options) => (await apiFetch<{ items: OrgMember[] }>(`/members/${id}/downline?scope=all`, { signal: signalOf(options) })).items,
  getParentHistory: async (id, options) => (await apiFetch<{ items: NonNullable<OrgMember["parentHistory"]> }>(`/members/${id}/history`, { signal: signalOf(options) })).items,
  resolveReferralSponsor: async (code, options) => (await apiFetch<{ result: ReferralSponsorVerificationResult }>(`/public/referral?code=${encodeURIComponent(code)}`, { signal: signalOf(options) })).result,
  createAccreditedSeller: async (input) => apiFetch<AccreditedSellerResult>("/members/accredited-seller", { method: "POST", body: input }),
});

const accreditations = (): Partial<AccreditationRepository> => ({
  verifyPublic: async (aaNumber, turnstileToken, options) =>
    apiFetch<PublicVerifyOutcome>("/public/accreditation/search", { method: "POST", body: { number: aaNumber, turnstileToken }, signal: signalOf(options) }),
  list: async (options) => (await apiFetch<{ items: AccreditationRecord[] }>("/accreditations", { signal: signalOf(options) })).items,
  getById: async (id, options) => (await fetchOrNull<{ accreditation: AccreditationRecord }>(`/accreditations/${id}`, signalOf(options)))?.accreditation ?? null,
  listByMember: async (memberId, options) => (await apiFetch<{ items: AccreditationRecord[] }>(`/members/${memberId}/accreditations`, { signal: signalOf(options) })).items,
  getCurrentForMember: async (memberId, options) => {
    const records = (await apiFetch<{ items: AccreditationRecord[] }>(`/members/${memberId}/accreditations`, { signal: signalOf(options) })).items;
    return getCurrentAccreditationRecord(records);
  },
  updateStatus: async (recordId, requested, options, expectedPrevious, reason) =>
    (await apiFetch<{ accreditation: AccreditationRecord }>(`/accreditations/${recordId}/status`, { method: "POST", body: { requested, expectedPrevious, reason }, signal: signalOf(options) })).accreditation,
  issuePendingAccreditation: async (memberId) => (await apiFetch<{ accreditation: AccreditationRecord }>("/accreditations/issue", { method: "POST", body: { memberId } })).accreditation,
  renew: async (recordId, input) => (await apiFetch<{ accreditation: AccreditationRecord }>(`/accreditations/${recordId}/renew`, { method: "POST", body: input ?? {} })).accreditation,
  correctDate: async (recordId, input, options) => (await apiFetch<{ accreditation: AccreditationRecord }>(`/accreditations/${recordId}/correct-date`, { method: "POST", body: input, signal: signalOf(options) })).accreditation,
  suspend: async (recordId, input, options) => (await apiFetch<{ accreditation: AccreditationRecord }>(`/accreditations/${recordId}/suspend`, { method: "POST", body: input, signal: signalOf(options) })).accreditation,
  liftSuspension: async (recordId, input, options) => (await apiFetch<{ accreditation: AccreditationRecord }>(`/accreditations/${recordId}/lift-suspension`, { method: "POST", body: input, signal: signalOf(options) })).accreditation,
  end: async (recordId, input, options) => (await apiFetch<{ accreditation: AccreditationRecord }>(`/accreditations/${recordId}/end`, { method: "POST", body: input, signal: signalOf(options) })).accreditation,
  resolveAaNumber: async (aaNumber, options) => (await apiFetch<{ resolution: AaNumberResolution | null }>(`/accreditations/resolve?number=${encodeURIComponent(aaNumber)}`, { signal: signalOf(options) })).resolution,
});

const dataCleanup = (): Partial<DataCleanupRepository> => ({
  settings: (signal) => apiFetch<PurgeSettings>("/data-cleanup/settings", { signal }),
  setTestingMode: (testingMode) => apiFetch<PurgeSettings>("/data-cleanup/settings", { method: "POST", body: { testingMode } }),
  preview: async (input) => apiFetch<PurgePreview>("/data-cleanup/preview", { method: "POST", body: input }),
  purge: async (input) => apiFetch<PurgeRecordView>("/data-cleanup/purge", { method: "POST", body: input }),
  listRecords: async () => (await apiFetch<{ items: PurgeRecordView[] }>("/data-cleanup/records")).items,
  deleteRecords: async (input) => apiFetch<{ deleted: number }>("/data-cleanup/records/delete", { method: "POST", body: input }),
});

const registrations = (): Partial<RegistrationRepository> => ({
  list: async (options) => (await apiFetch<{ items: RegistrationApplication[] }>("/registrations", { signal: signalOf(options) })).items,
  getById: async (id, options) => (await fetchOrNull<{ application: RegistrationApplication }>(`/registrations/${id}`, signalOf(options)))?.application ?? null,
  submit: async (input, options) => apiFetch<{ reference: string }>("/public/registrations", { method: "POST", body: input, signal: signalOf(options) }),
  getForCorrection: async (token, options) => (await apiFetch<{ view: RegistrationCorrectionView | null }>(`/public/registrations/correction/${token}`, { signal: signalOf(options) })).view,
  resubmit: async (token, applicant, options) => apiFetch<{ reference: string }>(`/public/registrations/correction/${token}`, { method: "POST", body: { applicant }, signal: signalOf(options) }),
  complete: async (id, completion) => (await apiFetch<{ application: RegistrationApplication }>(`/registrations/${id}/complete`, { method: "POST", body: completion })).application,
  approve: async (id, input) => (await apiFetch<{ application: RegistrationApplication }>(`/registrations/${id}/approve`, { method: "POST", body: input })).application,
  returnForCorrection: async (id, reason) => (await apiFetch<{ application: RegistrationApplication }>(`/registrations/${id}/return`, { method: "POST", body: { reason } })).application,
  reject: async (id, reason) => (await apiFetch<{ application: RegistrationApplication }>(`/registrations/${id}/reject`, { method: "POST", body: { reason } })).application,
});

const products = (): Partial<ProductRepository> => ({
  list: async (options) => (await apiFetch<{ items: VipProduct[] }>("/products", { signal: signalOf(options) })).items,
  listSchemes: async (options) => (await apiFetch<{ items: PaymentScheme[] }>("/payment-schemes", { signal: signalOf(options) })).items,
  create: async (input, reason) => (await apiFetch<{ product: VipProduct }>("/products", { method: "POST", body: { input, reason } })).product,
  update: async (code, input, reason) => (await apiFetch<{ product: VipProduct }>(`/products/${encodeURIComponent(code)}`, { method: "POST", body: { input, reason } })).product,
  approve: async (code, reason) => (await apiFetch<{ product: VipProduct }>(`/products/${encodeURIComponent(code)}/approve`, { method: "POST", body: { reason } })).product,
  delete: async (code, reason) => {
    await apiFetch(`/products/${encodeURIComponent(code)}/delete`, { method: "POST", body: { reason } });
  },
  deleteBlockers: async (options) => (await apiFetch<{ blockers: Record<string, string | null> }>("/products/delete-blockers", { signal: signalOf(options) })).blockers,
  createScheme: async (input) => (await apiFetch<{ scheme: PaymentScheme }>("/payment-schemes", { method: "POST", body: input })).scheme,
  updateScheme: async (id, input, reason) => (await apiFetch<{ scheme: PaymentScheme }>(`/payment-schemes/${encodeURIComponent(id)}`, { method: "POST", body: { input, reason } })).scheme,
});

const tierLevels = (): Partial<TierLevelRepository> => ({
  list: async (options) => (await apiFetch<{ items: TierLevelView[] }>("/tier-levels", { signal: signalOf(options) })).items,
  create: async (input) => (await apiFetch<{ level: TierLevelView }>("/tier-levels", { method: "POST", body: input })).level,
  update: async (id, input) => (await apiFetch<{ level: TierLevelView }>(`/tier-levels/${encodeURIComponent(id)}`, { method: "POST", body: input })).level,
  deactivate: async (id) => (await apiFetch<{ level: TierLevelView }>(`/tier-levels/${encodeURIComponent(id)}/deactivate`, { method: "POST" })).level,
  delete: async (id) => {
    await apiFetch(`/tier-levels/${encodeURIComponent(id)}/delete`, { method: "POST" });
  },
});

const experiences = (): Partial<ExperienceRepository> => ({
  list: async (options) => (await apiFetch<{ items: Experience[] }>("/experiences", { signal: signalOf(options) })).items,
  listPublic: async (options) => (await apiFetch<{ items: Experience[] }>("/public/experiences", { signal: signalOf(options) })).items,
  create: async (input: ExperienceInput) => (await apiFetch<{ experience: Experience }>("/experiences", { method: "POST", body: input })).experience,
  update: async (id, input) => (await apiFetch<{ experience: Experience }>(`/experiences/${encodeURIComponent(id)}`, { method: "POST", body: input })).experience,
  setPublished: async (id, published) => (await apiFetch<{ experience: Experience }>(`/experiences/${encodeURIComponent(id)}/publish`, { method: "POST", body: { published } })).experience,
});

const referenceLists = (): Partial<ReferenceListRepository> => ({
  list: async (options) => (await apiFetch<{ items: ReferenceEntryView[] }>("/reference-lists", { signal: signalOf(options) })).items,
  create: async (input) => (await apiFetch<{ entry: ReferenceEntryView }>("/reference-lists", { method: "POST", body: input })).entry,
  update: async (id, input) => (await apiFetch<{ entry: ReferenceEntryView }>(`/reference-lists/${encodeURIComponent(id)}`, { method: "POST", body: input })).entry,
  deactivate: async (id) => (await apiFetch<{ entry: ReferenceEntryView }>(`/reference-lists/${encodeURIComponent(id)}/deactivate`, { method: "POST" })).entry,
  delete: async (id) => {
    await apiFetch(`/reference-lists/${encodeURIComponent(id)}/delete`, { method: "POST" });
  },
});

const outlets = (): Partial<OutletRepository> => ({
  list: async (options) => (await apiFetch<{ items: OutletView[] }>("/outlets", { signal: signalOf(options) })).items,
  create: async (input) => (await apiFetch<{ outlet: OutletView }>("/outlets", { method: "POST", body: input })).outlet,
  update: async (id, input) => (await apiFetch<{ outlet: OutletView }>(`/outlets/${encodeURIComponent(id)}`, { method: "POST", body: input })).outlet,
  deactivate: async (id) => (await apiFetch<{ outlet: OutletView }>(`/outlets/${encodeURIComponent(id)}/deactivate`, { method: "POST" })).outlet,
  delete: async (id) => {
    await apiFetch(`/outlets/${encodeURIComponent(id)}/delete`, { method: "POST" });
  },
});

const departments = (): Partial<DepartmentRepository> => ({
  list: async (options) => (await apiFetch<{ items: Department[] }>("/departments", { signal: signalOf(options) })).items,
  getById: async (id, options) => (await fetchOrNull<{ department: Department }>(`/departments/${id}`, signalOf(options)))?.department ?? null,
  create: async (input) => (await apiFetch<{ department: Department }>("/departments", { method: "POST", body: input })).department,
  update: async (id, input) => (await apiFetch<{ department: Department }>(`/departments/${id}`, { method: "POST", body: input })).department,
  delete: async (id) => {
    await apiFetch(`/departments/${id}/delete`, { method: "POST" });
  },
});

const customRoles = (): Partial<CustomRoleRepository> => ({
  list: async (options) => apiFetch<CustomRoleCatalog>("/custom-roles", { signal: signalOf(options) }),
  create: async (input) => (await apiFetch<{ role: CustomRole }>("/custom-roles", { method: "POST", body: input })).role,
  update: async (id, input) => (await apiFetch<{ role: CustomRole }>(`/custom-roles/${encodeURIComponent(id)}`, { method: "POST", body: input })).role,
  delete: async (id) => {
    await apiFetch(`/custom-roles/${encodeURIComponent(id)}/delete`, { method: "POST" });
  },
  decideRequest: async (id, decision) => (await apiFetch<{ request: CustomRoleRequestView }>(`/custom-roles/requests/${encodeURIComponent(id)}`, { method: "POST", body: { decision } })).request,
});

const roleAccess = (): Partial<RoleAccessRepository> => ({
  list: async (options) => apiFetch<BuiltInRoleAccessList>("/role-access", { signal: signalOf(options) }),
  save: async (role, input) => (await apiFetch<{ role: BuiltInRoleAccess }>(`/role-access/${role}`, { method: "POST", body: input })).role,
  decide: async (id, decision) => (await apiFetch<{ request: RoleAccessRequestView }>(`/role-access/requests/${id}`, { method: "POST", body: { decision } })).request,
});

const staff = (): Partial<StaffRepository> => ({
  list: async (options) => (await apiFetch<{ items: StaffMember[] }>("/staff", { signal: signalOf(options) })).items,
  getById: async (id, options) => (await fetchOrNull<{ staff: StaffMember }>(`/staff/${id}`, signalOf(options)))?.staff ?? null,
  getSelf: async (options) => (await apiFetch<{ profile: Awaited<ReturnType<StaffRepository["getSelf"]>> }>("/staff/self", { signal: signalOf(options) })).profile,
  listPolicies: async (options) => (await apiFetch<{ policies: Awaited<ReturnType<StaffRepository["listPolicies"]>> }>("/staff/policies", { signal: signalOf(options) })).policies,
  uploadAvatar: async (id, file) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch<{ avatarUrl: string }>(`/staff/${id}/avatar`, { method: "POST", form });
  },
  create: async (input) => (await apiFetch<{ staff: StaffMember }>("/staff", { method: "POST", body: input })).staff,
  update: async (id, input) => (await apiFetch<{ staff: StaffMember }>(`/staff/${id}`, { method: "POST", body: input })).staff,
  updateLinkedAccountStatus: async (staffId, status: AccountStatus, options) =>
    (await apiFetch<{ linkedAccount: Awaited<ReturnType<StaffRepository["updateLinkedAccountStatus"]>> }>(`/staff/${staffId}/status`, { method: "POST", body: { status }, signal: signalOf(options) })).linkedAccount,
  delete: async (id) => {
    await apiFetch(`/staff/${id}/delete`, { method: "POST" });
  },
});

const accounts = (): Partial<AccountRepository> => ({
  list: async (options) => (await apiFetch<{ items: Account[] }>("/accounts", { signal: signalOf(options) })).items,
  getPolicies: async (options) => (await apiFetch<{ policies: AccountPolicies }>("/accounts/policies", { signal: signalOf(options) })).policies,
  getById: async (id, options) => (await fetchOrNull<{ account: Account }>(`/accounts/${id}`, signalOf(options)))?.account ?? null,
  create: async (input) => (await apiFetch<{ account: Account }>("/accounts", { method: "POST", body: input })).account,
  update: async (id, input) => (await apiFetch<{ account: Account }>(`/accounts/${id}`, { method: "POST", body: input })).account,
  delete: async (id) => {
    await apiFetch(`/accounts/${id}/delete`, { method: "POST" });
  },
  assignRole: async (id, role, options) => apiFetch<AccountRoleChangeResult>(`/accounts/${id}/roles`, { method: "POST", body: { role }, signal: signalOf(options) }),
  revokeRole: async (id, role, options) => apiFetch<AccountRoleChangeResult>(`/accounts/${id}/roles/revoke`, { method: "POST", body: { role }, signal: signalOf(options) }),
  listRoleApprovals: async (options) => apiFetch<RoleApprovalBoard>("/role-approvals", { signal: signalOf(options) }),
  decideRoleApproval: async (id, decision, options) => (await apiFetch<{ approval: RoleApprovalView }>(`/role-approvals/${id}`, { method: "POST", body: { decision }, signal: signalOf(options) })).approval,
  updateStatus: async (id, status, options) => (await apiFetch<{ account: Account }>(`/accounts/${id}/status`, { method: "POST", body: { status }, signal: signalOf(options) })).account,
  requestPasswordReset: async (id, options) => {
    const result = await apiFetch<{ email: string; resetLink?: string }>(`/accounts/${id}/password-reset`, { method: "POST", signal: signalOf(options) });
    // Local Auth emulator has no mail delivery, so the generated link is shown instead of sent.
    if (result.resetLink) return { message: `Password reset requested for ${result.email}. Local emulator link: ${result.resetLink}` };
    const { getClientAuth } = await import("@/shared/lib/firebase-client");
    const { sendPasswordResetEmail } = await import("firebase/auth");
    await sendPasswordResetEmail(getClientAuth(), result.email);
    return { message: `Password reset email sent to ${result.email}.` };
  },
});

const reports = (): Partial<ReportRepository> => ({
  teams: (range, options) => apiFetch(`/reports/teams?${new URLSearchParams(range)}`, { signal: signalOf(options) }),
  commissions: (range, options) => apiFetch(`/reports/commissions?${new URLSearchParams(range)}`, { signal: signalOf(options) }),
  propertyPayments: (range, options) => apiFetch(`/reports/property-payments?${new URLSearchParams(range)}`, { signal: signalOf(options) }),
  recordExport: async (input) => {
    await apiFetch("/reports/export", { method: "POST", body: input });
  },
});

/** Totals computed on the server, so a page never downloads a whole list to add it up (IR-4B0E). */
const summaries = (): Partial<SummaryRepository> => ({
  overview: (range, options) => apiFetch<DashboardOverview>(`/summaries/overview?${rangeQuery(range)}`, { signal: signalOf(options) }),
  sales: (query, options) => apiFetch<SalesSummary>(`/summaries/sales?${rangeQuery(query)}${query.scope ? `&scope=${query.scope}` : ""}`, { signal: signalOf(options) }),
  receipts: (query, options) => apiFetch<ReceiptsSummary>(`/summaries/receipts?${rangeQuery(query)}`, { signal: signalOf(options) }),
  collections: (query, options) => apiFetch<CollectionPage>(`/collections?${pageQueryString(query)}`, { signal: signalOf(options) }),
  collectionsAll: ({ q, status }, options) => fetchAllPages<CollectionRow>("/collections", 500, signalOf(options), { ...(q ? { q } : {}), ...(status ? { status } : {}) }),
  followUps: async (contractId, options) => (await apiFetch<{ items: FollowUp[] }>(`/collections/${contractId}/follow-ups`, { signal: signalOf(options) })).items,
  recordFollowUp: async (contractId, input) => {
    await apiFetch(`/collections/${contractId}/follow-ups`, { method: "POST", body: input });
  },
});

// F6: the commissions module reads and writes through the /api/v1/commissions routes.
const commissions = (): Partial<CommissionRepository> => ({
  list: (options) => (async () => {
    const page = await apiFetch<{ items: CommissionView[] }>("/commissions", { signal: signalOf(options) });
    return page.items;
  })(),
  rateDirectory: (options) => apiFetch<CommissionRateDirectory>("/commissions/rates", { signal: signalOf(options) }),
  setRate: async (input) => {
    await apiFetch("/commissions/rates", { method: "POST", body: input });
  },
  removeRate: async (input) => {
    await apiFetch("/commissions/rates/remove", { method: "POST", body: input });
  },
  createRatePeriod: async (input) => (await apiFetch<{ period: Awaited<ReturnType<CommissionRepository["createRatePeriod"]>> }>("/commissions/rate-periods", { method: "POST", body: input })).period,
  editRatePeriod: async (id, input) => (await apiFetch<{ period: Awaited<ReturnType<CommissionRepository["editRatePeriod"]>> }>(`/commissions/rate-periods/${id}/edit`, { method: "POST", body: input })).period,
  editRatePair: async (input) => {
    await apiFetch("/commissions/rate-periods/pair/edit", { method: "POST", body: input });
  },
  removeRatePair: async (input) => {
    await apiFetch("/commissions/rate-periods/pair/remove", { method: "POST", body: input });
  },
  removeRatePeriod: async (id, input) => {
    await apiFetch(`/commissions/rate-periods/${id}/remove`, { method: "POST", body: input });
  },
  payoutLists: (options) => (async () => {
    const page = await apiFetch<{ items: CommissionPayoutList[] }>("/commissions/payout-lists", { signal: signalOf(options) });
    return page.items;
  })(),
  preparePayoutList: async (month) => (await apiFetch<{ list: CommissionPayoutList }>("/commissions/payout-lists", { method: "POST", body: { month } })).list,
  approvePayoutList: async (id) => (await apiFetch<{ list: CommissionPayoutList }>(`/commissions/payout-lists/${id}/approve`, { method: "POST" })).list,
  clawbacks: (options) => (async () => {
    const page = await apiFetch<{ items: CommissionClawback[] }>("/commissions/clawbacks", { signal: signalOf(options) });
    return page.items;
  })(),
  setClawbackAddendum: async (memberId, signedDate) => {
    await apiFetch("/commissions/addendum", { method: "POST", body: { memberId, signedDate } });
  },
  setContractStartDate: async (memberId, startDate) => {
    await apiFetch("/commissions/contract-start", { method: "POST", body: { memberId, startDate } });
  },
  recordRecovery: async (id, input) => {
    await apiFetch(`/commissions/clawbacks/${id}/recovery`, { method: "POST", body: input });
  },
  writeOff: async (id, reason) => {
    await apiFetch(`/commissions/clawbacks/${id}/write-off`, { method: "POST", body: { reason } });
  },
  recordRefundPaid: async (id, input) => {
    await apiFetch(`/commissions/clawbacks/${id}/refund-paid`, { method: "POST", body: input });
  },
  undoRefundPaid: async (id, reason) => {
    await apiFetch(`/commissions/clawbacks/${id}/refund-undo`, { method: "POST", body: { reason } });
  },
  allowanceReviews: (options) => apiFetch<Awaited<ReturnType<CommissionRepository["allowanceReviews"]>>>("/commissions/allowances", { signal: signalOf(options) }),
  assembleAllowanceInputs: (month, options) => apiFetch<Awaited<ReturnType<CommissionRepository["assembleAllowanceInputs"]>>>(`/commissions/allowances/assemble?month=${encodeURIComponent(month)}`, { signal: signalOf(options) }),
  saveAllowanceReview: async (input) => (await apiFetch<{ review: Awaited<ReturnType<CommissionRepository["saveAllowanceReview"]>> }>("/commissions/allowances", { method: "POST", body: input })).review,
  adjust: async (id, percentBp, reason) => (await apiFetch<{ commission: CommissionView }>(`/commissions/${id}/adjust`, { method: "POST", body: { percentBp, reason } })).commission,
  resolveHold: async (id, action, reason) => (await apiFetch<{ commission: CommissionView }>(`/commissions/${id}/resolve-hold`, { method: "POST", body: { action, reason } })).commission,
  cancel: async (id, reason) => (await apiFetch<{ commission: CommissionView }>(`/commissions/${id}/cancel`, { method: "POST", body: { reason } })).commission,
  recordPayout: async (id, input) => (await apiFetch<{ commission: CommissionView }>(`/commissions/${id}/payout`, { method: "POST", body: input })).commission,
  payEarly: async (id, input) => apiFetch<{ commission: CommissionView; paybackCentavos: number }>(`/commissions/${id}/pay-early`, { method: "POST", body: input }),
  payoutEvidence: async (id, options) => (await apiFetch<{ evidence: { dataUrl: string | null; fileName: string | null } }>(`/commissions/${id}/evidence`, { signal: signalOf(options) })).evidence,
  confirmPayout: async (id) => (await apiFetch<{ commission: CommissionView }>(`/commissions/${id}/confirm`, { method: "POST" })).commission,
  voidPayout: async (id, reason) => (await apiFetch<{ commission: CommissionView }>(`/commissions/${id}/void`, { method: "POST", body: { reason } })).commission,
});

// F7: memberships, cards and Stay Points read and write through the API.
const memberships = (): Partial<MembershipRepository> => ({
  list: async (options) => (await apiFetch<{ items: MembershipView[] }>("/memberships", { signal: signalOf(options) })).items,
  lookupActiveVip: async (term, options) => (await apiFetch<{ items: CustomerLookupResult[] }>(`/memberships/lookup?term=${encodeURIComponent(term)}`, { signal: signalOf(options) })).items,
  scanCard: (code, options) => apiFetch<CardScanResult>("/memberships/scan", { method: "POST", body: { code }, signal: signalOf(options) }),
  activate: async (id) => (await apiFetch<{ membership: MembershipView }>(`/memberships/${id}/activate`, { method: "POST" })).membership,
  recordCardClaim: async (id, input) => (await apiFetch<{ membership: MembershipView }>(`/memberships/${id}/claim`, { method: "POST", body: input ?? {} })).membership,
  cardInfo: (id, options) => apiFetch<CardInfo>(`/memberships/${id}/card`, { signal: signalOf(options) }),
  cardAction: (id, input) => apiFetch<CardInfo>(`/memberships/${id}/card`, { method: "POST", body: input }),
  posStatus: (options) => apiFetch<PosListStatus>("/memberships/pos-list", { signal: signalOf(options) }),
  exportPosList: () => apiFetch<PosListFile>("/memberships/pos-list", { method: "POST" }),
  vipArea: (area, options) => apiFetch<VipView>(`/vip/${vipAreaPath(area)}`, { signal: signalOf(options) }),
  vipAct: (area, input) => apiFetch<VipActionResult>(`/vip/${vipAreaPath(area)}`, { method: "POST", body: input }),
  vipRequests: (options) => apiFetch<VipRequestsOverview>("/memberships/requests", { signal: signalOf(options) }),
  vipRequestAction: (input) => apiFetch<VipRequestResult>("/memberships/requests", { method: "POST", body: input }),
  uploadNotice: async ({ file }) => {
    const form = new FormData();
    form.set("file", file);
    return apiFetch<NoticeUploadResult>("/memberships/requests/notice", { method: "POST", form });
  },
  serviceCard: async (id, input) => (await apiFetch<{ membership: MembershipView }>(`/memberships/${id}/service`, { method: "POST", body: input })).membership,
  issueAppCode: (id, input) => apiFetch<AppCodeResult>(`/memberships/${id}/app-code`, { method: "POST", body: input }),
  issueFamilyCode: (id, input) => apiFetch<AppCodeResult>(`/memberships/${id}/family-access`, { method: "POST", body: input }),
  stopFamilyAccess: (id, input) => apiFetch<{ ok: true }>(`/memberships/${id}/family-access/stop`, { method: "POST", body: input }),
});

const stayPoints = (): Partial<StayPointsRepository> => ({
  list: async (options) => (await apiFetch<{ items: MembershipPoints[] }>("/stay-points", { signal: signalOf(options) })).items,
  venues: async (options) => (await apiFetch<{ items: StayPointsOverview["venues"] }>("/stay-points/venues", { signal: signalOf(options) })).items,
  memberReceipts: async (options) => (await apiFetch<{ items: MemberReceipt[] }>("/stay-points/receipts", { signal: signalOf(options) })).items,
  uploadPos: (input) => apiFetch<PosUploadResult>("/stay-points/pos-upload", { method: "POST", body: input }),
  latePayments: async (options) => (await apiFetch<{ items: LatePaymentRow[] }>("/stay-points/late", { signal: signalOf(options) })).items,
  lateAction: (input, options) => apiFetch<LatePaymentRow>("/stay-points/late", { method: "POST", body: input, signal: signalOf(options) }),
  act: (action, options) => apiFetch<MembershipPoints>("/stay-points/act", { method: "POST", body: action, signal: signalOf(options) }),
});

// F8: the audit history and the reconciliation decisions read and write through the API.
const audit = (): Partial<AuditRepository> => ({
  list: (query, options) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) params.set(key, String(value));
    const search = params.toString();
    return apiFetch<AuditPage>(`/audit${search ? `?${search}` : ""}`, { signal: signalOf(options) });
  },
  listActors: async (query, options) => {
    const surface = query?.surface ? `?surface=${query.surface}` : "";
    return (await apiFetch<{ items: AuditActorOption[] }>(`/audit/actors${surface}`, { signal: signalOf(options) })).items;
  },
});

const reconciliation = (): Partial<ReconciliationRepository> => ({
  sourceTotals: async (period, options) =>
    (await apiFetch<{ items: SourceTotal[] }>(`/reconciliation/totals?period=${encodeURIComponent(period)}`, { signal: signalOf(options) })).items,
  listEntries: async (options) => (await apiFetch<{ items: ReconciliationEntry[] }>("/reconciliation/entries", { signal: signalOf(options) })).items,
  record: async (input) => (await apiFetch<{ entry: ReconciliationEntry }>("/reconciliation/entries", { method: "POST", body: input })).entry,
  monthSwitchStatus: (month, options) =>
    apiFetch<MonthSwitchStatus>(`/reconciliation/switch?month=${encodeURIComponent(month)}`, { signal: signalOf(options) }),
  recordMonthSwitch: async (month) => (await apiFetch<{ signOff: MonthSwitchSignOff }>("/reconciliation/switch", { method: "POST", body: { month } })).signOff,
});

const bookings = (): BookingRepository => ({
  list: (options) => apiFetch<StaffBookings>("/bookings", { signal: signalOf(options) }),
  members: async (options) => (await apiFetch<{ items: BookingMember[] }>("/bookings/members", { signal: signalOf(options) })).items,
  memberPlan: (id, options) => apiFetch<BookingMemberPlan>(`/bookings/members/${encodeURIComponent(id)}`, { signal: signalOf(options) }),
  act: async (action) => { await apiFetch("/bookings/act", { method: "POST", body: action }); },
  changeSetup: async (action) => { await apiFetch("/bookings/setup", { method: "POST", body: action }); },
});

const oldRecords = (): OldRecordsRepository => ({
  overview: (options) => apiFetch<OldRecordsOverview>("/old-records", { signal: options?.signal }),
  batch: (id, options) => apiFetch<OldBatchView>(`/old-records/${encodeURIComponent(id)}`, { signal: options?.signal }),
  act: (input) => apiFetch<OldRecordsResult>("/old-records", { method: "POST", body: input }),
});

const NOT_IN_PILOT = [
  "memberQr", "redemption",
  "reservations", "promos",
] as const;

/** The repositories the real local backend serves (organization/access, sales network, accreditation, registration, customers, contracts, sales, receipts, members, catalog and export audit); the rest report "not connected yet". */
export function createHttpRepositories(): Repositories {
  const rest = Object.fromEntries(NOT_IN_PILOT.map((name) => [name, partial(name, {})]));
  return {
    ...rest,
    customers: partial("customers", customers()),
    contracts: partial("contracts", contracts()),
    sales: partial("sales", sales()),
    payments: partial("payments", payments()),
    members: partial("members", members()),
    accreditations: partial("accreditations", accreditations()),
    dataCleanup: partial("dataCleanup", dataCleanup()),
    registrations: partial("registrations", registrations()),
    products: partial("products", products()),
    tierLevels: partial("tierLevels", tierLevels()),
    igp: partial("igp", igp()),
    igpCatalog: partial("igpCatalog", igpCatalog()),
    reports: partial("reports", reports()),
    summaries: partial("summaries", summaries()),
    commissions: partial("commissions", commissions()),
    memberships: partial("memberships", memberships()),
    stayPoints: partial("stayPoints", stayPoints()),
    bookings: bookings(),
    oldRecords: oldRecords(),
    audit: partial("audit", audit()),
    reconciliation: partial("reconciliation", reconciliation()),
    experiences: partial("experiences", experiences()),
    referenceLists: partial("referenceLists", referenceLists()),
    outlets: partial("outlets", outlets()),
    departments: partial("departments", departments()),
    customRoles: partial("customRoles", customRoles()),
    roleAccess: partial("roleAccess", roleAccess()),
    staff: partial("staff", staff()),
    accounts: partial("accounts", accounts()),
  } as unknown as Repositories;
}
