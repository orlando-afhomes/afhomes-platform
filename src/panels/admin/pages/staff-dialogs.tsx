"use client";

import { Briefcase, ShieldCheck, SlidersHorizontal, UserRound, type LucideIcon } from "lucide-react";
import { EMPTY } from "@/shared/lib/empty-value";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { getSystemRoleLabel } from "@/panels/admin/role-label";
import { departmentRoleConfersAccess, resolveEmployeeEffectiveModules } from "@/modules/identity/permissions";
import type { StaffMember } from "@/modules/organization/types";
import {
  capitalizeAfterSpace,
  MAX_FACEBOOK_NAME_LENGTH,
  normalizeLandline,
  normalizePhilippineMobile,
  normalizePostalCode,
} from "@/shared/utils/input-sanitizers";
import {
  maskGovIdNumber,
  validateBarangay,
  validateCity,
  validateEmailAddress,
  validatePassword,
  validateConfirmPassword,
  validateFacebook,
  validateGovIdNumber,
  validateLandline,
  validateMiddleName,
  validateMobileNumber,
  validatePersonName,
  validatePrefix,
  validatePostalCode,
  validateProvince,
  validateStreet,
  validateSuffix,
  validateTinNumber,
  validatePastDate,
} from "@/shared/forms";
import { dialingPrefixFor } from "@/shared/data/philippine-locations";
import { isFullLandline, landlineWithAreaCode } from "./staff-landline";
import {
  EmailField,
  PasswordField,
  GovernmentIdFields,
  MiddleNameField,
  PersonNameField,
  PhilippineAddressFields,
  PhilippineLandlineField,
  PhilippineMobileField,
  PrefixField,
  ProfilePhotoUploader,
  RadioCardField,
  SelectField,
  StandardDateField,
  SuffixField,
  TextField,
  TinField,
} from "@/shared/forms/modern";
import { useFormDirty } from "@/shared/forms/modern/use-dirty";
import type { Account, AccountActionPolicy, AccountStatus } from "@/modules/accounts/types";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { FormGrid, FormSection } from "@/shared/components/modern/form-layout";
import { DetailList, DetailRow, InfoNote } from "@/shared/components/modern/detail-list";
import { ModuleAccessList } from "@/shared/components/modern/module-access";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { StepIndicator } from "@/shared/components/modern/step-indicator";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { CIVIL_CARDS, GENDER_CARDS } from "../components/customer-sections";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { LINKED_ACCOUNT_ACTION_LABELS, confirmLinkedAccountStatus, linkedAccountActions } from "./staff-actions";
import {
  useAccountPolicies,
  useCreateStaff,
  useDepartments,
  useEffectiveModuleIds,
  useRoleOptions,
  useStaff,
  useStaffPolicies,
  useUpdateLinkedAccountStatus,
  useUpdateStaff,
  useUploadStaffAvatar,
} from "@/data/queries";
import { useReferenceOptions } from "@/data/settings-queries";
import { PurgeRecordButton } from "../components/purge-button";

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .slice(0, 2)
    .join("");
}

const ADD_STEPS = ["Personal", "Address", "Employment", "Account", "Review"] as const;
const EDIT_STEPS = ["Personal", "Address", "Employment", "Review"] as const;

const BUTTON_CLASS = "tw:min-h-11 tw:sm:min-h-8";

/** Split a legacy single-string display name into parts for the name fields. */
function splitDisplayName(displayName: string): { first: string; middle: string; last: string } {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", middle: "", last: "" };
  if (parts.length === 1) return { first: parts[0], middle: "", last: "" };
  if (parts.length === 2) return { first: parts[0], middle: "", last: parts.slice(1).join(" ") };
  return { first: parts[0], middle: parts.slice(1, -1).join(" "), last: parts[parts.length - 1] };
}

/**
 * Account actions an Accounts-module holder may open from the profile; each
 * callback is passed only when the actor's account policy allows it.
 */
export type ProfileAccountActions = {
  onManageRoles?: () => void;
  onChangeStatus?: () => void;
};

/** Lazy-loaded staff dialog group: add/edit form and read-only profile. */
export function StaffDialogs({
  open,
  editStaff,
  profileStaff,
  profileAccountActions,
  profileAccount,
  profileAccountPolicy,
  onOpenEdit,
  onCloseForm,
  onCloseProfile,
}: {
  open: boolean;
  editStaff: StaffMember | null;
  profileStaff: StaffMember | null;
  profileAccountActions?: ProfileAccountActions;
  /** Full linked account, passed only to Accounts-module holders. */
  profileAccount?: Account | null;
  profileAccountPolicy?: AccountActionPolicy | null;
  onOpenEdit: (member: StaffMember) => void;
  onCloseForm: () => void;
  onCloseProfile: () => void;
}) {
  return (
    <>
      {open ? <StaffForm key={editStaff ? editStaff.id : "new"} editStaff={editStaff} onDone={onCloseForm} /> : null}
      <StaffProfileDialog
        profileStaff={profileStaff}
        accountActions={profileAccountActions}
        account={profileAccount ?? null}
        accountPolicy={profileAccountPolicy ?? null}
        onClose={onCloseProfile}
        onEdit={onOpenEdit}
      />
    </>
  );
}

