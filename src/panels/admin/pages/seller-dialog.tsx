"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { uploadPhotoInBackground } from "@/panels/admin/components/photo-upload";
import { useVipProducts } from "@/data/business-queries";
import { useReferenceOptions } from "@/data/settings-queries";
import { defaultProductCode, tierOptions } from "@/modules/vip/tier-options";
import type { VipTierCode } from "@/modules/vip/types";
import type { OrgMember } from "@/modules/organization/types";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { designationLabel, teamDisplayName } from "@/modules/sales-network/display";
import { manilaToday } from "@/modules/accreditation/dates";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import {
  ACCREDITATION_STATUS_OPTIONS,
  calculateApprovedExpiry,
  isLeapDayStart,
  programCategoryLabel,
  validateAccreditedSellerFields,
  type AccreditationFormStatus,
  type AccreditedSellerMode,
  type CreateAccreditedSellerInput,
  programHasCardLevel,
  validateCardLevelForProgram,
} from "@/modules/sales-network/accredited-seller";
import {
  capitalizeAfterSpace,
  cleanBusinessInput,
  cleanBusinessLiveInput,
  cleanTitleInput,
  MAX_BUSINESS_TEXT,
  MAX_FACEBOOK_NAME_LENGTH,
  normalizeLandline,
  normalizePhilippineMobile,
  normalizePostalCode,
} from "@/shared/utils/input-sanitizers";
import { dialingPrefixFor } from "@/shared/data/philippine-locations";
import { CIVIL_CARDS, GENDER_CARDS } from "../components/customer-sections";
import { isFullLandline } from "./staff-landline";
import {
  PersonNameField,
  MiddleNameField,
  SuffixField,
  PhilippineMobileField,
  PhilippineLandlineField,
  EmailField,
  PasswordField,
  TinField,
  TextField,
  SelectField,
  StandardDateField,
  GovernmentIdFields,
  PhilippineAddressFields,
  ProfilePhotoUploader,
  RadioCardField,
} from "@/shared/forms/modern";
import type { AddressValue } from "@/shared/forms";
import {
  validatePersonName,
  validateMiddleName,
  validateSuffix,
  validateMobileNumber,
  validateEmailAddress,
  validatePassword,
  validateConfirmPassword,
  validateStreet,
  validateProvince,
  validateCity,
  validateBarangay,
  validatePostalCode,
  validateTeamName,
  validateGovIdNumber,
  validateTinNumber,
  validateBusinessName,
  validateJobPosition,
  validateFacebook,
  validateLandline,
  validateDateString,
  validatePastDate,
} from "@/shared/forms";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { FormGrid, FormSection } from "@/shared/components/modern/form-layout";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { RadioCardGroup } from "@/shared/components/modern/radio-group";
import { StepIndicator } from "@/shared/components/modern/step-indicator";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { BriefcaseBusiness, UserRoundPlus } from "lucide-react";
import {
  useAccounts,
  useCreateAccreditedSeller,
  useEligibleSalesNetworkParents,
  useMembers,
  useStaff,
  useUploadSalesNetworkMemberAvatar,
} from "@/data/queries";

type IstDesignation = "SVD" | "SSM" | "SM";

const SELLER_IDENTITY_CARDS = [
  {
    value: "new" as const,
    label: "New Individual",
    info: "Create a new seller profile and login.",
    icon: <UserRoundPlus className="tw:size-5" />,
  },
  {
    value: "existing" as const,
    label: "Existing Employee",
    info: "Link an employee account and keep the staff record.",
    icon: <BriefcaseBusiness className="tw:size-5" />,
  },
];

const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const STEPS = ["Personal", "Address", "Assignment", "Accreditation", "Review"] as const;
const LAST_STEP = STEPS.length - 1;

function fullNameOf(firstName: string, middleName: string, noMiddleName: boolean, lastName: string, suffix: string): string {
  const first = firstName.trim();
  const last = lastName.trim();
  const middle = noMiddleName ? "" : middleName.trim();
  return [first, middle, last, suffix.trim()].filter(Boolean).join(" ");
}

