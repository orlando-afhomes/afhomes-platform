"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ContractView } from "@/data/contracts/contract-repository";
import { toast } from "sonner";
import { Collapsible } from "@base-ui/react/collapsible";
import { ArrowLeft, ArrowRight, ArrowLeftRight, Banknote, CalendarClock, CalendarDays, CircleCheck, CreditCard, FileText, FileUp, Fingerprint, Handshake, HeartHandshake, Landmark, Layers, Mail, MapPin, Megaphone, MessageSquare, Paperclip, Pencil, Plus, Receipt, Save, Share2, ShieldCheck, Smartphone, Tag, TriangleAlert, UserCheck, UserPlus, UserRound, Users, WalletCards, X, type LucideIcon } from "lucide-react";
import { CustomerImageUploadError, CustomerValidationError } from "@/data/contracts/customer-repository";
import { useAccreditations, useCreateCustomerDraft, useCustomerNumberPreview, useMembers } from "@/data/queries";
import type { Customer } from "@/modules/customers/types";
import { useCorrectCustomer, useOperation, usePaymentSchemes, useRegisterCustomer, useUpdateCustomerDraft, useVipProducts } from "@/data/business-queries";
import { customerAttributionErrors, pendingAttributionMemberIds } from "@/modules/customers/attribution";
import { validateCustomerForSubmit } from "@/modules/customers/rules";
import { isEditableRegistration } from "@/modules/customers/review";
import { referralDateError, referralSummary } from "@/modules/customers/referral-number";
import { PAYMENT_METHODS, type PaymentMethod } from "@/modules/finance/types";
import { applicablePriceStatus, displayPriceFor } from "@/modules/vip/pricing";
import { buildSchedule } from "@/modules/contracts/rules";
import { supportedPrintTier } from "@/modules/contracts/print-data";
import { isSellableProduct, tierDisplayName } from "@/modules/vip/tier-options";
import type { VipTierCode } from "@/modules/vip/types";
import { manilaToday } from "@/shared/lib/dates";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL, readFileAsDataUrl } from "@/shared/lib/file-data";
import { formatPeso } from "@/shared/lib/money";
import { cn } from "@/shared/lib/utils";
import type { RadioCardOption } from "@/shared/components/modern/radio-group";
import { StepIndicator } from "@/shared/components/modern/step-indicator";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { CardGridSkeleton } from "@/shared/components/modern/skeletons";
import { maskGovIdNumber } from "@/shared/forms";
import { receiptNumberExample } from "@/shared/forms/example-text";
import { CheckboxField, FieldShell, RadioCardField, StandardDateField, TakePictureButton, TextField, describedBy, useFieldIds } from "@/shared/forms/modern";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { AppAlert } from "@/shared/components/modern/app-alert";
import { notify } from "@/shared/components/modern/app-toaster";
import {
  AddressSection,
  AttributionSection,
  CertificationsSection,
  ContactSection,
  EmploymentSection,
  GovernmentIdSection,
  IdentitySection,
  SecondaryHolderSection,
  SecondaryHolderToggle,
  SectionBlock,
  toDraft,
  toInput,
  type CustomerDraft,
  type CustomerErrors,
  type SetDraft,
} from "../components/customer-sections";
import { PlanCardImage, PlanSummary } from "../components/customer-summary";
import { NonStandardTermsFields, nonStandardTermsFromText, nonStandardTextErrors, type NonStandardTermsText } from "../components/terms-fields";
import { toCustomerImage, useCustomerIdImagePreview } from "../components/customer-preview";
import { useNewCustomerExit } from "../components/use-exit";
import { useContractHref } from "../components/use-href";
import { useWizardStepHistory } from "../components/use-history";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { PaymentOptionGrid, type PaymentOption } from "../components/payment-card";
import { schemeCardContent } from "../components/scheme-content";
import { VipCardChoiceGrid } from "../components/vip-choice";
import { ApplicationReprint, VipPrintControl } from "../documents/print-controls";
import { useAdminSidebar } from "../layouts/sidebar-context";

/** Every way out of the new-customer wizard that is not a link elsewhere lands here, never on a half-reset earlier step. */
const CUSTOMERS_HOME = "/admin/customers";
// Back shows no fill: just a border, with a light wash on hover. Save Draft is blue and Continue is green, so the three never share a color.
const PLAIN_ACTION = "tw:border-border tw:bg-transparent tw:hover:border-foreground/30 tw:hover:bg-muted";

const STEPS = ["VIP card", "Payment plan", "Customer", "Sales and consent", "Reservation", "Review"] as const;
const STEP_CARD = 0;
const STEP_PLAN = 1;
const STEP_CUSTOMER = 2;
const STEP_SALES = 3;
const STEP_RESERVATION = 4;
const STEP_REVIEW = 5;
const SUBMISSION_FEEDBACK = {
  "customer-submitted": {
    toast: "Customer submitted.",
    description: "The customer record is ready to view.",
  },
  "contract-prepared": {
    toast: "Application submitted and contract drafted.",
    description: "The contract was saved as a draft.",
  },
  "reservation-submitted": {
    toast: "Application submitted. The reservation fee is waiting for Finance verification.",
    description: "The reservation fee is awaiting Finance verification.",
  },
};

/** Validation keys that belong to each step, so Next only blocks on what the step shows. */
const STEP_KEYS: Record<number, string[]> = {
  [STEP_CARD]: ["vipPlan"],
  [STEP_PLAN]: ["paymentSchemeId", "contractClassification", "nonStandardPrice", "nonStandardMonths", "nonStandardReason"],
  [STEP_CUSTOMER]: ["firstName", "lastName", "dateOfBirth", "gender", "civilStatus", "mobileNumber", "address", "email", "citizenship", "tinNumber", "landline", "governmentIdNumber", "supplementaryHolder"],
  [STEP_SALES]: ["recommenderMemberId", "referrerMemberId", "referralDate", "referralReference", "ownerMemberId", "customerNumber", "consentDataPrivacy", "idReceivedCertified"],
};

const LEGACY_WIZARD_STORAGE_KEY = "afhomes.customer-wizard.v1";
const EMPTY_DRAFT = JSON.stringify(toDraft());
const DEFAULT_PAYMENT_METHOD: PaymentMethod = "Cash";

const METHOD_ICONS: Record<PaymentMethod, ReactNode> = {
  Cash: <Banknote className="tw:size-4" />,
  "Bank Transfer": <Landmark className="tw:size-4" />,
  GCash: <Smartphone className="tw:size-4" />,
  Maya: <Smartphone className="tw:size-4" />,
  Card: <CreditCard className="tw:size-4" />,
  Cheque: <WalletCards className="tw:size-4" />,
};
const SCHEME_ICONS = { cash: <Banknote className="tw:size-5" />, installment: <CalendarClock className="tw:size-5" />, move: <ArrowLeftRight className="tw:size-5" /> };

const CLASSIFICATION_OPTIONS: RadioCardOption<"S" | "N">[] = [
  { value: "S", label: "Standard (S)", description: "Standard contract terms.", icon: <Layers className="tw:size-4" /> },
  { value: "N", label: "Non-Standard (N)", description: "Terms require approval.", icon: <ShieldCheck className="tw:size-4" /> },
];

function pick(errors: CustomerErrors, keys: string[]): CustomerErrors {
  const out: CustomerErrors = {};
  for (const key of keys) if (errors[key]) out[key] = errors[key];
  return out;
}