type Errors = Partial<Record<string, string>>;

function StaffForm({ editStaff, onDone }: { editStaff: StaffMember | null; onDone: () => void }) {
  const departmentsQuery = useDepartments();
  const rolesQuery = useRoleOptions();
  const staffQuery = useStaff();
  const policiesQuery = useStaffPolicies();
  const accountPoliciesQuery = useAccountPolicies();
  const granted = useEffectiveModuleIds();
  const createStaff = useCreateStaff();
  const updateStaff = useUpdateStaff();
  const uploadAvatar = useUploadStaffAvatar();
  const steps = editStaff ? EDIT_STEPS : ADD_STEPS;
  const LAST_STEP = steps.length - 1;
  const bodyRef = useRef<HTMLDivElement>(null);
  // Department and role stay unchanged (and are not sent) when the actor may not change them.
  const assignmentRestriction = editStaff ? (policiesQuery.data?.[editStaff.id]?.assignmentRestriction ?? null) : null;
  const assignmentLocked = assignmentRestriction !== null;
  // Name and email sync to the linked account, which rejects protected-record
  // changes; other profile fields stay editable.
  const identityRestriction = editStaff ? (policiesQuery.data?.[editStaff.id]?.identityRestriction ?? null) : null;
  const identityLocked = identityRestriction !== null;

  const splitName = splitDisplayName(editStaff?.displayName ?? "");
  const [prefix, setPrefix] = useState(editStaff?.prefix ?? "");
  const [firstName, setFirstName] = useState(editStaff?.firstName ?? splitName.first);
  const [middleName, setMiddleName] = useState(editStaff?.middleName ?? splitName.middle);
  const [noMiddleName, setNoMiddleName] = useState(editStaff ? !(editStaff.middleName ?? splitName.middle).trim() : false);
  const [lastName, setLastName] = useState(editStaff?.lastName ?? splitName.last);
  const [suffix, setSuffix] = useState(editStaff?.suffix ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(editStaff?.dateOfBirth ?? "");
  const [mobileNumber, setMobileNumber] = useState(editStaff?.mobileNumber ?? "");
  const [email, setEmail] = useState(editStaff?.email ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [street, setStreet] = useState(editStaff?.street ?? "");
  const [province, setProvince] = useState(editStaff?.province ?? "");
  const [city, setCity] = useState(editStaff?.city ?? "");
  const [barangay, setBarangay] = useState(editStaff?.barangay ?? "");
  const [postalCode, setPostalCode] = useState(editStaff?.postalCode ?? "");
  const [telephone, setTelephone] = useState(editStaff?.telephone ?? "");
  const [facebook, setFacebook] = useState(editStaff?.facebook ?? "");
  const [tin, setTin] = useState(editStaff?.tin ?? "");
  const [gender, setGender] = useState<string | undefined>(editStaff?.gender ?? undefined);
  const [civilStatus, setCivilStatus] = useState<string | undefined>(editStaff?.civilStatus ?? undefined);
  const govIdOptions = useReferenceOptions("gov-id-type", [editStaff?.governmentIdType]);
  const [governmentIdType, setGovernmentIdType] = useState<string | undefined>(editStaff?.governmentIdType ?? undefined);
  const [governmentIdNumber, setGovernmentIdNumber] = useState(editStaff?.governmentIdNumber ?? "");
  const [departmentId, setDepartmentId] = useState(editStaff?.departmentId ?? "");
  const [departmentRoleId, setDepartmentRoleId] = useState(editStaff?.departmentRoleId ?? "");
  const [systemRoleIds, setSystemRoleIds] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(editStaff?.avatarUrl ?? null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  // Steps whose Next was pressed with errors: their messages show on every field of the step.
  const [shownSteps, setShownSteps] = useState<number[]>([]);
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const dial = dialingPrefixFor(province, city);
  // A number of the full length already contains its area code: no prefix, general rule.
  const landlineDigits = telephone.replace(/\D/g, "");
  const landlineFullNumber = isFullLandline(landlineDigits, dial.areaCode);
  // An unchanged saved number keeps the old general rule, so editing another
  // field is never blocked by a legacy local-number length.
  const landlineChanged = !editStaff || landlineDigits !== (editStaff.telephone ?? "").replace(/\D/g, "");

  const displayName = [firstName.trim(), noMiddleName ? "" : middleName.trim(), lastName.trim(), suffix.trim()]
    .filter(Boolean)
    .join(" ");
  const { dirty } = useFormDirty({
    prefix: prefix || null,
    firstName,
    middleName: noMiddleName ? null : middleName,
    noMiddleName,
    lastName,
    suffix: suffix || null,
    dateOfBirth,
    mobileNumber,
    email,
    password,
    confirmPassword,
    street,
    province,
    city,
    barangay,
    postalCode,
    telephone,
    facebook,
    tin,
    gender: gender ?? null,
    civilStatus: civilStatus ?? null,
    governmentIdType: governmentIdType ?? null,
    governmentIdNumber,
    departmentId,
    departmentRoleId,
    systemRoleIds: [...systemRoleIds].sort(),
    avatarUrl,
  });

  // Every new employee gets a linked Pending account (doc 01 §5, §6.2), created
  // atomically with the staff record; activation stays Admin/Super Admin only.
  const canProvisionAccounts = !editStaff;
  // Admin/Super Admin may also grant system roles to the new account.
  const canGrantSystemRoles = canProvisionAccounts && granted.has("accounts");
  const creatableRoles = accountPoliciesQuery.data?.creatableRoles ?? [];
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const staff = useMemo(() => staffQuery.data ?? [], [staffQuery.data]);

  const selectableDepartments = departments.filter((dept) => dept.status === "active" || dept.id === editStaff?.departmentId);
  // Only roles the actor may assign; the current role stays visible when locked.
  const availableRoles = useMemo(
    () => roles.filter((role) => role.departmentId === departmentId && (role.assignable || role.id === editStaff?.departmentRoleId)),
    [roles, departmentId, editStaff],
  );

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value);
    const current = roles.find((role) => role.id === departmentRoleId);
    if (!current || current.departmentId !== value) {
      setDepartmentRoleId("");
    }
  };

  const handleAvatarFile = (file: File) => {
    setAvatarError(null);
    if (!file.type.startsWith("image/")) {
      setAvatarError("Unsupported image format.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setAvatarError(`Image must be ${MAX_UPLOAD_LABEL} or smaller.`);
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = () => setAvatarUrl(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const requiredText = (value: string | undefined, label: string): string | null => (value && value.trim() ? null : `${label} is required.`);
  // A stored legacy ID stays saveable while it is unchanged; the current format applies when it is edited.
  const governmentIdChanged =
    !editStaff ||
    governmentIdNumber.trim() !== (editStaff.governmentIdNumber ?? "").trim() ||
    (governmentIdType ?? "") !== (editStaff.governmentIdType ?? "");

  /** Every rule runs on each render; messages appear live for filled fields and for all fields after a failed submit. */
  const rules: Errors = {
    firstName: validatePersonName(firstName, "First name") ?? undefined,
    prefix: validatePrefix(prefix) ?? undefined,
    middleName: validateMiddleName(middleName, noMiddleName) ?? undefined,
    lastName: validatePersonName(lastName, "Last name") ?? undefined,
    suffix: validateSuffix(suffix) ?? undefined,
    dateOfBirth: validatePastDate(dateOfBirth, "Birth date", "Birth date cannot be future.") ?? undefined,
    mobile: mobileNumber.trim() ? (validateMobileNumber(mobileNumber) ?? undefined) : undefined,
    email: validateEmailAddress(email) ?? undefined,
    password: !editStaff ? (validatePassword(password) ?? undefined) : undefined,
    confirmPassword: !editStaff ? (validateConfirmPassword(password, confirmPassword) ?? undefined) : undefined,
    street: validateStreet(street) ?? undefined,
    province: validateProvince(province) ?? undefined,
    city: validateCity(city) ?? undefined,
    barangay: validateBarangay(barangay) ?? undefined,
    postalCode: validatePostalCode(postalCode) ?? undefined,
    telephone: validateLandline(telephone, landlineChanged && !landlineFullNumber ? dial.areaCode : null) ?? undefined,
    facebook: validateFacebook(facebook) ?? undefined,
    tin: validateTinNumber(tin) ?? undefined,
    gender: requiredText(gender, "Gender") ?? undefined,
    civilStatus: requiredText(civilStatus, "Civil Status") ?? undefined,
    governmentIdType: requiredText(governmentIdType, "Government ID type") ?? undefined,
    governmentIdNumber: governmentIdChanged ? (validateGovIdNumber(governmentIdNumber, governmentIdType) ?? undefined) : undefined,
    department: !assignmentLocked && !departmentId ? "Department is required." : undefined,
    role: !assignmentLocked && !departmentRoleId ? "Department role is required." : undefined,
  };
  // Which step owns each rule; Review has no rules of its own.
  const stepOf: Record<string, number> = {
    firstName: 0, prefix: 0, middleName: 0, lastName: 0, suffix: 0, gender: 0, civilStatus: 0,
    dateOfBirth: 0, governmentIdType: 0, governmentIdNumber: 0,
    mobile: 0, email: 0,
    telephone: 1, facebook: 1, tin: 1,
    street: 1, province: 1, city: 1, barangay: 1, postalCode: 1,
    department: 2, role: 2,
    password: 3, confirmPassword: 3,
  };
  const liveKeys: Record<string, boolean> = { mobile: true, email: Boolean(email), postalCode: Boolean(postalCode), tin: Boolean(tin) };
  // Steps whose Next was pressed show all their messages; other fields validate live once filled.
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
    // jsdom and other minimal DOMs may not implement scrollTo; the step still opens.
    requestAnimationFrame(() => {
      if (typeof scroller.scrollTo === "function") scroller.scrollTo({ top });
    });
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

  const profilePayload = () => ({
    firstName: firstName.trim(),
    prefix: prefix.trim() ? prefix.trim() : null,
    middleName: noMiddleName ? null : middleName.trim(),
    lastName: lastName.trim(),
    suffix: suffix.trim() ? suffix.trim() : null,
    dateOfBirth: dateOfBirth.trim() || undefined,
    mobileNumber: mobileNumber.trim() ? normalizePhilippineMobile(mobileNumber) : null,
    street: street.trim(),
    province: province.trim(),
    city: city.trim(),
    barangay: barangay.trim(),
    postalCode: normalizePostalCode(postalCode),
    telephone: telephone.trim() ? normalizeLandline(telephone) : null,
    facebook: facebook.trim() || null,
    tin: tin.trim() ? tin.replace(/\D/g, "") : null,
    gender: gender ?? null,
    civilStatus: civilStatus ?? null,
    governmentIdType: governmentIdType ?? null,
    governmentIdNumber: governmentIdNumber.trim(),
  });

  /** Duplicate email and assignment checks; throws a user-facing message. */
  const prepare = (): { departmentId: string; departmentRoleId: string; position: string } | null => {
    const duplicate = staff.find((member) => member.email.toLowerCase() === email.trim().toLowerCase() && member.id !== editStaff?.id);
    if (duplicate) throw new Error("An employee with this email already exists.");
    // Department and role are validated and sent only when the actor may change them.
    if (assignmentLocked) return null;
    const dept = departments.find((item) => item.id === departmentId);
    if (!dept || dept.status !== "active") throw new Error("Selected department is not active.");
    const role = roles.find((item) => item.id === departmentRoleId);
    if (!role || role.departmentId !== departmentId) throw new Error("Selected role does not belong to the selected department.");
    if (role.status !== "active") throw new Error("Selected role is not active.");
    // Single concept: Position mirrors the assigned department Role name.
    return { departmentId, departmentRoleId, position: role.name };
  };

  const save = async () => {
    setSubmitting(true);
    try {
      const assignment = prepare();
      if (editStaff) {
        let nextAvatarUrl = avatarUrl;
        if (avatarFile) {
          const uploaded = await uploadAvatar.mutateAsync({ id: editStaff.id, file: avatarFile });
          nextAvatarUrl = uploaded.avatarUrl;
          setAvatarUrl(nextAvatarUrl);
          setAvatarFile(null);
        }
        await updateStaff.mutateAsync({
          id: editStaff.id,
          displayName,
          ...(assignment ?? {}),
          email: email.trim(),
          avatarUrl: nextAvatarUrl,
          ...profilePayload(),
        });
        setConfirmSave(false);
        onDone();
        toast.success("Staff updated successfully.", { description: `${displayName} has been saved.` });
        return;
      }
      if (!assignment) throw new Error("Department role is required.");
      // One repository call creates the staff record and its Pending account together.
      const created = await createStaff.mutateAsync({
        displayName,
        ...assignment,
        email: email.trim(),
        avatarUrl: null,
        provisionPendingAccount: true,
        initialPassword: password,
        // Only Accounts-module holders see the picker; the repository re-checks each role.
        ...(canGrantSystemRoles && systemRoleIds.length > 0 ? { systemRoleIds } : {}),
        ...profilePayload(),
      });
      if (avatarFile) {
        try {
          await uploadAvatar.mutateAsync({ id: created.id, file: avatarFile });
        } catch {
          toast.error("Staff added, but the photo could not be uploaded.");
        }
      }
      onDone();
      toast.success("Staff added successfully.", { description: `${displayName} has been added with a Pending account.` });
    } catch (err) {
      setConfirmSave(false);
      notify.actionError(err, editStaff ? "Update failed." : "Add failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    // Enter and Next move through the steps; the save path runs only from Review.
    if (step < LAST_STEP) {
      handleNext();
      return;
    }
    const invalidSteps = [
      ...new Set(
        Object.entries(rules)
          .filter(([, message]) => Boolean(message))
          .map(([key]) => stepOf[key]),
      ),
    ];
    if (invalidSteps.length > 0) {
      setShownSteps((previous) => [...new Set([...previous, ...invalidSteps])]);
      const target = Math.min(...invalidSteps);
      moveScroll(step, target);
      setStep(target);
      focusFirstInvalid();
      return;
    }
    if (editStaff) {
      // Preflight before asking, so a duplicate or inactive assignment is reported first.
      try {
        prepare();
      } catch (err) {
        notify.actionError(err, "Update failed.");
        return;
      }
      setConfirmSave(true);
    } else {
      void save();
    }
  };

  // A dirty form asks before it is thrown away; a clean one closes at once.
  const requestClose = () => {
    if (submitting) return;
    if (dirty) setConfirmDiscard(true);
    else onDone();
  };

  return (
    <Dialog open onOpenChange={(next) => (!next ? requestClose() : undefined)} disablePointerDismissal>
      <DialogContent className="tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{editStaff ? "Edit Staff" : "Add Staff"}</DialogTitle>
          <DialogDescription>
            {editStaff ? "Update the employee's profile and assignment." : "Add an employee. A linked Pending account is created with the record."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="tw:flex tw:flex-col tw:gap-4">
          <div ref={bodyRef} className="tw:flex tw:flex-col tw:gap-4">
            <StepIndicator steps={steps} current={step} onStepClick={goTo} />

            {step === 0 ? (
              <div className="tw:flex tw:flex-col tw:gap-5">
                <FormSection title="Profile Photo">
                  <ProfilePhotoUploader
                    value={avatarUrl}
                    onSelect={handleAvatarFile}
                    onClear={() => { setAvatarUrl(null); setAvatarFile(null); }}
                    error={avatarError}
                  />
                </FormSection>
                <FormSection title="Personal Details">
                  {identityLocked ? <InfoNote>{identityRestriction}</InfoNote> : null}
                  <FormGrid>
                    <PersonNameField id="staff-first-name" label="First Name" required value={firstName} onChange={setFirstName} placeholder="First Name" disabled={identityLocked} error={visible("firstName")} />
                    <MiddleNameField
                      id="staff-middle-name"
                      label="Middle Name"
                      required
                      value={middleName}
                      onChange={setMiddleName}
                      noMiddleName={noMiddleName}
                      onNoMiddleNameChange={setNoMiddleName}
                      placeholder="Middle Name"
                      disabled={identityLocked}
                      error={visible("middleName")}
                    />
                    <PersonNameField id="staff-last-name" label="Last Name" required value={lastName} onChange={setLastName} placeholder="Last Name" disabled={identityLocked} error={visible("lastName")} />
                    <SuffixField id="staff-suffix" value={suffix || undefined} onChange={setSuffix} disabled={identityLocked} error={visible("suffix")} />
                    <PrefixField id="staff-prefix" value={prefix || undefined} onChange={setPrefix} disabled={identityLocked} error={visible("prefix")} />
                  </FormGrid>
                  <FormGrid>
                    <StandardDateField id="staff-date-of-birth" label="Birth Date" required value={dateOfBirth} onChange={setDateOfBirth} error={visible("dateOfBirth")} />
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
                      errorType={visible("governmentIdType")}
                      errorIdNumber={visible("governmentIdNumber")}
                    />
                  </FormGrid>
                </FormSection>
                <FormSection title="Contact Information">
                  <FormGrid>
                    <PhilippineMobileField id="staff-mobile" label="Mobile Number" fixedPrefix value={mobileNumber} onChange={setMobileNumber} error={visible("mobile")} />
                    <EmailField id="staff-email" label="Email" required value={email} onChange={setEmail} error={visible("email")} disabled={identityLocked} className="tw:sm:col-span-2" />
                  </FormGrid>
                </FormSection>
              </div>
            ) : null}

            {step === 1 ? (
              <div className="tw:flex tw:flex-col tw:gap-5">
                <FormSection title="Address">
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
                    <PhilippineLandlineField
                      id="staff-telephone"
                      label="Landline"
                      value={telephone}
                      onChange={setTelephone}
                      maxLength={15}
                      error={visible("telephone")}
                      countryCode={landlineFullNumber ? "" : dial.countryCode}
                      areaCode={landlineFullNumber ? undefined : (dial.areaCode ?? undefined)}
                      hint={!landlineFullNumber && dial.areaCode ? "Area code filled from the address." : undefined}
                    />
                    <TextField
                      id="staff-facebook"
                      label="Facebook"
                      value={facebook}
                      onChange={(value) => setFacebook(capitalizeAfterSpace(value))}
                      onBlur={() => setFacebook(facebook.trim().replace(/\s+/g, " "))}
                      maxLength={MAX_FACEBOOK_NAME_LENGTH}
                      hint={`Maximum ${MAX_FACEBOOK_NAME_LENGTH} characters.`}
                      placeholder="Juan Dela Cruz"
                      error={visible("facebook")}
                    />
                    <TinField id="staff-tin" label="TIN" value={tin} onChange={setTin} placeholder="TIN" error={visible("tin")} />
                  </FormGrid>
                </FormSection>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="tw:flex tw:flex-col tw:gap-5">
                <FormSection title="Employment">
                  {assignmentRestriction ? <InfoNote>{assignmentRestriction}</InfoNote> : null}
                  <FormGrid>
                    <SelectField
                      id="staff-department"
                      label="Department"
                      required
                      value={departmentId || undefined}
                      options={selectableDepartments.map((dept) => ({ value: dept.id, label: dept.name }))}
                      onChange={handleDepartmentChange}
                      placeholder="Select department"
                      loading={departmentsQuery.isLoading}
                      disabled={assignmentLocked}
                      error={visible("department")}
                    />
                    {availableRoles.length === 0 ? (
                      <div className="tw:flex tw:flex-col tw:gap-1.5">
                        <Label>
                          Role <span aria-hidden="true">*</span>
                        </Label>
                        <p className="tw:text-sm tw:text-muted-foreground">
                          {departmentId ? "No roles you can assign in this department." : "Select department first to continue."}
                        </p>
                        {visible("role") ? (
                          <p role="alert" className="tw:text-sm tw:text-destructive">
                            {visible("role")}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <SelectField
                        id="staff-role"
                        label="Role"
                        required
                        value={departmentRoleId || undefined}
                        options={availableRoles.map((role) => ({ value: role.id, label: role.name }))}
                        onChange={setDepartmentRoleId}
                        placeholder="Select role"
                        loading={rolesQuery.isLoading}
                        disabled={assignmentLocked}
                        error={visible("role")}
                      />
                    )}
                  </FormGrid>
                </FormSection>
              </div>
            ) : null}

            {step === 3 && canProvisionAccounts ? (
              <div className="tw:flex tw:flex-col tw:gap-5">
                <FormSection title="Account Credentials">
                  <p className="tw:text-sm tw:text-muted-foreground">
                    The account starts Pending. After activating it in Staff &amp; Access, give the person this starting password. They must change it at first sign-in.
                  </p>
                  <FormGrid>
                    <PasswordField id="staff-password" label="Starting Password" required value={password} onChange={setPassword} error={visible("password")} hint="At least 12 characters." />
                    <PasswordField id="staff-confirm-password" label="Confirm Password" required value={confirmPassword} onChange={setConfirmPassword} error={visible("confirmPassword")} />
                  </FormGrid>
                </FormSection>
                {canGrantSystemRoles ? (
                  <FormSection title="System Access">
                    <p className="tw:text-sm tw:text-muted-foreground">
                      The account starts Pending until an Administrator or Super Administrator activates it. System roles are optional.
                    </p>
                    {creatableRoles.length > 0 ? (
                      <div role="group" aria-label="System roles" className="tw:grid tw:grid-cols-1 tw:gap-1 tw:sm:grid-cols-2">
                        {creatableRoles.map((role) => (
                          <label key={role} className="tw:flex tw:min-h-11 tw:cursor-pointer tw:items-center tw:gap-2 tw:sm:min-h-8">
                            <Checkbox
                              checked={systemRoleIds.includes(role)}
                              onCheckedChange={(checked) =>
                                setSystemRoleIds((current) => (checked ? [...current, role] : current.filter((id) => id !== role)))
                              }
                            />
                            {getSystemRoleLabel(role)}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <InfoNote>You cannot assign any system role.</InfoNote>
                    )}
                  </FormSection>
                ) : null}
              </div>
            ) : null}

            {step === LAST_STEP ? (
              <div className="tw:flex tw:flex-col tw:gap-5">
                <FormSection title="Review and Confirmation">
                  <DetailList>
                    <DetailRow term="Name">{displayName || EMPTY}</DetailRow>
                    <DetailRow term="Birth Date">{dateOfBirth || EMPTY}</DetailRow>
                    <DetailRow term="Email">{email.trim() || EMPTY}</DetailRow>
                    <DetailRow term="Mobile Number">{mobileNumber.trim() || EMPTY}</DetailRow>
                    <DetailRow term="Landline">
                      {telephone.trim() ? landlineWithAreaCode(telephone, province, city) : EMPTY}
                    </DetailRow>
                    <DetailRow term="Address">
                      {[street, barangay, city, province, postalCode].map((part) => part.trim()).filter(Boolean).join(", ") || EMPTY}
                    </DetailRow>
                    <DetailRow term="Gender">{gender?.trim() || EMPTY}</DetailRow>
                    <DetailRow term="Civil Status">{civilStatus?.trim() || EMPTY}</DetailRow>
                    <DetailRow term="Government ID">
                      {governmentIdType
                        ? governmentIdNumber.trim()
                          ? `${governmentIdType} (${maskGovIdNumber(governmentIdNumber)})`
                          : governmentIdType
                        : EMPTY}
                    </DetailRow>
                    <DetailRow term="Department">
                      {selectableDepartments.find((dept) => dept.id === departmentId)?.name ?? EMPTY}
                    </DetailRow>
                    <DetailRow term="Role">{roles.find((role) => role.id === departmentRoleId)?.name ?? EMPTY}</DetailRow>
                    {canProvisionAccounts ? (
                      <DetailRow term="System Access">
                        {systemRoleIds.length > 0 ? systemRoleIds.map((role) => getSystemRoleLabel(role)).join(", ") : EMPTY}
                      </DetailRow>
                    ) : null}
                  </DetailList>
                </FormSection>
              </div>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="gray" onClick={requestClose} className={BUTTON_CLASS}>
                Cancel
              </Button>
              {step > 0 ? (
                <Button type="button" variant="outline" onClick={handleBack} className={BUTTON_CLASS}>
                  Back
                </Button>
              ) : null}
              {step < LAST_STEP ? (
                <Button key="staff-next" type="button" onClick={handleNext} className={BUTTON_CLASS}>
                  Next
                </Button>
              ) : (
                <Button key="staff-submit" type="submit" loading={submitting} disabled={!dirty} className={BUTTON_CLASS}>
                  {editStaff ? "Save" : "Add"}
                </Button>
              )}
            </DialogFooter>
          </div>
        </form>
        {editStaff ? (
          <ConfirmDialog
            open={confirmSave}
            title={`Save Changes to ${displayName}?`}
            description="The staff record will be updated."
            confirmText="Save"
            pending={submitting}
            onConfirm={() => void save()}
            onClose={() => setConfirmSave(false)}
          />
        ) : null}
        <ConfirmDialog
          open={confirmDiscard}
          title="Discard this form?"
          description="The details you entered will be lost."
          confirmText="Discard"
          danger
          onConfirm={() => {
            setConfirmDiscard(false);
            onDone();
          }}
          onClose={() => setConfirmDiscard(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Employee detail in three sections: Profile (identity and contact), Employment
 * (assignment), and Account Access (linked account). Everything here is
 * read-only; edits and account actions reuse the existing Staff form and the
 * Account dialogs, each running one repository operation per user action.
 */
function StaffProfileDialog({
  profileStaff,
  accountActions,
  account,
  accountPolicy,
  onClose,
  onEdit,
}: {
  profileStaff: StaffMember | null;
  accountActions?: ProfileAccountActions;
  account: Account | null;
  accountPolicy: AccountActionPolicy | null;
  onClose: () => void;
  onEdit: (member: StaffMember) => void;
}) {
  const departmentsQuery = useDepartments();
  const rolesQuery = useRoleOptions();
  const policiesQuery = useStaffPolicies();
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const staffPolicy = profileStaff ? (policiesQuery.data?.[profileStaff.id] ?? null) : null;
  const linkedAccount = staffPolicy?.linkedAccount ?? null;
  const assignedRole = profileStaff ? (roles.find((item) => item.id === profileStaff.departmentRoleId) ?? null) : null;
  const roleDepartment = assignedRole ? departments.find((item) => item.id === assignedRole.departmentId) : null;
  // A department role only confers access while employee, role, and department are all active.
  const roleConfersAccess = departmentRoleConfersAccess({
    staffStatus: profileStaff?.status,
    roleStatus: assignedRole?.status,
    departmentStatus: roleDepartment?.status,
  });
  const effectiveModules = account
    ? resolveEmployeeEffectiveModules({
        accountStatus: account.status,
        systemRoles: account.roleIds,
        departmentRoleModuleIds: assignedRole && roleConfersAccess ? assignedRole.moduleIds : null,
      })
    : [];

  return (
    <Dialog open={profileStaff !== null} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Employee Profile</DialogTitle>
          <DialogDescription>Profile, employment, and account access.</DialogDescription>
        </DialogHeader>
        {profileStaff ? (
          <div className="tw:flex tw:flex-col tw:gap-4">
            <div className="tw:flex tw:items-center tw:gap-4 tw:rounded-xl tw:bg-primary/5 tw:p-4 tw:ring-1 tw:ring-primary/10">
              <span className="tw:inline-flex tw:shrink-0 tw:rounded-full tw:bg-card tw:p-0.5 tw:ring-2 tw:ring-primary/30">
                <Avatar className="tw:size-16 tw:text-lg">
                  {profileStaff.avatarUrl ? <AvatarImage src={profileStaff.avatarUrl} alt="" /> : null}
                  <AvatarFallback>{initials(profileStaff.displayName)}</AvatarFallback>
                </Avatar>
              </span>
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5">
                <div className="tw:text-xl tw:leading-tight tw:font-bold">{profileStaff.displayName}</div>
                <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-x-2 tw:gap-y-1 tw:text-muted-foreground">
                  <span>{profileStaff.position}</span>
                  {departments.find((item) => item.id === profileStaff.departmentId) ? <span aria-hidden="true">·</span> : null}
                  <span>{departments.find((item) => item.id === profileStaff.departmentId)?.name}</span>
                </div>
              </div>
            </div>

            <ProfileSection title="Profile" icon={UserRound}>
              {staffPolicy?.identityRestriction ? <InfoNote>{staffPolicy.identityRestriction}</InfoNote> : null}
              <DetailList>
                <DetailRow term="Email">{profileStaff.email}</DetailRow>
                {profileStaff.prefix ? <DetailRow term="Prefix">{profileStaff.prefix}</DetailRow> : null}
                {profileStaff.suffix ? <DetailRow term="Suffix">{profileStaff.suffix}</DetailRow> : null}
                {profileStaff.mobileNumber ? <DetailRow term="Mobile Number">{profileStaff.mobileNumber}</DetailRow> : null}
                {profileStaff.street ? (
                  <DetailRow term="Address">
                    {[profileStaff.street, profileStaff.barangay, profileStaff.city, profileStaff.province, profileStaff.postalCode]
                      .filter(Boolean)
                      .join(", ")}
                  </DetailRow>
                ) : null}
                {profileStaff.telephone ? (
                  <DetailRow term="Telephone">
                    {landlineWithAreaCode(profileStaff.telephone, profileStaff.province ?? "", profileStaff.city ?? "")}
                  </DetailRow>
                ) : null}
                {profileStaff.facebook ? <DetailRow term="Facebook">{profileStaff.facebook}</DetailRow> : null}
                {profileStaff.tin ? <DetailRow term="TIN">{profileStaff.tin}</DetailRow> : null}
                {profileStaff.gender ? <DetailRow term="Gender">{profileStaff.gender}</DetailRow> : null}
                {profileStaff.civilStatus ? <DetailRow term="Civil Status">{profileStaff.civilStatus}</DetailRow> : null}
                {profileStaff.governmentIdType ? (
                  <DetailRow term="Government ID">
                    {profileStaff.governmentIdNumber
                      ? `${profileStaff.governmentIdType} (${maskGovIdNumber(profileStaff.governmentIdNumber)})`
                      : profileStaff.governmentIdType}
                  </DetailRow>
                ) : null}
              </DetailList>
            </ProfileSection>

            <ProfileSection title="Employment" icon={Briefcase}>
              {staffPolicy?.assignmentRestriction ? <InfoNote>{staffPolicy.assignmentRestriction}</InfoNote> : null}
              <DetailList>
                <DetailRow term="Department">{departments.find((item) => item.id === profileStaff.departmentId)?.name ?? EMPTY}</DetailRow>
                <DetailRow term="Position">{profileStaff.position || EMPTY}</DetailRow>
                <DetailRow term="Role">{assignedRole?.name ?? EMPTY}</DetailRow>
                <DetailRow term="Employment status">
                  <StatusBadge status={profileStaff.status} />
                </DetailRow>
              </DetailList>
            </ProfileSection>

            <ProfileSection title="Account Access" icon={ShieldCheck}>
              {linkedAccount ? (
                <>
                  {accountPolicy?.restriction ? <InfoNote>{accountPolicy.restriction}</InfoNote> : null}
                  <DetailList>
                    <DetailRow term="Account email">{linkedAccount.email}</DetailRow>
                    <DetailRow term="Account status">
                      <StatusBadge status={linkedAccount.status} />
                    </DetailRow>
                    {account ? (
                      <DetailRow term="System roles">
                        {account.roleIds.length > 0 ? account.roleIds.map((role) => getSystemRoleLabel(role)).join(", ") : EMPTY}
                      </DetailRow>
                    ) : null}
                  </DetailList>
                  {account ? (
                    <div className="tw:flex tw:flex-col tw:gap-2">
                      <span className="tw:text-xs tw:font-medium tw:text-muted-foreground">Effective module access</span>
                      <ModuleAccessList
                        moduleIds={effectiveModules}
                        label="Effective module access"
                        emptyText={account.status === "active" ? "No modules granted." : "None until the account is active"}
                      />
                    </div>
                  ) : null}
                  {/* The full status dialog supersedes the Staff suspend/deactivate shortcut. */}
                  {!accountActions?.onChangeStatus ? (
                    <LinkedAccountActions
                      staffId={profileStaff.id}
                      staffName={profileStaff.displayName}
                      allowedStatuses={linkedAccount.allowedStatuses}
                      isProtected={linkedAccount.isProtected}
                      restrictionShown={Boolean(accountPolicy?.restriction)}
                    />
                  ) : null}
                </>
              ) : (
                <InfoNote title="No Linked Account">This employee has no linked account, so there is no system access to manage.</InfoNote>
              )}
            </ProfileSection>

            <DialogFooter className="tw:sticky tw:bottom-0 tw:-mx-4 tw:-mb-4 tw:border-t tw:border-border tw:bg-popover tw:px-4 tw:py-3">
              {/* All profile actions in one row; on a phone each button shrinks and the labels stay on one line. */}
              <div className="tw:flex tw:w-full tw:flex-nowrap tw:gap-2 tw:sm:w-auto">
                {accountActions?.onManageRoles ? (
                  <Button type="button" variant="indigo" className={`${BUTTON_CLASS} tw:min-w-0 tw:flex-1 tw:px-2 tw:sm:flex-none tw:sm:px-4`} onClick={accountActions.onManageRoles}>
                    <ShieldCheck aria-hidden="true" /> System Roles
                  </Button>
                ) : null}
                {accountActions?.onChangeStatus ? (
                  <Button type="button" variant="warning" className={`${BUTTON_CLASS} tw:min-w-0 tw:flex-1 tw:px-2 tw:sm:flex-none tw:sm:px-4`} onClick={accountActions.onChangeStatus}>
                    <SlidersHorizontal aria-hidden="true" /> Change Status
                  </Button>
                ) : null}
                <Button type="button" className={`${BUTTON_CLASS} tw:min-w-0 tw:flex-1 tw:px-2 tw:sm:flex-none tw:sm:px-4`} onClick={() => onEdit(profileStaff)}>
                  Edit
                </Button>
                <PurgeRecordButton type="staff" recordId={profileStaff.id} onDone={onClose} />
              </div>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ProfileSection({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="tw:flex tw:flex-col tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-4">
      <h3 className="tw:flex tw:items-center tw:gap-2.5 tw:text-sm tw:font-semibold">
        <span aria-hidden="true" className="tw:flex tw:size-8 tw:items-center tw:justify-center tw:rounded-lg tw:bg-primary/10 tw:text-primary">
          <Icon className="tw:size-4" />
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Staff/Employees authority over a linked non-protected account: activate,
 * suspend or deactivate (doc 01 §7; A4). HR never activates an Administrator
 * account; the repository enforces that and omits the option.
 */
function LinkedAccountActions({
  staffId,
  staffName,
  allowedStatuses,
  isProtected,
  restrictionShown,
}: {
  staffId: string;
  staffName: string;
  allowedStatuses: AccountStatus[];
  isProtected: boolean;
  /** The account policy already explains the restriction above. */
  restrictionShown: boolean;
}) {
  const updateStatus = useUpdateLinkedAccountStatus();
  const { confirmRun, dialog } = useConfirmRun();
  const actions = linkedAccountActions(allowedStatuses);
  if (actions.length === 0) {
    return isProtected && !restrictionShown ? (
      <InfoNote>Protected Super Administrator account. Only a Super Administrator can change its status.</InfoNote>
    ) : null;
  }
  return (
    <div className="tw:flex tw:flex-wrap tw:gap-2">
      {actions.map((status) => (
        <Button
          key={status}
          type="button"
          variant={status === "active" ? "success" : "destructive"}
          className={BUTTON_CLASS}
          onClick={() => confirmLinkedAccountStatus(confirmRun, staffName, status, () => updateStatus.mutateAsync({ staffId, status }))}
        >
          {LINKED_ACCOUNT_ACTION_LABELS[status]}
        </Button>
      ))}
      {dialog}
    </div>
  );
}