export function AccreditedSellerDialog({
  mode,
  open,
  onClose,
  onCreated,
  returningMember = null,
}: {
  mode: AccreditedSellerMode;
  open: boolean;
  onClose: () => void;
  onCreated?: (memberKey: string) => void;
  /** A cancelled or ended seller returning: same login, new member and number, old record and team stay. */
  returningMember?: OrgMember | null;
}) {
  const access = useAccessSnapshot();
  const createSeller = useCreateAccreditedSeller();
  const uploadMemberAvatar = useUploadSalesNetworkMemberAvatar();
  const staffQuery = useStaff();
  const accountsQuery = useAccounts();
  const membersQuery = useMembers();
  const programOptions = useReferenceOptions("program-category");
  const govIdOptions = useReferenceOptions("gov-id-type");

  // The Clerk, Administrator and Super Administrator may enter a seller (doc 03 section 9.1).
  const canCreate = access.can("sales-network-members", "create");
  // Linking an employee needs the staff list and the account emails.
  const noEmployeeList = access.ready && !(access.can("staff", "view") && access.can("accounts", "view"));

  // A returning leaver mounts this dialog fresh; initialize from the old person
  // record instead of setting state inside an effect.
  const returningProfile = returningMember?.sellerProfile;
  const returningDesignation: IstDesignation = returningMember?.designation === "SVD" || returningMember?.designation === "SSM" || returningMember?.designation === "SM"
    ? returningMember.designation
    : "SVD";
  const [step, setStep] = useState(0);
  const returningHasLogin = Boolean(returningMember?.accountId);
  const [sellerIdentity, setSellerIdentity] = useState<"new" | "existing">(returningMember ? (returningHasLogin ? "existing" : "new") : "new");
  const [existingAccountId, setExistingAccountId] = useState<string | undefined>(returningMember?.accountId ?? undefined);
  const [firstName, setFirstName] = useState(returningProfile?.firstName ?? "");
  const [middleName, setMiddleName] = useState(returningProfile?.middleName ?? "");
  const [noMiddleName, setNoMiddleName] = useState(Boolean(returningProfile && !returningProfile.middleName));
  const [lastName, setLastName] = useState(returningProfile?.lastName ?? "");
  const [suffix, setSuffix] = useState(returningProfile?.suffix ?? "");
  const [mobileNumber, setMobileNumber] = useState(returningProfile?.mobileNumber ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(returningProfile?.dateOfBirth ?? "");
  const [email, setEmail] = useState(returningProfile?.email ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [profilePhotoName, setProfilePhotoName] = useState<string | null>(returningProfile?.profilePhotoName ?? null);
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [street, setStreet] = useState(returningProfile?.address.street ?? "");
  const [province, setProvince] = useState(returningProfile?.address.province ?? "");
  const [city, setCity] = useState(returningProfile?.address.city ?? "");
  const [barangay, setBarangay] = useState(returningProfile?.address.barangay ?? "");
  const [postalCode, setPostalCode] = useState(returningProfile?.address.postalCode ?? "");
  const [designation, setDesignation] = useState<IstDesignation>(returningDesignation);
  const [teamName, setTeamName] = useState(returningMember?.teamName ?? "");
  const [parentId, setParentId] = useState<string | undefined>(returningMember?.parentId ?? undefined);
  const [cardApplicationDate, setCardApplicationDate] = useState(returningProfile?.cardApplicationDate ?? manilaToday());
  const [programCategory, setProgramCategory] = useState<string | undefined>(returningProfile?.programCategory ?? undefined);
  const [chosenCardLevel, setVipCardLevel] = useState<VipTierCode>(returningProfile?.vipCardLevel ?? "");
  const products = useVipProducts();
  // Until a card level is picked, it is the first active product.
  const pickedCardLevel = chosenCardLevel || defaultProductCode(products.data);
  const showCardLevel = programHasCardLevel(programCategory ?? "");
  // A Non-VIP Client holds no card, so no level is saved.
  const vipCardLevel = showCardLevel ? pickedCardLevel : "";
  const [gender, setGender] = useState<string | undefined>(returningProfile?.gender ?? undefined);
  const [civilStatus, setCivilStatus] = useState<string | undefined>(returningProfile?.civilStatus ?? undefined);
  const [governmentIdType, setGovernmentIdType] = useState<string | undefined>(returningProfile?.governmentIdType ?? undefined);
  const [governmentIdNumber, setGovernmentIdNumber] = useState(returningProfile?.governmentIdNumber ?? "");
  const [telephone, setTelephone] = useState(returningProfile?.telephone ?? "");
  const [facebook, setFacebook] = useState(returningProfile?.facebook ?? "");
  const [tin, setTin] = useState(returningProfile?.tin ?? "");
  const [businessEmployer, setBusinessEmployer] = useState(returningProfile?.businessEmployer ?? "");
  const [businessAddress, setBusinessAddress] = useState<AddressValue>(returningProfile?.businessAddress ?? { street: "", province: "", city: "", barangay: "", postalCode: "" });
  const [jobPosition, setJobPosition] = useState(returningProfile?.jobPosition ?? "");
  const [accreditationStatus, setAccreditationStatus] = useState<AccreditationFormStatus | undefined>("pending");
  const [approvedStart, setApprovedStart] = useState(manilaToday());
  const [submitting, setSubmitting] = useState(false);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Steps whose Next was pressed with errors: their messages show on every field of the step.
  const [shownSteps, setShownSteps] = useState<number[]>([]);
  const [finalErrors, setFinalErrors] = useState<string[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);
  // The employee's private photo is fetched asynchronously; a later selection wins.
  const photoRequest = useRef(0);
  /** The pending employee-photo copy, so Save waits for it and a manual choice cancels it. */
  const photoPrefill = useRef<{ request: number; promise: Promise<File | null> } | null>(null);
  /** The photo the operator can currently see, so Save uses it even if chosen during the wait. */
  const latestPhotoFile = useRef<File | null>(null);

  useEffect(() => {
    return () => {
      if (profilePhotoUrl?.startsWith("blob:")) URL.revokeObjectURL(profilePhotoUrl);
    };
  }, [profilePhotoUrl]);

  const effectiveDesignation = mode === "OST" ? "OST" : designation;
  const eligibleQuery = useEligibleSalesNetworkParents(effectiveDesignation);

  const employeeOptions = useMemo(() => {
    const staff = staffQuery.data ?? [];
    const linkedAccountIds = new Set(
      (membersQuery.data ?? []).map((member) => member.accountId).filter((id): id is string => Boolean(id)),
    );
    return staff
      .filter((member) => member.status === "active" && member.accountId)
      .map((member) => ({
        value: member.accountId as string,
        label: `${member.displayName} — ${member.position}${linkedAccountIds.has(member.accountId as string) ? " — already a seller" : ""}`,
        disabled: linkedAccountIds.has(member.accountId as string),
      }));
  }, [staffQuery.data, membersQuery.data]);

  const expiryPreview = calculateApprovedExpiry(approvedStart);
  const leapDay = isLeapDayStart(approvedStart);
  const dial = dialingPrefixFor(province, city);
  const landlineFullNumber = isFullLandline(telephone.replace(/\D/g, ""), dial.areaCode);
  const landlineAreaCode = landlineFullNumber ? null : dial.areaCode;
  const sponsorMember = (eligibleQuery.data ?? []).find((member) => member.id === parentId);
  const sponsorName = sponsorMember;
  const inheritedTeam = sponsorMember
    ? (teamDisplayName(sponsorMember, membersQuery.data ?? []) ?? null)
    : null;

  const acceptPhotoFile = (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) {
      setPhotoError("Photo must be an image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setPhotoError(`Photo must be ${MAX_UPLOAD_LABEL} or smaller.`);
      return;
    }
    // A manual choice cancels any pending employee-photo copy.
    photoRequest.current += 1;
    photoPrefill.current = null;
    setPhotoError(null);
    if (profilePhotoUrl?.startsWith("blob:")) URL.revokeObjectURL(profilePhotoUrl);
    setProfilePhotoName(file.name);
    setProfilePhotoFile(file);
    latestPhotoFile.current = file;
    setProfilePhotoUrl(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    // Clearing cancels any pending employee-photo copy, so it cannot reappear.
    photoRequest.current += 1;
    photoPrefill.current = null;
    if (profilePhotoUrl?.startsWith("blob:")) URL.revokeObjectURL(profilePhotoUrl);
    setProfilePhotoUrl(null);
    setProfilePhotoName(null);
    setProfilePhotoFile(null);
    latestPhotoFile.current = null;
    setPhotoError(null);
  };

  // An existing employee's name, suffix and email come from their record and account, so they cannot be edited here.
  const returning = Boolean(returningMember);
  const selectedStaff = sellerIdentity === "existing"
    ? (staffQuery.data ?? []).find((item) => item.accountId === existingAccountId)
    : undefined;
  const identityLocked = returning || Boolean(selectedStaff);
  // Sensitive fields come from the staff record and stay locked. A missing ID can be completed by the operator.
  const employeeLocked = Boolean(selectedStaff);
  const governmentIdLocked = Boolean(selectedStaff?.governmentIdType && selectedStaff.governmentIdNumber);

  const handleSelectEmployee = (accountId: string | undefined) => {
    setExistingAccountId(accountId);
    const account = accountId ? accountsQuery.data?.find((item) => item.id === accountId) : undefined;
    const staff = accountId ? staffQuery.data?.find((item) => item.accountId === accountId) : undefined;
    const [first = "", ...rest] = staff?.displayName.trim().split(/\s+/) ?? [];
    setEmail(account?.email ?? "");
    setFirstName(staff?.firstName || cleanTitleInput(first));
    setMiddleName(staff?.middleName ?? "");
    setNoMiddleName(staff?.middleName === null);
    setLastName(staff?.lastName || cleanTitleInput(rest.join(" ")));
    setSuffix(staff?.suffix ?? "");
    setDateOfBirth(staff?.dateOfBirth ?? "");
    setGender(staff?.gender ?? undefined);
    setCivilStatus(staff?.civilStatus ?? undefined);
    setMobileNumber(staff?.mobileNumber ?? "");
    setStreet(staff?.street ?? "");
    setProvince(staff?.province ?? "");
    setCity(staff?.city ?? "");
    setBarangay(staff?.barangay ?? "");
    setPostalCode(staff?.postalCode ?? "");
    setTelephone(staff?.telephone ?? "");
    setGovernmentIdType(staff?.governmentIdType ?? undefined);
    setGovernmentIdNumber(staff?.governmentIdNumber ?? "");
    setFacebook(staff?.facebook ?? "");
    setTin(staff?.tin ?? "");
    clearPhoto();
    const photoUrl = staff?.avatarUrl ?? null;
    if (!photoUrl) return;
    const photoName = staff?.avatarFile?.fileName ?? null;
    setProfilePhotoUrl(photoUrl);
    setProfilePhotoName(photoName);
    const request = photoRequest.current;
    // A seller photo is its own private file: copy the employee's avatar bytes into the normal upload path.
    const promise = fetch(photoUrl)
      .then(async (response) => {
        if (!response.ok) throw new Error("Employee photo unavailable.");
        const bytes = await response.arrayBuffer();
        if (request !== photoRequest.current) return null;
        const file = new File([bytes], photoName ?? "photo", { type: response.headers.get("content-type") ?? "image/png" });
        setProfilePhotoFile(file);
        latestPhotoFile.current = file;
        return file;
      })
      .catch(() => {
        if (request === photoRequest.current) setPhotoError("Could not load the employee photo. Choose a photo manually.");
        return null;
      });
    photoPrefill.current = { request, promise };
  };

  const handleIdentityChange = (identity: "new" | "existing") => {
    if (existingAccountId) handleSelectEmployee(undefined);
    setSellerIdentity(identity);
  };

  const buildPayload = (): CreateAccreditedSellerInput => ({
    mode,
    sellerIdentity,
    existingAccountId: sellerIdentity === "existing" ? (existingAccountId ?? null) : null,
    returningMemberId: returningMember?.id ?? null,
    firstName,
    middleName,
    noMiddleName,
    lastName,
    suffix: suffix.trim() ? suffix.trim() : null,
    mobileNumber: normalizePhilippineMobile(mobileNumber),
    dateOfBirth,
    email: email.trim(),
    ...(sellerIdentity === "new" ? { initialPassword: password } : {}),
    profilePhotoName,
    profilePhotoUrl: profilePhotoUrl,
    street,
    province,
    city,
    barangay,
    postalCode: normalizePostalCode(postalCode),
    designation: effectiveDesignation,
    teamName: effectiveDesignation === "SVD" ? teamName.trim() : null,
    parentId: effectiveDesignation === "SVD" ? null : (parentId ?? null),
    cardApplicationDate,
    programCategory: programCategory ?? "",
    vipCardLevel,
    gender: gender ?? "",
    civilStatus: civilStatus ?? "",
    governmentIdType: governmentIdType ?? "",
    governmentIdNumber: governmentIdNumber.trim(),
    telephone: telephone.trim() ? normalizeLandline(`${landlineAreaCode ?? ""}${telephone}`) : null,
    facebook: facebook.trim() || null,
    tin: tin.trim() ? tin.replace(/\D/g, "") : null,
    businessEmployer: businessEmployer.trim() || null,
    businessAddress: Object.values(businessAddress).some((part) => part.trim())
      ? {
          street: businessAddress.street.trim(),
          province: businessAddress.province.trim(),
          city: businessAddress.city.trim(),
          barangay: businessAddress.barangay.trim(),
          postalCode: normalizePostalCode(businessAddress.postalCode),
        }
      : null,
    jobPosition: jobPosition.trim() || null,
    approvedStart,
    accreditationStatus: accreditationStatus ?? "pending",
    aaMethod: "automatic",
  });

  const orUndefined = (message: string | null) => message ?? undefined;

  /** Every rule runs each render; `stepOf` says which step owns it. */
  const rules: Record<string, string | undefined> = {
    existingAccount: sellerIdentity === "existing" && !existingAccountId ? "Select an employee account." : undefined,
    firstName: orUndefined(validatePersonName(firstName, "First name")),
    middleName: orUndefined(validateMiddleName(middleName, noMiddleName)),
    lastName: orUndefined(validatePersonName(lastName, "Last name")),
    suffix: orUndefined(validateSuffix(suffix)),
    mobile: orUndefined(validateMobileNumber(mobileNumber)),
    dateOfBirth: orUndefined(validatePastDate(dateOfBirth, "Birth date", "Birth date cannot be future.")),
    email: orUndefined(validateEmailAddress(email)),
    password: sellerIdentity === "new" ? orUndefined(validatePassword(password)) : undefined,
    confirmPassword: sellerIdentity === "new" ? orUndefined(validateConfirmPassword(password, confirmPassword)) : undefined,
    street: orUndefined(validateStreet(street)),
    province: orUndefined(validateProvince(province)),
    city: orUndefined(validateCity(city)),
    barangay: orUndefined(validateBarangay(barangay)),
    postalCode: orUndefined(validatePostalCode(postalCode)),
    telephone: orUndefined(validateLandline(telephone, landlineAreaCode)),
    facebook: orUndefined(validateFacebook(facebook)),
    tin: orUndefined(validateTinNumber(tin)),
    businessEmployer: orUndefined(validateBusinessName(businessEmployer)),
    jobPosition: orUndefined(validateJobPosition(jobPosition)),
    position: mode === "IST" && !["SVD", "SSM", "SM"].includes(designation) ? "An Internal Seller needs a Sales Vice Director, Senior Sales Manager or Sales Manager position." : undefined,
    sponsor: effectiveDesignation !== "SVD" && !parentId ? "Sponsor is required." : undefined,
    teamName: effectiveDesignation === "SVD" ? orUndefined(validateTeamName(teamName, true)) : undefined,
    cardApplicationDate: orUndefined(validateDateString(cardApplicationDate, "Application date")),
    programCategory: programCategory ? undefined : "Select a program category.",
    vipCardLevel: validateCardLevelForProgram(programCategory ?? "", vipCardLevel) ?? undefined,
    gender: gender?.trim() ? undefined : "Gender is required.",
    civilStatus: civilStatus?.trim() ? undefined : "Civil Status is required.",
    governmentIdType: governmentIdType ? undefined : "Government ID type is required.",
    governmentIdNumber: orUndefined(validateGovIdNumber(governmentIdNumber, governmentIdType)),
    accreditationStatus: !accreditationStatus
      ? "Accreditation Status is required."
      : accreditationStatus === "cancel" || accreditationStatus === "expired"
        ? "Pending or Accredited only."
        : undefined,
    approvedStart: orUndefined(validateDateString(approvedStart, "Start date")),
  };
  const stepOf: Record<string, number> = {
    existingAccount: 0, firstName: 0, middleName: 0, lastName: 0, suffix: 0, mobile: 0, dateOfBirth: 0, email: 0, password: 0, confirmPassword: 0,
    street: 1, province: 1, city: 1, barangay: 1, postalCode: 1, telephone: 1, facebook: 1, tin: 1, businessEmployer: 1, jobPosition: 1,
    position: 2, sponsor: 2, teamName: 2, cardApplicationDate: 2, programCategory: 2, vipCardLevel: 2, gender: 0, civilStatus: 0, governmentIdType: 0, governmentIdNumber: 0,
    accreditationStatus: 3, approvedStart: 3,
  };
  const liveKeys: Record<string, boolean> = { email: Boolean(email), postalCode: Boolean(postalCode), tin: Boolean(tin), mobile: Boolean(mobileNumber.trim()) };
  const visible = (key: string): string | undefined => (shownSteps.includes(stepOf[key]) || liveKeys[key] ? rules[key] : undefined);
  const stepHasErrors = (stepIndex: number) => Object.entries(rules).some(([key, message]) => message && stepOf[key] === stepIndex);

  const focusFirstInvalid = () => requestAnimationFrame(() => bodyRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());

  // The dialog body scrolls: Next opens the new step at the top, Back returns to where that step was left.
  const scrollByStep = useRef<Record<number, number>>({});
  const moveScroll = (from: number, to: number) => {
    const scroller = bodyRef.current?.closest<HTMLElement>("[data-slot='dialog-content']");
    if (!scroller) return;
    scrollByStep.current[from] = scroller.scrollTop;
    const top = to < from ? (scrollByStep.current[to] ?? 0) : 0;
    requestAnimationFrame(() => scroller.scrollTo({ top }));
  };

  // Clicking a step jumps there: backward is free, forward checks every step it skips.
  const goTo = (target: number) => {
    if (target <= step) {
      moveScroll(step, target);
      return setStep(target);
    }
    for (let from = step; from < target; from += 1) {
      if (stepHasErrors(from)) {
        setShownSteps((previous) => (previous.includes(from) ? previous : [...previous, from]));
        setStep(from);
        focusFirstInvalid();
        return;
      }
    }
    moveScroll(step, target);
    setStep(target);
  };

  const handleNext = () => goTo(Math.min(step + 1, LAST_STEP));

  const handleBack = () => {
    const target = Math.max(step - 1, 0);
    moveScroll(step, target);
    setStep(target);
  };

  const emailMismatch = (payload: CreateAccreditedSellerInput): boolean => {
    const account = (accountsQuery.data ?? []).find((item) => item.id === payload.existingAccountId);
    return Boolean(account && account.email.toLowerCase() !== payload.email.trim().toLowerCase());
  };

  const handleFinish = () => {
    const payload = buildPayload();
    const messages: string[] = [];
    const repositoryMessage = validateAccreditedSellerFields(payload, programOptions.map((option) => option.value));
    if (repositoryMessage) messages.push(repositoryMessage);
    if (sellerIdentity === "existing" && emailMismatch(payload)) messages.push("Email must match account.");
    if (stepHasErrors(3) || messages.length > 0) {
      setShownSteps((previous) => (previous.includes(3) ? previous : [...previous, 3]));
      setFinalErrors(messages);
      focusFirstInvalid();
      return;
    }
    setFinalErrors([]);
    setConfirmCreate(true);
  };

  const create = async () => {
    const payload = buildPayload();
    setSubmitting(true);
    try {
      // Wait for a pending employee-photo copy so the saved seller matches the preview.
      const prefill = photoPrefill.current;
      const copiedPhoto = prefill ? await prefill.promise.catch(() => null) : null;
      if (prefill && prefill.request === photoRequest.current) photoPrefill.current = null;
      const photoToUpload = copiedPhoto ?? latestPhotoFile.current;
      const result = await createSeller.mutateAsync(payload);
      // Doc 01 amendment 2026-12-06: the starting password goes to Firebase only; the seller changes it at first sign-in.
      const signInEmail = payload.sellerIdentity === "new" ? " Give the seller the starting password; they must change it at first sign-in." : "";
      setConfirmCreate(false);
      onClose();
      // Navigate by official AA number so the detail URL shows the seller ID.
      onCreated?.(result.aaNumber ?? result.memberId);
      // The photo uploads after the seller page is open; a failure is shown with Retry and never undoes the saved seller.
      if (photoToUpload) void uploadPhotoInBackground(() => uploadMemberAvatar.mutateAsync({ id: result.memberId, file: photoToUpload })).catch(() => undefined);
      // The saved status decides the message: a Clerk's entry waits for approval whatever the form asked for.
      const accredited = result.adminStatus === "active";
      toast.success(
        accredited ? "Seller successfully created and accredited" : payload.accreditationStatus === "accredited" ? "Seller saved. Waiting for the Administrator's approval." : "Seller created with Pending accreditation",
        {
          description:
            accredited
              ? `Issued ${result.aaNumber}, valid until ${result.expiryDate}.${signInEmail}`
              : `Reserved ${result.aaNumber}; accreditation stays Pending.${signInEmail}`,
        },
      );
    } catch (err) {
      setConfirmCreate(false);
      notify.actionError(err, "Creation failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const canComplete =
    canCreate &&
    !leapDay &&
    (accreditationStatus === "pending" || accreditationStatus === "accredited");


  // True once the user has typed or picked anything, so closing needs a confirmation.
  const dirty =
    step > 0 ||
    sellerIdentity === "existing" ||
    profilePhotoFile !== null ||
    [
      existingAccountId, programCategory, parentId, gender, civilStatus, governmentIdType,
      firstName, middleName, lastName, suffix, mobileNumber, dateOfBirth, email, password, confirmPassword,
      street, province, city, barangay, postalCode, teamName, governmentIdNumber, telephone, facebook, tin,
      businessEmployer, jobPosition, ...Object.values(businessAddress),
    ].some((value) => Boolean(value));
  const requestClose = () => {
    if (submitting) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const fullName = fullNameOf(firstName, middleName, noMiddleName, lastName, suffix);
  const footerButtonClass = "tw:min-h-11 tw:sm:min-h-8";

  return (
    <Dialog open={open} disablePointerDismissal onOpenChange={(next) => (!next ? requestClose() : undefined)}>
      <DialogContent className="tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{mode === "IST" ? "Add IST" : "Add OST"}</DialogTitle>
          <DialogDescription>{mode === "IST" ? "Create an Internal Seller (IST) member." : "Create an Outsourced Seller (OST) member."}</DialogDescription>
        </DialogHeader>
        <div ref={bodyRef} className="tw:flex tw:flex-col tw:gap-4">
          {!canCreate ? <InfoNote title="Seller Entry Not Allowed">Preview only. Your account cannot enter a seller.</InfoNote> : null}

          <StepIndicator steps={STEPS} current={step} onStepClick={goTo} />

          {step === 0 ? (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <FormSection title="Seller Identity">
                {returning ? (
                  <InfoNote title="Returning Seller">
                    {returningHasLogin
                      ? "This person returns with the same login. A new member record and a new accreditation number are created; the old record, its ended accreditation and its team stay in place."
                      : "This person returns without a login. A new login, member record and accreditation number are created; the old record, its ended accreditation and its team stay in place."}
                  </InfoNote>
                ) : (
                  <>
                    <RadioCardGroup
                      label="Seller Identity"
                      variant="card"
                      className="tw:xl:grid-cols-2"
                      value={sellerIdentity}
                      onChange={handleIdentityChange}
                      options={noEmployeeList ? SELLER_IDENTITY_CARDS.map((card) => ({ ...card, disabled: card.value === "existing" })) : SELLER_IDENTITY_CARDS}
                    />
                    {noEmployeeList ? <p className="tw:text-sm tw:text-muted-foreground">To add an existing employee as a seller, ask the Administrator.</p> : null}
                    {sellerIdentity === "existing" ? (
                      <SelectField
                        id="existing-employee"
                        label="Existing Employee"
                        required
                        value={existingAccountId}
                        options={employeeOptions}
                        onChange={handleSelectEmployee}
                        placeholder="Search employees"
                        loading={staffQuery.isLoading || accountsQuery.isLoading}
                        hint="Links account. Preserves employee record."
                        error={visible("existingAccount")}
                      />
                    ) : null}
                  </>
                )}
              </FormSection>

              <FormSection title="Profile Photo">
                <ProfilePhotoUploader value={profilePhotoUrl} fileName={profilePhotoName} onSelect={acceptPhotoFile} onClear={clearPhoto} error={photoError ?? undefined} />
              </FormSection>

              <FormSection title="Personal Details">
                <FormGrid>
                  <PersonNameField id="first-name" label="First Name" required disabled={identityLocked} value={firstName} onChange={setFirstName} error={visible("firstName")} />
                  <MiddleNameField
                    id="middle-name"
                    label="Middle Name"
                    required
                    value={middleName}
                    onChange={setMiddleName}
                    noMiddleName={noMiddleName}
                    onNoMiddleNameChange={setNoMiddleName}
                    error={visible("middleName")}
                  />
                  <PersonNameField id="last-name" label="Last Name" required disabled={identityLocked} value={lastName} onChange={setLastName} error={visible("lastName")} />
                  <SuffixField id="seller-suffix" disabled={identityLocked} value={suffix || undefined} onChange={setSuffix} error={visible("suffix")} />
                </FormGrid>
                <FormGrid>
                  <StandardDateField id="dob" label="Birth Date" required value={dateOfBirth} onChange={setDateOfBirth} error={visible("dateOfBirth")} />
                </FormGrid>
                <RadioCardField label="Gender" required value={gender} options={GENDER_CARDS} onChange={(value) => setGender(value)} error={visible("gender")} />
                <RadioCardField label="Civil Status" required value={civilStatus} options={CIVIL_CARDS} onChange={(value) => setCivilStatus(value)} error={visible("civilStatus")} />
                <FormGrid>
                  <GovernmentIdFields
                    idType={governmentIdType}
                    onIdTypeChange={setGovernmentIdType}
                    idNumber={governmentIdNumber}
                    onIdNumberChange={setGovernmentIdNumber}
                    idTypeOptions={govIdOptions}
                    required
                    disabled={governmentIdLocked}
                    errorType={visible("governmentIdType")}
                    errorIdNumber={visible("governmentIdNumber")}
                  />
                </FormGrid>
              </FormSection>

              <FormSection title="Contact Information">
                <FormGrid>
                  <PhilippineMobileField id="mobile" label="Mobile Number" required fixedPrefix value={mobileNumber} onChange={setMobileNumber} error={visible("mobile")} />
                  <EmailField id="seller-email" label="Email" required disabled={identityLocked} value={email} onChange={setEmail} error={visible("email")} className="tw:sm:col-span-2" />
                </FormGrid>
              </FormSection>

              <FormSection title="Sign-in">
                {sellerIdentity === "new" ? (
                  <FormGrid>
                    <PasswordField id="seller-password" label="Starting Password" required value={password} onChange={setPassword} error={visible("password")} hint="At least 12 characters. The seller must change it at first sign-in." />
                    <PasswordField id="seller-confirm-password" label="Confirm Password" required value={confirmPassword} onChange={setConfirmPassword} error={visible("confirmPassword")} />
                  </FormGrid>
                ) : (
                  <p className="tw:text-sm tw:text-muted-foreground">Existing credentials remain unchanged.</p>
                )}
              </FormSection>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <FormSection title="Address Information">
                <PhilippineAddressFields
                  value={{ street, province, city, barangay, postalCode }}
                  onChange={(next) => {
                    setStreet(next.street);
                    setProvince(next.province);
                    setCity(next.city);
                    setBarangay(next.barangay);
                    setPostalCode(next.postalCode);
                  }}
                  errors={{
                    street: visible("street"),
                    province: visible("province"),
                    city: visible("city"),
                    barangay: visible("barangay"),
                    postalCode: visible("postalCode"),
                  }}
                />
              </FormSection>
              <FormSection title="Additional Information (Optional)">
                <FormGrid>
                  <PhilippineLandlineField id="telephone" label="Landline" localDigitsOnly={!landlineFullNumber} value={telephone} onChange={setTelephone} maxLength={15} error={visible("telephone")} countryCode={landlineFullNumber ? "" : dial.countryCode} areaCode={landlineAreaCode ?? undefined} hint={landlineAreaCode ? "Area code filled from the address." : undefined} />
                  <TextField id="facebook" label="Facebook" disabled={employeeLocked} value={facebook} onChange={(value) => setFacebook(capitalizeAfterSpace(value))} onBlur={() => setFacebook(facebook.trim().replace(/\s+/g, " "))} maxLength={MAX_FACEBOOK_NAME_LENGTH} hint={`Maximum ${MAX_FACEBOOK_NAME_LENGTH} characters.`} error={visible("facebook")} placeholder="Juan Dela Cruz" />
                  <TinField id="tin" label="TIN" disabled={employeeLocked} value={tin} onChange={setTin} error={visible("tin")} />
                  <TextField id="job-position" label="Job Position" value={jobPosition} onChange={(value) => setJobPosition(cleanTitleInput(value))} onBlur={() => setJobPosition(jobPosition.trim())} maxLength={100} error={visible("jobPosition")} />
                  <TextField id="business" label="Business" value={businessEmployer} onChange={(value) => setBusinessEmployer(cleanBusinessLiveInput(value))} onBlur={() => setBusinessEmployer(cleanBusinessInput(businessEmployer))} maxLength={MAX_BUSINESS_TEXT} error={visible("businessEmployer")} className="tw:sm:col-span-2" />
                </FormGrid>
              </FormSection>
              <FormSection title="Business Address (Optional)">
                <PhilippineAddressFields
                  idPrefix="afhomes-business"
                  value={businessAddress}
                  onChange={setBusinessAddress}
                  required={{ street: false, province: false, city: false, barangay: false }}
                />
              </FormSection>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <FormSection title="Sales Network Assignment">
                <FormGrid>
                  <SelectField
                    id="assigned-position"
                    label="Assigned Position"
                    required
                    value={mode === "OST" ? "OST" : designation}
                    onChange={(value) => {
                      if (value === "OST") return;
                      setDesignation(value as IstDesignation);
                      setTeamName("");
                      setParentId(undefined);
                    }}
                    disabled={mode === "OST"}
                    options={
                      mode === "OST"
                        ? [{ value: "OST", label: designationLabel("OST") }]
                        : [
                            { value: "SVD", label: "Sales Vice Director" },
                            { value: "SSM", label: "Senior Sales Manager" },
                            { value: "SM", label: "Sales Manager" },
                          ]
                    }
                    error={visible("position")}
                  />
                  <SelectField
                    id="sponsor"
                    label="Sponsor"
                    required
                    value={effectiveDesignation === "SVD" ? undefined : parentId}
                    options={(eligibleQuery.data ?? []).map((member) => ({ value: member.id, label: `${member.displayName} (${designationLabel(member.designation)})` }))}
                    onChange={setParentId}
                    placeholder={effectiveDesignation === "SVD" ? "No sponsor needed (top level)" : (eligibleQuery.data ?? []).length === 0 ? "No eligible sponsor available" : "Select eligible sponsor"}
                    loading={eligibleQuery.isLoading}
                    disabled={effectiveDesignation === "SVD"}
                    error={visible("sponsor")}
                  />
                  {effectiveDesignation === "SVD" ? (
                    <TextField id="team-name" label="Team Name" required value={teamName} onChange={(value) => setTeamName(cleanTitleInput(value))} onBlur={() => setTeamName(teamName.trim())} maxLength={100} error={visible("teamName")} />
                  ) : (
                    <TextField id="inherited-team" label="Team" value={inheritedTeam ?? "Select sponsor first"} onChange={() => undefined} disabled />
                  )}
                </FormGrid>
              </FormSection>

              <FormSection title="Program Details">
                <FormGrid>
                  <StandardDateField id="card-application" label="Application Date" required value={cardApplicationDate} onChange={setCardApplicationDate} error={visible("cardApplicationDate")} />
                  <SelectField id="program-category" label="Program Category" required value={programCategory} options={programOptions} onChange={setProgramCategory} placeholder="Select program category" error={visible("programCategory")} />
                  {showCardLevel ? <SelectField id="vip-level" label="Card Level" required value={vipCardLevel} options={tierOptions(products.data, [vipCardLevel])} onChange={setVipCardLevel} error={visible("vipCardLevel")} /> : null}
                </FormGrid>
              </FormSection>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <FormSection title="Accreditation and Completion">
                <FormGrid>
                  <TextField id="result" label="Result" value="Complete Now" onChange={() => undefined} disabled />
                  <SelectField
                    id="accreditation-status"
                    label="Accreditation Status"
                    required
                    value={accreditationStatus}
                    options={ACCREDITATION_STATUS_OPTIONS}
                    onChange={(value) => setAccreditationStatus(value)}
                    placeholder="Select status"
                    error={visible("accreditationStatus")}
                  />
                </FormGrid>
                <p className="tw:text-xs tw:text-muted-foreground">The monthly accreditation number is assigned automatically.</p>
                <FormGrid>
                  <StandardDateField id="approved-start" label="Start Date" required value={approvedStart} onChange={setApprovedStart} error={visible("approvedStart")} />
                  <TextField id="approved-expiry" label="Expiry Date" value={expiryPreview ?? "—"} onChange={() => undefined} disabled />
                </FormGrid>
                {leapDay ? <InfoNote title="February 29 Start">Leap-day rule provisional. Completion blocked.</InfoNote> : null}
                {accreditationStatus === "cancel" || accreditationStatus === "expired" ? (
                  <InfoNote title="Status Preview Only">Pending or Accredited only.</InfoNote>
                ) : null}
              </FormSection>
            </div>
          ) : null}

          {step === LAST_STEP ? (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <FormSection title="Review and Confirmation">
                <dl className="tw:m-0 tw:flex tw:flex-col tw:gap-1 tw:text-sm">
                  <ReviewLine term="Name" value={fullName || "—"} />
                  <ReviewLine term="Identity" value={returning ? (returningHasLogin ? "Returning seller (same login)" : "Returning seller (new login)") : sellerIdentity === "new" ? "New Individual" : "Existing Employee"} />
                  <ReviewLine term="Position" value={designationLabel(effectiveDesignation)} />
                  <ReviewLine term="Sponsor" value={effectiveDesignation === "SVD" ? "No sponsor needed (top level)" : sponsorName ? `${sponsorName.displayName} (${designationLabel(sponsorName.designation)})` : "—"} />
                  <ReviewLine term="Team" value={effectiveDesignation === "SVD" ? teamName.trim() || "—" : (inheritedTeam ?? "—")} />
                  <ReviewLine term="Program Category" value={programCategory ? programCategoryLabel(programCategory, programOptions) : "—"} />
                  <ReviewLine term="Accreditation Status" value={accreditationStatus ? (ACCREDITATION_STATUS_OPTIONS.find((option) => option.value === accreditationStatus)?.label ?? "—") : "—"} />
                  <ReviewLine term="Approved Start" value={approvedStart || "—"} />
                  <ReviewLine term="Approved Expiry" value={expiryPreview ?? "—"} />
                </dl>
                {finalErrors.length > 0 ? (
                  <ul role="alert" className="tw:m-0 tw:list-disc tw:pl-5 tw:text-sm tw:text-destructive">
                    {finalErrors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                ) : null}
              </FormSection>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" className={`${footerButtonClass} tw:border-gray-300 tw:bg-gray-200 tw:text-gray-800 tw:hover:border-gray-400 tw:hover:bg-gray-300 tw:dark:border-gray-600 tw:dark:bg-gray-700 tw:dark:text-gray-100 tw:dark:hover:bg-gray-600`} onClick={requestClose}>
              Cancel
            </Button>
            {step > 0 ? (
              <Button type="button" variant="outline" className={footerButtonClass} onClick={handleBack}>
                Back
              </Button>
            ) : null}
            {step < LAST_STEP ? (
              <Button type="button" className={footerButtonClass} onClick={handleNext}>
                Next
              </Button>
            ) : (
              <Button type="button" className={footerButtonClass} loading={!confirmCreate && (submitting || createSeller.isPending)} disabled={!canComplete || confirmCreate} onClick={handleFinish}>
                {accreditationStatus === "pending" ? "Create Seller" : "Create & Accredit Seller"}
              </Button>
            )}
          </DialogFooter>
        </div>
        <ConfirmDialog
          open={confirmCreate}
          title={returning
            ? (accreditationStatus === "accredited" ? "Accredit Returning Seller?" : "Create Returning Seller as Pending?")
            : (accreditationStatus === "accredited" ? `Create and Accredit ${designationLabel(mode)}?` : `Create ${designationLabel(mode)} as Pending?`)}
          description={
            accreditationStatus === "accredited"
              ? `Confirm automatic accreditation number issuance for ${fullName}.`
              : `Confirm automatic accreditation number issuance for ${fullName}. Accreditation stays Pending.`
          }
          confirmText={accreditationStatus === "accredited" ? "Create & Accredit" : "Create Seller"}
          pending={submitting}
          onConfirm={() => void create()}
          onClose={() => setConfirmCreate(false)}
        />
        <ConfirmDialog
          open={confirmDiscard}
          title="Discard this form?"
          description="The details you entered will be lost."
          confirmText="Discard"
          danger
          onConfirm={() => {
            setConfirmDiscard(false);
            onClose();
          }}
          onClose={() => setConfirmDiscard(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ReviewLine({ term, value }: { term: string; value: string }) {
  return (
    <div className="tw:flex tw:gap-2">
      <dt className="tw:w-44 tw:shrink-0 tw:font-medium tw:text-muted-foreground">{term}:</dt>
      <dd className="tw:m-0 tw:min-w-0 tw:break-words">{value}</dd>
    </div>
  );
}