function addressLine(draft: CustomerDraft) {
  const a = draft.address;
  return [a.street, a.barangay, a.city, a.province, a.postalCode].filter(Boolean).join(", ") || EMPTY;
}

function PriceConflictNote() {
  return (
    <p className="customer-application__price-warning tw:flex tw:items-start tw:gap-1.5 tw:rounded-md tw:border tw:border-warning/30 tw:bg-warning/10 tw:p-2 tw:text-xs tw:leading-snug">
      <TriangleAlert aria-hidden="true" className="tw:mt-0.5 tw:size-3.5 tw:shrink-0 tw:text-warning" />
      <span>Price under review: the contract sources disagree. Contract finalization stays on hold until the owner decides.</span>
    </p>
  );
}

const TONE_CLASSES = {
  brand: "tw:bg-primary/10 tw:text-primary",
  info: "tw:bg-info/10 tw:text-info",
  success: "tw:bg-success/10 tw:text-success",
  warning: "tw:bg-warning/10 tw:text-warning",
} as const;

/** One labelled answer in the review. `big` lifts money and other key figures; `status` shows the value as a colored badge. */
/** One review fact; the icon is required so every label keeps the same cue. */
function Row({ label, value, icon: Icon, big, status }: { label: string; value: ReactNode; icon: LucideIcon; big?: boolean; status?: "good" | "bad" | "info" }) {
  const statusClass = status === "good" ? "tw:bg-success/10 tw:text-success" : status === "bad" ? "tw:bg-destructive/10 tw:text-destructive" : "tw:bg-info/10 tw:text-info";
  return (
    <div className="tw:flex tw:min-w-0 tw:gap-3 tw:rounded-lg tw:bg-muted/40 tw:px-3 tw:py-2.5">
      <Icon aria-hidden="true" className="tw:mt-0.5 tw:size-4 tw:shrink-0 tw:text-muted-foreground" />
      <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
        <dt className="tw:text-xs tw:font-medium tw:tracking-wide tw:text-muted-foreground tw:uppercase">{label}</dt>
        {value ? (
          <dd className={cn("tw:min-w-0 tw:break-words", big ? "tw:text-lg tw:font-bold tw:text-primary" : "tw:text-sm tw:font-medium")}>
            {status ? <span className={cn("tw:inline-flex tw:items-center tw:rounded-full tw:px-2.5 tw:py-0.5 tw:text-xs tw:font-semibold", statusClass)}>{value}</span> : value}
          </dd>
        ) : (
          <dd className="tw:text-sm tw:text-muted-foreground">{EMPTY}</dd>
        )}
      </div>
    </div>
  );
}

function ReviewBlock({ title, icon: Icon, tone, onEdit, children }: { title: string; icon: LucideIcon; tone: keyof typeof TONE_CLASSES; onEdit: () => void; children: ReactNode }) {
  return (
    <SectionBlock
      title={title}
      icon={<Icon className="tw:size-5" />}
      iconTone={TONE_CLASSES[tone]}
      action={
        <Button type="button" variant="warning" size="sm" onClick={onEdit} aria-label={`Edit ${title}`}>
          <Pencil aria-hidden="true" className="tw:size-3.5" /> Edit
        </Button>
      }
    >
      <dl className="tw:grid tw:grid-cols-1 tw:gap-3 tw:sm:grid-cols-2">{children}</dl>
    </SectionBlock>
  );
}

export function CustomerApplicationWizard({ existing, purchase }: { existing?: Customer; purchase?: ContractView } = {}) {
  const router = useRouter();
  const contractHref = useContractHref();
  // Sellers hold only customers.draft: they start and save their own draft, and the office completes and submits it (doc 04 section 5).
  const canDraft = useOperation("customers.draft");
  const canManage = useOperation("customers.manage");
  const canPrintVip = useOperation("vip-documents.print");
  const canPrepare = useOperation("contracts.prepare");
  const canPay = useOperation("payments.submit");
  const products = useVipProducts();
  const schemes = usePaymentSchemes();
  const members = useMembers();
  const accreditations = useAccreditations();
  const create = useCreateCustomerDraft();
  const updateDraft = useUpdateCustomerDraft();
  const correct = useCorrectCustomer();
  const register = useRegisterCustomer();
  const primaryIdPreview = useCustomerIdImagePreview();
  const secondaryIdPreview = useCustomerIdImagePreview();

  const firstStep = purchase ? STEP_CUSTOMER : STEP_CARD;
  const [step, setStep] = useState(firstStep);
  const [draft, setDraft] = useState<CustomerDraft>(() => toDraft(existing));
  // The extra contract options stay open while the person compares them, and close once a standard term is chosen again.
  const [contractOptionsOpen, setContractOptionsOpen] = useState(draft.contractClassification === "N");
  // The next automatic Customer ID and the duplicate check of a typed one come from the server, not from the whole customer list.
  const numbering = useCustomerNumberPreview(draft.customerNumber ?? "", existing?.id);
  const [correcting, setCorrecting] = useState(false);
  const isSubmitted = existing != null && !isEditableRegistration(existing.status);
  // A registration sent back for fixes keeps the contract and reservation from its first submission; only the customer data is resubmitted.
  const resubmitting = existing?.status === "sent_back";
  const pendingOstIds = useMemo(() => {
    if (isSubmitted) return new Set<string>();
    if (!accreditations.isSuccess || accreditations.isFetching) return null;
    return pendingAttributionMemberIds(accreditations.data);
  }, [isSubmitted, accreditations.isSuccess, accreditations.isFetching, accreditations.data]);
  const [errors, setErrors] = useState<CustomerErrors>({});
  const [saving, setBusy] = useState(false);
  const [action, setAction] = useState<"draft" | "submit">("submit");
  const [submitted, setSubmitted] = useState(false);
  const busy = saving || submitted;

  const [method, setMethod] = useState<PaymentMethod>(DEFAULT_PAYMENT_METHOD);
  const [initialPaidDate] = useState(manilaToday);
  const [paidDate, setPaidDate] = useState(initialPaidDate);
  const [documentNo, setDocumentNo] = useState("");
  const [proofName, setProofName] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [nonStandardText, setNonStandardText] = useState<NonStandardTermsText>({ price: "", months: "", reason: "" });
  const [reservationErrors, setReservationErrors] = useState<Record<string, string | undefined>>({});
  const proofIds = useFieldIds();
  const schemeIds = useFieldIds();
  const classificationIds = useFieldIds();
  const { collapsed: sidebarCollapsed, setCollapsed: setSidebarCollapsed } = useAdminSidebar();
  const sidebarBefore = useRef<boolean | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const previousStep = useRef(step);
  const [focusTick, setFocusTick] = useState(0);
  const [proofKey, setProofKey] = useState(0);

  useEffect(() => {
    if (existing) return;
    try {
      sessionStorage.removeItem(LEGACY_WIZARD_STORAGE_KEY);
    } catch {
      // Storage may be unavailable.
    }
  }, [existing]);

  const hasReservationChanges = method !== DEFAULT_PAYMENT_METHOD || paidDate !== initialPaidDate || Boolean(documentNo || proofName || accepted || nonStandardText.price || nonStandardText.months || nonStandardText.reason);
  const hasIdPreview = Boolean(primaryIdPreview.value || secondaryIdPreview.value);
  const dirty = JSON.stringify(draft) !== EMPTY_DRAFT || hasReservationChanges || hasIdPreview;
  const exit = useNewCustomerExit({
    enabled: !existing && !submitted,
    dirty,
    busy,
    navigate: router.push,
  });
  // The step is in the address, so browser Back and Forward move between steps; Back out of the wizard raises the same prompt.
  const correctionSteps = [STEP_CUSTOMER, STEP_SALES, STEP_REVIEW];
  const stepIndex = purchase ? correctionSteps.indexOf(step) : step;
  const stepAt = (index: number) => purchase ? correctionSteps[index] ?? firstStep : index;
  const { allowExit } = useWizardStepHistory({ step: stepIndex, onStep: (index) => setStep(stepAt(index)), guarded: !existing && !submitted && dirty, requestExit: exit.requestExit, onLeave: () => router.replace(CUSTOMERS_HOME) });

  // Each new step starts at the top of the form, below the sticky header.
  useEffect(() => {
    if (previousStep.current !== step) rootRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    previousStep.current = step;
  }, [step]);

  // After a failed Continue, move focus to the first invalid field.
  useEffect(() => {
    if (focusTick === 0) return;
    const invalid = rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const target = invalid?.matches('[role="radiogroup"]') ? invalid.querySelector<HTMLElement>('[role="radio"]:not([aria-disabled="true"]):not([data-disabled])') : invalid;
    target?.focus();
    target?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [focusTick]);

  // The sidebar collapses once a card is chosen; leaving the wizard restores what it was.
  useEffect(
    () => () => {
      if (sidebarBefore.current !== null) setSidebarCollapsed(sidebarBefore.current);
    },
    [setSidebarCollapsed],
  );

  const set: SetDraft = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  /** The form input plus any Government ID images chosen in this session (browser-memory data URLs). */
  const customerInput = (saveAsDraft = false) => {
    const input = toInput(draft, { saveAsDraft });
    const primaryImage = toCustomerImage(primaryIdPreview);
    const secondaryImage = toCustomerImage(secondaryIdPreview);
    return {
      ...input,
      ...(primaryImage ? { governmentIdImage: primaryImage } : {}),
      ...(secondaryImage && input.supplementaryHolder
        ? { supplementaryHolder: { ...input.supplementaryHolder, governmentIdImage: secondaryImage } }
        : {}),
    };
  };
  const purchaseProduct = purchase && products.data?.find((item) => item.code === purchase.productCode);
  const purchaseCard = purchase && (purchaseProduct?.name || tierDisplayName(purchase.productCode, products.data) || purchase.productCode);
  const sellableProducts = (products.data ?? []).filter((item) => isSellableProduct(item));
  const product = sellableProducts.find((item) => item.code === draft.vipPlan);
  const scheme = (schemes.data ?? []).find((item) => item.id === draft.paymentSchemeId);
  const supplementaryAllowed = Boolean(product && product.supplementaryHolders > 0);
  const reservationCentavos = scheme?.reservationCentavos ?? null;
  // Doc 05 §10.2: staff who prepare the contract enter the Non-Standard price, monthly payments and reason here.
  const standardSchedule = product && scheme ? buildSchedule(product, scheme) : null;
  const asksNonStandard = !purchase && canPrepare && !resubmitting && draft.contractClassification === "N" && standardSchedule != null && standardSchedule.errors.length === 0;
  const sellers = (members.data ?? []).map((member) => ({ value: member.id, label: member.displayName }));
  const steps = purchase ? ["Customer Details", "Sales and Consent", ...(canManage ? ["Review"] : [])] : canManage ? STEPS : STEPS.slice(0, STEP_SALES + 1);
  const lastStep = canManage ? STEP_REVIEW : STEP_SALES;


  const attributionErrors = customerAttributionErrors(draft, pendingOstIds);
  const nonStandardErrors = (): CustomerErrors => {
    if (!asksNonStandard) return {};
    const found = nonStandardTextErrors(nonStandardText, reservationCentavos ?? 0);
    // Only real messages become keys: the step check blocks on any key, even an undefined one.
    const errors: CustomerErrors = {};
    if (found.price) errors.nonStandardPrice = found.price;
    if (found.months) errors.nonStandardMonths = found.months;
    if (found.reason) errors.nonStandardReason = found.reason;
    return errors;
  };
  // A resumed draft may hold a card that was retired or sent back to draft since it was saved.
  const stalePlanErrors = (): CustomerErrors => (draft.vipPlan && products.data && !product ? { vipPlan: "This card is no longer available. Choose another card." } : {});
  const allErrors = (saveAsDraft = false): CustomerErrors => {
    const fieldErrors = validateCustomerForSubmit(toInput(draft), numbering.data?.taken && draft.customerNumber?.trim() ? [{ id: "another-customer", customerNumber: draft.customerNumber.trim() } as Customer] : [], existing?.id, supplementaryAllowed);
    if (purchase) {
      delete fieldErrors.vipPlan;
      delete fieldErrors.paymentSchemeId;
      delete fieldErrors.contractClassification;
    }
    return {
      ...fieldErrors,
      ...(purchase ? {} : stalePlanErrors()),
      ...(saveAsDraft ? {} : attributionErrors),
      ...(() => {
        if (saveAsDraft || !canManage || !draft.ownerMemberId || draft.ownerMemberId !== (draft.referrerMemberId || draft.recommenderMemberId)) return {};
        const problem = referralDateError(draft.referralDate, manilaToday(), draft.referralReference);
        return problem ? { referralDate: problem } : {};
      })(),
      ...(saveAsDraft ? {} : nonStandardErrors()),
    };
  };

  const reportAttributionErrors = (fieldErrors: CustomerErrors) => {
    const message = fieldErrors.recommenderMemberId ?? fieldErrors.referrerMemberId;
    if (!message) return false;
    setStep(STEP_SALES);
    setFocusTick((tick) => tick + 1);
    toast.error(message);
    return true;
  };

  const handleAttributionFailure = (failure: unknown) => {
    if (!(failure instanceof CustomerValidationError) || !reportAttributionErrors(failure.errors)) return false;
    void accreditations.refetch();
    return true;
  };

  const choosePlan = (code: VipTierCode) => {
    const next = sellableProducts.find((item) => item.code === code);
    if (!(next && next.supplementaryHolders > 0)) secondaryIdPreview.onClear();
    const keepScheme = (schemes.data ?? []).some((item) => item.id === draft.paymentSchemeId && item.applicableTiers.includes(code));
    setDraft((current) => ({
      ...current,
      vipPlan: code,
      paymentSchemeId: keepScheme ? current.paymentSchemeId : "",
      ...(next && next.supplementaryHolders > 0
        ? {}
        : {
            secEnabled: false,
            secPrefix: "",
            secFirstName: "",
            secMiddleName: "",
            secNoMiddleName: false,
            secLastName: "",
            secSuffix: "",
            secGender: "",
            secCivilStatus: "",
            secDateOfBirth: "",
            secMobileNumber: "",
            secEmail: "",
            secAddress: { street: "", province: "", city: "", barangay: "", postalCode: "" },
            secGovernmentIdType: "",
            secGovernmentIdNumber: "",
            secCitizenship: "",
            secCitizenshipCodes: [],
            secTinNumber: "",
            secLandline: "",
            secOccupation: "",
            secBusinessIndustry: "",
            secEmployedPosition: "",
            secOfficeAddress: { street: "", municipality: "", province: "", postalCode: "" },
          }),
    }));
    setErrors((current) => ({ ...current, vipPlan: undefined }));
  };

  // Moves to `target`. Going back is always allowed; going forward validates every
  // step on the way and stops at the first one with problems.
  const goTo = (target: number) => {
    if (target <= step) {
      setStep(target);
      return;
    }
    const all = allErrors();
    for (let index = stepIndex; stepAt(index) < target; index += 1) {
      const from = stepAt(index);
      const found = pick(all, STEP_KEYS[from] ?? []);
      const blocked = Object.keys(found).length > 0 || (from === STEP_RESERVATION && Object.keys(all).length > 0);
      if (blocked) {
        const failingKey = Object.keys(found)[0] ?? Object.keys(all)[0];
        // A step can block on a field it does not render (Reservation checks the
        // whole form). Point at the step that owns the first failing field and
        // show its own message, so Continue is never silent.
        const owningStep = failingKey
          ? Number(Object.keys(STEP_KEYS).find((index) => STEP_KEYS[Number(index)].includes(failingKey)) ?? from)
          : from;
        setErrors(failingKey ? { ...found, [failingKey]: all[failingKey] } : found);
        setStep(owningStep);
        // Normal steps already highlight their own fields; only the cross-step
        // case (Reservation validating the whole form) needs the message read out.
        toast.error(Object.keys(found).length > 0 ? "Complete the highlighted fields to continue." : (all[failingKey ?? ""] ?? "Complete the highlighted fields to continue."));
        setFocusTick((tick) => tick + 1);
        return;
      }
    }
    setErrors({});
    if (step === STEP_CARD) {
      if (sidebarBefore.current === null) sidebarBefore.current = sidebarCollapsed;
      setSidebarCollapsed(true);
    }
    setStep(target);
  };

  const next = () => goTo(stepAt(stepIndex + 1));

  // Opening a saved draft (or a registration sent back) lands on the first step that still has missing or invalid data,
  // with that step's fields highlighted, instead of always starting at the card choice.
  const resumedAt = useRef(false);
  useEffect(() => {
    if (!existing || isSubmitted || resumedAt.current) return;
    if (!products.data || numbering.isPending || pendingOstIds === null) return;
    resumedAt.current = true;
    const all = allErrors();
    const owner = (key: string) => Number(Object.keys(STEP_KEYS).find((index) => STEP_KEYS[Number(index)].includes(key)));
    const owners = Object.keys(all).map(owner).filter((index) => Number.isFinite(index));
    const target = owners.length > 0 ? Math.min(...owners) : Object.keys(all).length > 0 ? Math.min(STEP_RESERVATION, lastStep) : lastStep;
    if (target <= STEP_CARD) return;
    if (sidebarBefore.current === null) sidebarBefore.current = sidebarCollapsed;
    /* eslint-disable react-hooks/set-state-in-effect -- one-time jump once the loaded data shows where the draft is incomplete */
    setSidebarCollapsed(true);
    setErrors(pick(all, STEP_KEYS[target] ?? []));
    setStep(target);
    setFocusTick((tick) => tick + 1);
    /* eslint-enable react-hooks/set-state-in-effect */
    // Runs once when the data it needs has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing, isSubmitted, products.data, numbering.isPending, pendingOstIds]);

  const applicationDraft = () => {
    if (!product || !supportedPrintTier(product.code) || !scheme) return;
    const customer = toInput(draft);
    // These numbers are not printed, and image attachments are not part of a draft PDF request.
    return {
      customer: { ...customer, governmentIdNumber: undefined, supplementaryHolder: customer.supplementaryHolder ? { ...customer.supplementaryHolder, governmentIdNumber: undefined } : customer.supplementaryHolder },
      customerId: existing?.id,
      tierCode: product.code,
      priceCentavos: asksNonStandard ? nonStandardTermsFromText(nonStandardText).priceCentavos : displayPriceFor(product, scheme),
      schemeLabel: scheme.label,
    };
  };

  const chooseProof = (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      setReservationErrors((current) => ({ ...current, proof: `Choose a file up to ${MAX_UPLOAD_LABEL}.` }));
      setProofKey((key) => key + 1);
      return;
    }
    setProofName(file.name);
    setProofFile(file);
    setReservationErrors((current) => ({ ...current, proof: undefined }));
  };

  const resetNewApplication = () => {
    setStep(STEP_CARD);
    setDraft(toDraft());
    setErrors({});
    setFocusTick(0);
    setMethod(DEFAULT_PAYMENT_METHOD);
    setPaidDate(initialPaidDate);
    setDocumentNo("");
    setProofName("");
    setProofFile(null);
    setProofKey((key) => key + 1);
    setAccepted(false);
    setNonStandardText({ price: "", months: "", reason: "" });
    setReservationErrors({});
    primaryIdPreview.onClear();
    secondaryIdPreview.onClear();
  };

  const saveDraft = async (leave?: () => void) => {
    if (busy) return;
    const input = customerInput(true);
    setBusy(true);
    setAction("draft");
    try {
      const saved = existing
        ? await updateDraft.mutateAsync({ id: existing.id, input })
        : await create.mutateAsync(input);
      if (!existing) {
        allowExit();
        resetNewApplication();
      }
      toast.success("Draft saved.");
      exit.dismiss();
      if (leave) leave();
      else router.push(`/admin/customers/${saved.id}`);
    } catch (failure) {
      exit.dismiss();
      if (failure instanceof CustomerImageUploadError) {
        // The draft exists on the server; continue from it so a retry cannot create a second draft.
        notify.warning("Draft saved; image not uploaded.", failure.message.replace(/^The draft was saved, but its ID image could not be uploaded:\s*/, ""));
        if (!existing) {
          if (leave) leave();
          else router.replace(`/admin/customers/${failure.customerId}/edit`);
        }
        return;
      }
      const handled = handleAttributionFailure(failure);
      if (failure instanceof CustomerValidationError && !handled) {
        // Save Draft returns the same field errors as Submit: highlight them and open the first
        // failing step, so a rejected draft never reads as a vague "review the fields" toast.
        const fieldErrors = Object.fromEntries(Object.entries(failure.errors).filter(([, message]) => Boolean(message)));
        const firstKey = Object.keys(fieldErrors)[0];
        if (firstKey) {
          const owningStep = Number(Object.keys(STEP_KEYS).find((index) => STEP_KEYS[Number(index)].includes(firstKey)) ?? step);
          setErrors(fieldErrors);
          setStep(Number.isFinite(owningStep) ? owningStep : step);
          setFocusTick((tick) => tick + 1);
        }
      }
      if (!handled) notify.actionError(failure, "Save failed.");
    } finally {
      setBusy(false);
    }
  };

  const submitApplication = async () => {
    if (busy) return;
    // Editing a submitted customer is an audited correction: collect the reason
    // first. Reservation evidence and acceptance belong to the original sale and
    // are not re-required for a data correction.
    if (isSubmitted) {
      setCorrecting(true);
      return;
    }
    if (reportAttributionErrors(attributionErrors)) return;
    const found: Record<string, string | undefined> = {};
    if (canPrepare && !resubmitting && !accepted) found.accepted = "Confirm that the customer accepted the payment schedule.";
    if (canPrepare && !resubmitting && canPay && reservationCentavos) {
      if (!proofName) found.proof = "Attach the proof of the reservation fee payment.";
      if (paidDate > manilaToday()) found.paidDate = "The payment date cannot be in the future.";
    }
    setReservationErrors(found);
    if (Object.keys(found).length > 0) {
      // Acceptance is checked on Review; proof, date, and reference live on the
      // Reservation step. Go where the failing control is, and always say what
      // is missing so Submit never appears to do nothing.
      const onlyAcceptance = Object.keys(found).every((key) => key === "accepted");
      if (!onlyAcceptance) setStep(STEP_RESERVATION);
      toast.error(Object.values(found)[0] ?? "Complete the highlighted fields to continue.");
      return;
    }

    setBusy(true);
    setAction("submit");
    try {
      // Read at submit so a quick click never races the file read.
      const proofDataUrl = proofFile ? await readFileAsDataUrl(proofFile) : null;
      const result = await register.mutateAsync({
        customer: customerInput(),
        draftId: existing?.id,
        contract: canPrepare && scheme && !resubmitting ? {
          schemeId: scheme.id,
          customerAccepted: accepted,
          ...(asksNonStandard ? { nonStandardTerms: nonStandardTermsFromText(nonStandardText) } : {}),
          reservation: canPay && reservationCentavos
            ? {
                amountCentavos: reservationCentavos,
                method,
                paidDate,
                documentNo: method === "Cash" ? null : documentNo.trim() || null,
                evidenceFileName: proofName || null,
                evidenceDataUrl: proofDataUrl,
              }
            : undefined,
        } : undefined,
      });

      primaryIdPreview.onClear();
      secondaryIdPreview.onClear();
      let successMessage: string | undefined;
      switch (result.status) {
        case "draft-kept": {
          const attributionMessage = result.errors.recommenderMemberId ?? result.errors.referrerMemberId;
          if (attributionMessage) {
            void accreditations.refetch();
            if (existing && reportAttributionErrors(result.errors)) return;
          }
          router.replace(`/admin/customers/${result.customerId}/edit`);
          toast.error(attributionMessage ?? "The application has incomplete fields. Your draft was kept.");
          return;
        }
        case "customer-submitted":
        case "contract-prepared":
        case "reservation-submitted":
          if ("submitError" in result && result.submitError) {
            toast.error(`The application was saved, but the contract was not submitted: ${result.submitError} Open the contract to submit it.`);
            break;
          }
          if (existing) toast.success(SUBMISSION_FEEDBACK[result.status].toast);
          else successMessage = SUBMISSION_FEEDBACK[result.status].description;
          break;
        case "contract-failed":
        case "reservation-failed":
          toast.error(`The customer was submitted, but the next step failed: ${result.error instanceof Error ? result.error.message : "Request failed."} Continue from the customer page.`);
          break;
      }
      if (successMessage) {
        allowExit();
        resetNewApplication();
        setSubmitted(true);
        notify.success("Application submitted.", successMessage);
        router.replace("/admin/customers");
        return;
      }
      router.push(`/admin/customers/${result.customerId}`);
    } catch (failure) {
      if (!handleAttributionFailure(failure)) notify.actionError(failure, "Submit failed.");
    } finally {
      setBusy(false);
    }
  };

  const schemeOptions: PaymentOption<string>[] = (schemes.data ?? [])
    .filter((item) => product && item.applicableTiers.includes(product.code))
    .map((item) => {
      const content = schemeCardContent(item, product);
      return {
        value: item.id,
        label: item.commercialStatus === "configured" ? item.label : `${item.label} (terms pending)`,
        sub: content.total ? `${content.total} total` : undefined,
        icon: SCHEME_ICONS[item.category],
        disabled: item.availability !== "available",
        pill: content.pill ?? undefined,
        pillIcon: content.pill ? (
          item.category === "cash" ? (
            <Banknote aria-hidden className="tw:size-3.5" />
          ) : (
            <CalendarClock aria-hidden className="tw:size-3.5" />
          )
        ) : undefined,
      };
    });

  const reviewErrors = step === STEP_REVIEW ? allErrors() : {};
  const showPrint = canPrintVip && step === STEP_REVIEW && !existing?.restricted;
  const hasUnsavedApplication = showPrint && (!existing || JSON.stringify(draft) !== JSON.stringify(toDraft(existing)) || Boolean(nonStandardText.price));
  const printDraft = hasUnsavedApplication && Object.keys(reviewErrors).length === 0 ? applicationDraft() : undefined;
  const savedPrintTier = purchase?.productCode ?? existing?.vipPlan;
  const savedPrintAvailable = existing && savedPrintTier && supportedPrintTier(savedPrintTier) && (purchase || existing.paymentSchemeId);
  const reviewErrorList = Object.values(reviewErrors).filter(Boolean) as string[];
  const priceConflict = product != null && applicablePriceStatus(product, scheme) === "conflict";

  if (!canDraft) return <InfoNote title="View Only">This account cannot create or edit customers.</InfoNote>;
  return (
    <div ref={rootRef} className={cn("customer-application tw:scroll-mt-20 tw:gap-6", step > STEP_CARD ? "tw:grid tw:grid-cols-1 tw:lg:grid-cols-[20rem_minmax(0,1fr)] tw:lg:items-start" : "tw:flex tw:flex-col")}>
      {purchase ? (
        <Card className="tw:gap-4 tw:border-primary/20 tw:bg-primary/5 tw:p-4">
          <div className="tw:flex tw:items-center tw:gap-3">
            <PlanCardImage code={purchase.productCode} colorKey={purchaseProduct?.tierColorKey} className="tw:w-24 tw:shrink-0" />
            <div className="tw:min-w-0">
              <h2 className="tw:text-sm tw:font-medium tw:text-muted-foreground">Existing Contract</h2>
              <p className="tw:text-lg tw:font-semibold tw:text-primary">{purchaseCard}</p>
            </div>
          </div>
          <dl className="tw:grid tw:grid-cols-2 tw:gap-3 tw:border-t tw:border-border tw:pt-3 tw:text-sm">
            <div><dt className="tw:text-muted-foreground">Payment Plan</dt><dd className="tw:font-semibold">{purchase.schemeLabel ?? EMPTY}</dd></div>
            <div><dt className="tw:text-muted-foreground">Contract Type</dt><dd className="tw:font-semibold">{purchase.classification === "N" ? "Non-Standard (N)" : "Standard (S)"}</dd></div>
          </dl>
          <Link href={contractHref(purchase.id)} className={buttonVariants({ variant: "outline", className: "tw:min-h-11 tw:justify-between" })}>
            Open Contract <ArrowRight aria-hidden="true" />
          </Link>
        </Card>
      ) : step > STEP_CARD && product ? <PlanSummary product={product} scheme={scheme} onChange={() => setStep(STEP_CARD)} /> : null}
      <div className="customer-application__main tw:flex tw:min-w-0 tw:flex-col tw:gap-5">
      {step > STEP_CARD ? (
        <>
          <div className="tw:flex tw:flex-col tw:gap-1.5 tw:lg:hidden">
            <p className="tw:text-sm tw:font-medium">
              {steps[stepIndex]}
            </p>
            <div role="progressbar" aria-label={purchase ? "Correction progress" : "Application progress"} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={stepIndex + 1} className="tw:h-1.5 tw:rounded-full tw:bg-border">
              <div className="tw:h-full tw:rounded-full tw:bg-primary tw:transition-[width] tw:motion-reduce:transition-none" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} />
            </div>
          </div>
          <StepIndicator steps={steps} current={stepIndex} onStepClick={(index) => goTo(stepAt(index))} className="tw:hidden tw:lg:flex" />
        </>
      ) : null}

      {!purchase && step === STEP_CARD ? (
        <section aria-label="Choose a VIP card" className="vip-card-step tw:flex tw:flex-col tw:gap-4">
          <div>
            <div className="vip-card-step__heading tw:flex tw:items-center tw:gap-3">
              <span aria-hidden="true" className="tw:flex tw:size-7 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-primary tw:text-sm tw:font-semibold tw:text-primary-foreground">
                1
              </span>
              <h2 className="tw:shrink-0 tw:text-lg tw:font-semibold tw:text-primary">Choose a VIP Card</h2>
              <span aria-hidden="true" className="tw:h-px tw:flex-1 tw:bg-border" />
            </div>
          </div>
          {products.isLoading ? (
            <div role="status" aria-busy="true"><span className="tw:sr-only">Loading VIP cards…</span><CardGridSkeleton cards={3} /></div>
          ) : (
            <VipCardChoiceGrid products={sellableProducts} schemes={schemes.data ?? []} value={(draft.vipPlan || "") as VipTierCode | ""} onChange={choosePlan} invalid={Boolean(errors.vipPlan ?? stalePlanErrors().vipPlan)} />
          )}
          {!purchase && (errors.vipPlan ?? stalePlanErrors().vipPlan) ? (
            <p role="alert" className="tw:text-sm tw:text-destructive">
              {errors.vipPlan ?? stalePlanErrors().vipPlan}
            </p>
          ) : null}
        </section>
      ) : null}

      {!purchase && step === STEP_PLAN ? (
        <div className="tw:flex tw:flex-col tw:gap-4">
          <SectionBlock title="Payment Plan" icon={<Banknote className="tw:size-4" />}>
            <FieldShell ids={schemeIds} label="Payment plan" required error={errors.paymentSchemeId} labelFor={false}>
              <PaymentOptionGrid label="Payment plan" value={draft.paymentSchemeId || undefined} onChange={(value: string) => set("paymentSchemeId", value)} options={schemeOptions} columns="three" describedBy={describedBy(schemeIds, errors.paymentSchemeId)} invalid={Boolean(errors.paymentSchemeId)} />
            </FieldShell>
          </SectionBlock>
          <SectionBlock title="Contract Terms" icon={<FileText className="tw:size-4" />}>
            <FieldShell ids={classificationIds} label="Contract type" required error={errors.contractClassification} labelFor={false}>
              <div className="tw:grid tw:grid-cols-1 tw:items-start tw:gap-3 tw:sm:grid-cols-2">
              <PaymentOptionGrid label="Contract type" value={(draft.contractClassification || "S") as "S" | "N"} onChange={(value: "S" | "N") => { set("contractClassification", value); if (value !== "N") setContractOptionsOpen(false); }} options={CLASSIFICATION_OPTIONS.filter((option) => option.value === "S").map((option) => ({ value: option.value, label: option.label, icon: option.icon }))} columns="two" className="tw:sm:grid-cols-1" describedBy={describedBy(classificationIds, errors.contractClassification)} invalid={Boolean(errors.contractClassification)} />
              <Collapsible.Root open={contractOptionsOpen} onOpenChange={setContractOptionsOpen}>
                <Collapsible.Trigger className="tw:group tw:flex tw:min-h-[4.75rem] tw:w-full tw:cursor-pointer tw:items-center tw:gap-3 tw:rounded-xl tw:border-2 tw:border-dashed tw:border-border tw:bg-muted/30 tw:p-4 tw:text-left tw:text-sm tw:font-medium tw:text-foreground tw:transition-colors tw:hover:border-primary/50 tw:hover:bg-primary/5 tw:focus-visible:outline-none tw:focus-visible:ring-2 tw:focus-visible:ring-ring">
                  <span className="tw:grid tw:size-9 tw:shrink-0 tw:place-items-center tw:rounded-lg tw:bg-primary/10 tw:text-primary"><Plus className="tw:size-4 tw:transition-transform tw:duration-300 tw:ease-out tw:group-data-panel-open:rotate-45 tw:motion-reduce:transition-none" aria-hidden="true" /></span>
                  <span className="tw:group-data-panel-open:hidden">More contract options</span>
                  <span className="tw:hidden tw:group-data-panel-open:inline">Hide contract options</span>
                </Collapsible.Trigger>
                <Collapsible.Panel className="contract-options-panel tw:h-(--collapsible-panel-height) tw:overflow-clip tw:transition-[height,opacity] tw:duration-300 tw:ease-out tw:data-starting-style:h-0 tw:data-starting-style:opacity-0 tw:data-ending-style:h-0 tw:data-ending-style:opacity-0 tw:motion-reduce:transition-none">
                  <div className="tw:pt-3">
                    <PaymentOptionGrid label="Additional contract terms" value={(draft.contractClassification === "N" ? "N" : undefined)} onChange={() => set("contractClassification", "N")} options={CLASSIFICATION_OPTIONS.filter((option) => option.value === "N").map((option) => ({ value: option.value, label: option.label, icon: option.icon }))} columns="two" className="tw:sm:grid-cols-1" />
                  </div>
                </Collapsible.Panel>
              </Collapsible.Root>
              </div>
            </FieldShell>
            {asksNonStandard && standardSchedule ? (
              <NonStandardTermsFields value={nonStandardText} onChange={setNonStandardText} standard={standardSchedule} reservationCentavos={reservationCentavos ?? 0} errors={{ price: errors.nonStandardPrice, months: errors.nonStandardMonths, reason: errors.nonStandardReason }} />
            ) : null}
          </SectionBlock>
          {priceConflict ? <PriceConflictNote /> : null}
        </div>
      ) : null}

      {step === STEP_CUSTOMER ? (
        <div className="tw:flex tw:flex-col tw:gap-4">
          <IdentitySection draft={draft} set={set} errors={errors} />
          <AddressSection draft={draft} set={set} errors={errors} />
          <ContactSection draft={draft} set={set} errors={errors} newApplication={!existing} />
          <GovernmentIdSection draft={draft} set={set} errors={errors} idPreview={existing ? undefined : primaryIdPreview} />
          <EmploymentSection draft={draft} set={set} errors={errors} />
          <SecondaryHolderToggle visible={supplementaryAllowed} enabled={draft.secEnabled} onChange={(enabled) => {
            if (!enabled) secondaryIdPreview.onClear();
            set("secEnabled", enabled);
          }} />
          {supplementaryAllowed && draft.secEnabled ? (
            <SecondaryHolderSection draft={draft} set={set} errors={errors} newApplication={!existing} idPreview={existing ? undefined : secondaryIdPreview} />
          ) : null}
        </div>
      ) : null}

      {step === STEP_SALES ? (
        <div className="tw:flex tw:flex-col tw:gap-4">
          <AttributionSection
            draft={draft}
            set={set}
            errors={errors}
            members={members.data ?? []}
            nextCustomerNumber={numbering.data?.next ?? null}
            pendingOstIds={pendingOstIds}
            accreditationLoading={accreditations.isFetching}
            office={canManage}
          />
          <CertificationsSection draft={draft} set={set} errors={errors} />
        </div>
      ) : null}

      {step === STEP_REVIEW ? (
        <div className="tw:flex tw:flex-col tw:gap-4">
          <div>
            <h2 className="tw:text-lg tw:font-semibold">Review the Application</h2>
            <p className="tw:text-sm tw:text-muted-foreground">Check every detail before continuing. Use Edit to change a section.</p>
          </div>
          {reviewErrorList.length === 0 ? (
            <p role="status" className="tw:flex tw:items-center tw:gap-2 tw:rounded-xl tw:border tw:border-success/30 tw:bg-success/10 tw:px-4 tw:py-3 tw:text-sm tw:font-medium tw:text-success">
              <CircleCheck aria-hidden="true" className="tw:size-5 tw:shrink-0" /> Everything required is filled in. Check the details, then continue.
            </p>
          ) : null}
          {reviewErrorList.length > 0 ? (
            <InfoNote title="Fix These Before Continuing">
              <ul className="tw:list-disc tw:pl-5">{reviewErrorList.map((message) => <li key={message}>{message}</li>)}</ul>
            </InfoNote>
          ) : null}
          {!purchase ? <ReviewBlock title="VIP Card and Payment Plan" icon={CreditCard} tone="brand" onEdit={() => setStep(STEP_CARD)}>
            <Row label="VIP card" value={product?.name ?? ""} icon={CreditCard} />
            <Row label="Price" value={product ? formatPeso(displayPriceFor(product, scheme)) : ""} icon={Banknote} big />
            <Row label="Payment plan" value={scheme?.label} icon={WalletCards} />
            <Row label="Contract type" icon={FileText} status={draft.contractClassification === "N" ? "bad" : "info"} value={draft.contractClassification === "N" ? "Non-Standard (N), needs Administrator approval and Finance confirmation" : draft.contractClassification === "S" ? "Standard (S)" : ""} />
            {asksNonStandard ? <Row label="Non-Standard price" value={nonStandardText.price ? `₱${nonStandardText.price}` : ""} icon={Tag} /> : null}
            {asksNonStandard ? <Row label="Monthly payments" value={nonStandardText.months} icon={CalendarDays} /> : null}
            {asksNonStandard ? <Row label="Reason" value={nonStandardText.reason} icon={MessageSquare} /> : null}
          </ReviewBlock> : null}
          {!purchase && priceConflict ? <PriceConflictNote /> : null}
          <ReviewBlock title="Customer" icon={UserRound} tone="info" onEdit={() => setStep(STEP_CUSTOMER)}>
            <Row label="Name" icon={UserRound} value={[draft.firstName, draft.noMiddleName ? "" : draft.middleName, draft.lastName, draft.suffix].filter(Boolean).join(" ")} />
            <Row label="Gender" value={draft.gender} icon={UserRound} />
            <Row label="Civil status" value={draft.civilStatus} icon={HeartHandshake} />
            <Row label="Date of birth" value={draft.dateOfBirth} icon={CalendarClock} />
            <Row label="Mobile number" value={draft.mobileNumber} icon={Smartphone} />
            <Row label="Email" value={draft.email} icon={Mail} />
            <Row label="Address" value={addressLine(draft)} icon={MapPin} />
            <Row label="Government ID" icon={ShieldCheck} value={[draft.governmentIdType, draft.governmentIdNumber ? maskGovIdNumber(draft.governmentIdNumber) : null].filter(Boolean).join(" · ")} />
          </ReviewBlock>
          <ReviewBlock title="Sales and Consent" icon={Handshake} tone="success" onEdit={() => setStep(STEP_SALES)}>
            {supplementaryAllowed ? <Row label="Extra cardholder" value={[draft.secFirstName, draft.secNoMiddleName ? "" : draft.secMiddleName, draft.secLastName, draft.secSuffix].filter(Boolean).join(" ")} icon={Users} /> : null}
            <Row label="Closing seller" value={sellers.find((item) => item.value === draft.ownerMemberId)?.label} icon={UserCheck} />
            <Row label="Referrer / VIP Recommender" value={sellers.find((item) => item.value === (draft.referrerMemberId || draft.recommenderMemberId))?.label} icon={UserPlus} />
            {draft.ownerMemberId && draft.ownerMemberId === (draft.referrerMemberId || draft.recommenderMemberId)
              ? <Row label="Referral" value={referralSummary(draft.referralReference, draft.referralDate)} icon={Share2} />
              : null}
            <Row label="Acquisition channel" value={draft.acquisitionChannel} icon={Megaphone} />
            <Row label="Customer ID" value={draft.customerNumber} icon={Fingerprint} />
            <Row label="Data privacy consent" status={draft.consentDataPrivacy ? "good" : "bad"} value={draft.consentDataPrivacy ? "Certified" : "Not certified"} icon={ShieldCheck} />
            <Row label="Government ID received" status={draft.idReceivedCertified ? "good" : "bad"} value={draft.idReceivedCertified ? "Certified" : "Not certified"} icon={ShieldCheck} />
          </ReviewBlock>
          {!purchase ? <ReviewBlock title="Reservation and Acceptance" icon={Receipt} tone="warning" onEdit={() => setStep(STEP_RESERVATION)}>
            <Row label="Payment plan" value={scheme?.label} icon={WalletCards} />
            <Row label="Reservation fee" value={reservationCentavos ? formatPeso(reservationCentavos) : "None for this payment plan"} icon={Banknote} big={Boolean(reservationCentavos)} />
            <Row label="Payment method" value={reservationCentavos && canPay ? method : "—"} icon={Landmark} />
            <Row label="Date on receipt" value={paidDate || "—"} icon={CalendarClock} />
            <Row label="Invoice / Receipt no." value={method === "Cash" && reservationCentavos && canPay ? "Assigned on submission" : documentNo || "—"} icon={FileText} />
            <Row label="Proof" value={proofName || "—"} icon={Paperclip} />
            <div className="tw:sm:col-span-2">
              <CheckboxField variant="card" label="The customer reviewed and accepted the payment schedule." checked={accepted} onChange={(value) => { setAccepted(value); setReservationErrors((current) => ({ ...current, accepted: undefined })); }} error={reservationErrors.accepted} />
            </div>
          </ReviewBlock> : null}
          {showPrint && (savedPrintAvailable || printDraft || (product && !supportedPrintTier(product.code))) ? (
            <SectionBlock title="Application Form" icon={<Receipt className="tw:size-4" />}>
              {product && !supportedPrintTier(product.code) ? <InfoNote title="Application template unavailable">The application covers Bronze, Silver, and Gold.</InfoNote> : null}
              {existing && savedPrintAvailable ? <ApplicationReprint customerId={existing.id} contractId={purchase?.id} title="Print Saved Application" /> : null}
              {printDraft ? <VipPrintControl title={existing ? "Preview Draft Application" : "Print Application Form"} source={{ kind: "draft", draft: printDraft }} /> : null}
            </SectionBlock>
          ) : null}
        </div>
      ) : null}

      {!purchase && step === STEP_RESERVATION ? (
        <div className="tw:flex tw:flex-col tw:gap-4">
          {resubmitting ? (
            <InfoNote title="Resubmitting the Customer">The reservation and contract from the first submission stay as they are. Open the customer page to review them.</InfoNote>
          ) : !canPrepare ? (
            <InfoNote title="Submitting the Customer Only">This account cannot prepare contracts. The application is submitted for a seller or staff member to continue.</InfoNote>
          ) : (
            <SectionBlock title="Reservation Fee and Proof" description={reservationCentavos ? `Submit the ${formatPeso(reservationCentavos)} reservation fee with its proof. Finance verifies it before the sale moves on.` : "This payment plan has no reservation fee. The contract is drafted without a payment."} icon={<Banknote className="tw:size-4" />}>
              {reservationCentavos && canPay ? (
                <>
                  <RadioCardField label="Payment method" required value={method} options={PAYMENT_METHODS.map((value) => ({ value, label: value, icon: METHOD_ICONS[value] }))} onChange={setMethod} />
                  <div className="tw:grid tw:grid-cols-1 tw:gap-3 tw:sm:grid-cols-2">
                    <StandardDateField label="Date on the receipt" required value={paidDate} onChange={setPaidDate} error={reservationErrors.paidDate} />
                    <TextField
                      label="Invoice / Receipt number"
                      value={method === "Cash" ? "" : documentNo}
                      onChange={setDocumentNo}
                      placeholder={receiptNumberExample(method)}
                      disabled={method === "Cash"}
                      maxLength={40}
                      hint={method === "Cash"
                        ? "Assigned when you submit a cash payment (OR-YYYYMMDD-NNNN)."
                        : "Number of the Invoice, Official Receipt, Collection Receipt, or Acknowledgment Receipt issued for this collection."}
                    />
                  </div>
                  <FieldShell ids={proofIds} label="Proof of payment" required error={reservationErrors.proof} hint={`Image or PDF up to ${MAX_UPLOAD_LABEL}. Finance reviews this proof with the payment.`}>
                    <div className="tw:flex tw:items-stretch tw:gap-2">
                      <input
                        key={proofKey}
                        id={proofIds.id}
                        type="file"
                        accept="image/*,application/pdf"
                        aria-invalid={Boolean(reservationErrors.proof) || undefined}
                        className="tw:peer tw:sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) chooseProof(file);
                        }}
                      />
                      <label
                        htmlFor={proofIds.id}
                        className={cn(
                          "customer-application__upload tw:flex tw:min-h-11 tw:min-w-0 tw:flex-1 tw:cursor-pointer tw:items-center tw:gap-3 tw:rounded-xl tw:border-2 tw:border-dashed tw:bg-card tw:px-3 tw:py-2 tw:transition-colors tw:hover:border-primary/60 tw:hover:bg-primary/5 tw:peer-focus-visible:ring-3 tw:peer-focus-visible:ring-ring/40",
                          reservationErrors.proof ? "tw:border-destructive" : proofName ? "tw:border-primary tw:bg-primary/5" : "tw:border-input",
                        )}
                      >
                        <span aria-hidden="true" className="tw:flex tw:size-7 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-secondary tw:text-primary">
                          <FileUp className="tw:size-4" />
                        </span>
                        <span className="tw:flex tw:min-w-0 tw:flex-1 tw:items-baseline tw:gap-1.5">
                          <span className="tw:truncate tw:text-sm tw:font-medium">{proofName || "Choose a file"}</span>
                          <span className="tw:shrink-0 tw:text-xs tw:text-muted-foreground">{proofName ? "Click to replace" : "Image or PDF"}</span>
                        </span>
                      </label>
                      {proofName ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Remove file"
                          onClick={() => {
                            setProofName("");
                            setProofFile(null);
                            setProofKey((key) => key + 1);
                          }}
                        >
                          <X aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                    <TakePictureButton onCapture={chooseProof} facingMode="environment" className="tw:min-h-11 tw:sm:min-h-8" />
                  </FieldShell>
                </>
              ) : reservationCentavos ? (
                <InfoNote title="Payment Not Available">This account cannot submit payments. Submit the reservation fee from the contract page after the application.</InfoNote>
              ) : null}
            </SectionBlock>
          )}
        </div>
      ) : null}

      <Card className="customer-application__actions tw:sticky tw:bottom-2 tw:z-10 tw:flex-col-reverse tw:gap-2 tw:p-3 tw:shadow-md tw:sm:flex-row tw:sm:items-center tw:sm:justify-between tw:lg:static tw:lg:shadow-none">
        <div className="tw:flex tw:gap-2">
          <Button type="button" variant={step === firstStep ? "ghost" : "outline"} disabled={busy} className={`${PLAIN_ACTION} tw:min-h-11 tw:flex-1 tw:sm:min-h-8 tw:sm:flex-none`} onClick={() => (step === firstStep ? exit.requestExit(() => { allowExit(); router.replace(purchase && existing ? `/admin/customers/${existing.id}` : CUSTOMERS_HOME); }) : setStep(stepAt(stepIndex - 1)))}>
            {step === firstStep ? "Cancel" : (<><ArrowLeft aria-hidden="true" className="tw:size-4" /> Back</>)}
          </Button>
          {!isSubmitted ? (
            <Button type="button" variant="violet" loading={saving && action === "draft"} disabled={busy} className="tw:min-h-11 tw:flex-1 tw:sm:min-h-8 tw:sm:flex-none" onClick={() => void saveDraft()}>
              <Save aria-hidden="true" className="tw:size-4" /> Save Draft
            </Button>
          ) : null}
        </div>
        {step < lastStep ? (
          <Button type="button" disabled={busy || (step === STEP_CARD && !purchase && !product) || (step === STEP_REVIEW && reviewErrorList.length > 0)} className="tw:min-h-11 tw:sm:min-h-8" onClick={next}>
            Continue <ArrowRight aria-hidden="true" className="tw:size-4" />
          </Button>
        ) : !canManage ? (
          <Button type="button" loading={saving && action === "draft"} disabled={busy} className="tw:min-h-11 tw:sm:min-h-8" onClick={() => void saveDraft()}>
            Send to Office
          </Button>
        ) : (
          <Button type="button" loading={saving && action === "submit"} disabled={busy} className="tw:min-h-11 tw:sm:min-h-8" onClick={() => void submitApplication()}>
            {isSubmitted ? "Save Correction" : "Submit Application"}
          </Button>
        )}
      </Card>

      <AppAlert
        open={exit.destination !== null}
        title="Leave this application?"
        description={`Save the application as a customer draft to continue it later.${hasReservationChanges ? " Re-enter reservation details and payment evidence when you reopen the draft." : ""}`}
        confirmText="Save Draft"
        denyText="Discard Changes"
        cancelText="Stay"
        pending={saving}
        onConfirm={() => void saveDraft(exit.destination ?? undefined)}
        onDeny={() => {
          const leave = exit.destination;
          exit.dismiss();
          allowExit();
          resetNewApplication();
          leave?.();
        }}
        onClose={() => { if (!busy) exit.dismiss(); }}
      />

      {isSubmitted ? (
        <ReasonDialog
          open={correcting}
          title="Save Data Correction"
          description="Corrections to a submitted customer are audited. Explain what changed and why."
          confirmText="Save Correction"
          successText="Correction saved."
          onClose={() => setCorrecting(false)}
          onSubmit={async (reason) => {
            try {
              const input = toInput(draft);
              if (purchase) {
                delete input.vipPlan;
                delete input.paymentSchemeId;
                delete input.contractClassification;
              }
              await correct.mutateAsync({ id: existing.id, input, reason });
              router.push(`/admin/customers/${existing.id}`);
            } catch (failure) {
              if (failure instanceof CustomerValidationError) setCorrecting(false);
              throw failure;
            }
          }}
        />
      ) : null}
      </div>
    </div>
  );
}
