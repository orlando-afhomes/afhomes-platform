"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { KeyRound, Pencil } from "lucide-react";
import type { LinkedAccountSummary } from "@/modules/accounts/types";
import { composeDisplayName, splitDisplayName } from "@/modules/organization/name";
import type { StaffMember } from "@/modules/organization/types";
import {
  useDepartments,
  useEffectiveModuleIds,
  useMembers,
  useMyProfile,
  useRequestPasswordReset,
  useUpdateStaff,
  useUploadStaffAvatar,
} from "@/data/queries";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { PageContainer } from "@/shared/components/modern/page-container";
import { Breadcrumbs } from "@/shared/components/modern/breadcrumbs";
import { AppAlert } from "@/shared/components/modern/app-alert";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { PageHeader } from "@/shared/components/modern/page-header";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { CardSection } from "@/shared/components/modern/card-section";
import { dialingPrefixFor } from "@/shared/data/philippine-locations";
import { useReferenceOptions } from "@/data/settings-queries";
import { isFullLandline, landlineWithAreaCode } from "./staff-landline";
import { CIVIL_CARDS, GENDER_CARDS } from "../components/customer-sections";
import { StepIndicator } from "@/shared/components/modern/step-indicator";
import { DetailList, DetailRow } from "@/shared/components/modern/detail-list";
import { ErrorState } from "@/shared/components/modern/error-state";
import { FormGrid, FormSection } from "@/shared/components/modern/form-layout";
import {
  EmailField,
  GovernmentIdFields,
  MiddleNameField,
  PersonNameField,
  PhilippineAddressFields,
  PhilippineLandlineField,
  PhilippineMobileField,
  PrefixField,
  ProfilePhotoUploader,
  RadioCardField,
  SuffixField,
  StandardDateField,
  TextField,
  TinField,
  TIN_DISPLAY_LENGTH,
} from "@/shared/forms/modern";
import { useFormDirty } from "@/shared/forms/modern/use-dirty";
import {
  maskGovIdNumber,
  validateBarangay,
  validateCity,
  validateEmailAddress,
  validateFacebook,
  validateGovIdNumber,
  validateLandline,
  validateMiddleName,
  validateMobileNumber,
  validatePastDate,
  validatePersonName,
  validatePrefix,
  validatePostalCode,
  validateProvince,
  validateStreet,
  validateSuffix,
  validateTinNumber,
} from "@/shared/forms";
import {
  capitalizeAfterSpace,
  cleanEmailInput,
  MAX_FACEBOOK_NAME_LENGTH,
  normalizeLandline,
  normalizePhilippineMobile,
  normalizePostalCode,
} from "@/shared/utils/input-sanitizers";
import { validateProfileImageFile } from "@/shared/forms/validation/image";
import { MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { FormSkeleton } from "@/shared/components/modern/skeletons";

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .slice(0, 2)
    .join("");
}

/** Self-service profile page: name, email, avatar, and password for the
 *  signed-in identity; department and role are read-only. */
export function MyAccountPage() {
  const { identity } = useDevIdentity();
  const granted = useEffectiveModuleIds();
  const profileQuery = useMyProfile();
  // The Edit button sits in the page header, level with the title; only it opens the form.
  const [editing, setEditing] = useState(false);
  const canOpenEdit = granted.has("staff") && Boolean(profileQuery.data) && !editing;

  if (identity.status !== "active") {
    return (
      <PageContainer>
        <PageHeader title="Access Restricted" description="This account does not have access to My Account." />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Breadcrumbs items={[{ label: "Dashboard", href: "/admin" }, { label: "My Account" }]} />
      <PageHeader
        title="My Account"
        className="tw:max-w-3xl"
        actions={
          canOpenEdit ? (
            <Button type="button" onClick={() => setEditing(true)} className={BUTTON_CLASS}>
              <Pencil aria-hidden="true" /> Edit
            </Button>
          ) : undefined
        }
      />
      <MyAccountForm key={identity.id} editing={editing} onEditingChange={setEditing} />
      <MyReferralCodeCard />
    </PageContainer>
  );
}

/** Read-only referral code of the signed-in sales member. Renders nothing for identities without a member record. */
function MyReferralCodeCard() {
  const { identity } = useDevIdentity();
  const membersQuery = useMembers();
  const currentMember = (membersQuery.data ?? []).find((member) => member.id === identity.memberId) ?? null;
  if (!identity.memberId || !currentMember) return null;
  return (
    <CardSection title="My Referral Code">
      <DetailList>
        <DetailRow term="Code">{currentMember.referralCode ?? "—"}</DetailRow>
        <DetailRow term="Status">{currentMember.referralCode ? "Existing code" : EMPTY}</DetailRow>
      </DetailList>
    </CardSection>
  );
}

function MyAccountForm({ editing, onEditingChange }: { editing: boolean; onEditingChange: (editing: boolean) => void }) {
  const profileQuery = useMyProfile();
  if (profileQuery.isLoading) return <div role="status" aria-busy="true" className="tw:mt-3"><span className="tw:sr-only">Loading…</span><FormSkeleton fields={4} /></div>;
  // A failed profile load reads as a retryable error, never as a missing record.
  if (profileQuery.error) {
    return <ErrorState text={profileQuery.error instanceof Error ? profileQuery.error.message : undefined} onRetry={() => void profileQuery.refetch()} />;
  }
  const profile = profileQuery.data ?? null;
  if (!profile) {
    return (
      <AccountOnly />
    );
  }
  return <MyAccountProfileForm key={profile.staff.id} staff={profile.staff} linkedAccount={profile.linkedAccount} editing={editing} onEditingChange={onEditingChange} />;
}

/** An account without a staff record, such as a seller's, may still ask for a password reset (doc 01 section 6.2.1). */
function AccountOnly() {
  const { identity } = useDevIdentity();
  const reset = useRequestPasswordReset();
  const [notice, setNotice] = useState<string | null>(null);
  const send = () => reset.mutateAsync(identity.id).then(({ message }) => setNotice(message), (error: unknown) => notify.actionError(error, "Password reset failed."));
  return (
    <div className="tw:my-3 tw:flex tw:max-w-3xl tw:flex-col tw:gap-4">
      <CardSection title="Profile Information">
        <div className="tw:flex tw:items-center tw:gap-3">
          <Avatar className="tw:size-16 tw:text-lg"><AvatarFallback>{initials(identity.displayName)}</AvatarFallback></Avatar>
          <span className="tw:text-lg tw:font-semibold">{identity.displayName}</span>
        </div>
      </CardSection>
      <CardSection title="Change Password">
        <p className="tw:text-sm tw:text-muted-foreground">Send a secure reset link to your email. Your current password keeps working until you use the link.</p>
        <div className="tw:flex tw:justify-end">
          <Button type="button" variant="outline" loading={reset.isPending} onClick={() => void send()} className={BUTTON_CLASS}>
            <KeyRound aria-hidden="true" /> Send password reset email
          </Button>
        </div>
      </CardSection>
      <AppAlert open={notice !== null} title="Password reset requested" description={notice ?? ""} confirmText="Done" onConfirm={() => setNotice(null)} onClose={() => setNotice(null)} />
    </div>
  );
}

const STEPS = ["Personal", "Contact & Address", "Employment", "Review"] as const;
const LAST_STEP = STEPS.length - 1;
const BUTTON_CLASS = "tw:min-h-11 tw:sm:min-h-8";

/** Which step owns each rule; Employment and Review have none. */
const STEP_OF: Record<string, number> = {
  prefix: 0, firstName: 0, middleName: 0, lastName: 0, suffix: 0, gender: 0, civilStatus: 0, governmentIdType: 0, governmentIdNumber: 0,
  mobile: 1, email: 1, telephone: 1, facebook: 1, tin: 1, street: 1, province: 1, city: 1, barangay: 1, postalCode: 1,
};

/**
 * The edit form, opened only from the Edit button: personal profile only, in
 * the same steps as Edit Staff. Department, permissions, and account
 * status are read-only here: they cannot be self-modified (S3-04) and are not sent.
 */
function MyAccountEditForm({ staff, linkedAccount, onClose }: { staff: StaffMember; linkedAccount: LinkedAccountSummary | null; onClose: () => void }) {
  const granted = useEffectiveModuleIds();
  const departmentsQuery = useDepartments();
  const updateStaff = useUpdateStaff();
  const uploadAvatar = useUploadStaffAvatar();
  const formRef = useRef<HTMLFormElement>(null);

  const canEditProfile = granted.has("staff");
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);

  const split = splitDisplayName(staff.displayName);
  const [prefix, setPrefix] = useState(staff.prefix ?? "");
  const [firstName, setFirstName] = useState(staff.firstName ?? split.first);
  const [middleName, setMiddleName] = useState(staff.middleName ?? split.middle);
  const [noMiddleName, setNoMiddleName] = useState(!(staff.middleName ?? split.middle).trim());
  const [lastName, setLastName] = useState(staff.lastName ?? split.last);
  const [suffix, setSuffix] = useState(staff.suffix ?? "");
  const [gender, setGender] = useState<string | undefined>(staff.gender ?? undefined);
  const [civilStatus, setCivilStatus] = useState<string | undefined>(staff.civilStatus ?? undefined);
  const govIdOptions = useReferenceOptions("gov-id-type", [staff.governmentIdType]);
  const [governmentIdType, setGovernmentIdType] = useState<string | undefined>(staff.governmentIdType ?? undefined);
  const [governmentIdNumber, setGovernmentIdNumber] = useState(staff.governmentIdNumber ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(staff.dateOfBirth ?? "");
  const [mobileNumber, setMobileNumber] = useState(staff.mobileNumber ?? "");
  const [email, setEmail] = useState(staff.email);
  const [telephone, setTelephone] = useState(staff.telephone ?? "");
  const [facebook, setFacebook] = useState(staff.facebook ?? "");
  const [tin, setTin] = useState(staff.tin ?? "");
  const [street, setStreet] = useState(staff.street ?? "");
  const [province, setProvince] = useState(staff.province ?? "");
  const [city, setCity] = useState(staff.city ?? "");
  const [barangay, setBarangay] = useState(staff.barangay ?? "");
  const [postalCode, setPostalCode] = useState(staff.postalCode ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(staff.avatarUrl ?? null);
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
  // An unchanged saved number keeps the general rule, so editing another field is never blocked by it.
  const landlineChanged = landlineDigits !== (staff.telephone ?? "").replace(/\D/g, "");
  const governmentIdChanged =
    governmentIdNumber.trim() !== (staff.governmentIdNumber ?? "").trim() || (governmentIdType ?? "") !== (staff.governmentIdType ?? "");

  const displayName = composeDisplayName({ firstName, middleName, noMiddleName, lastName, suffix });
  const { dirty, reset } = useFormDirty({
    prefix: prefix || null,
    firstName,
    middleName: noMiddleName ? null : middleName,
    noMiddleName,
    lastName,
    suffix: suffix || null,
    gender: gender ?? null,
    civilStatus: civilStatus ?? null,
    governmentIdType: governmentIdType ?? null,
    governmentIdNumber,
    dateOfBirth,
    mobileNumber,
    email,
    telephone,
    facebook,
    tin,
    street,
    province,
    city,
    barangay,
    postalCode,
    avatarUrl,
  });

  const requiredText = (value: string | undefined, label: string): string | null => (value && value.trim() ? null : `${label} is required.`);
  /** Every rule runs on each render; messages appear live for filled fields and for all fields of a step once Next was pressed. */
  const rules: Record<string, string | undefined> = {
    prefix: validatePrefix(prefix) ?? undefined,
    firstName: validatePersonName(firstName, "First name") ?? undefined,
    middleName: validateMiddleName(middleName, noMiddleName) ?? undefined,
    lastName: validatePersonName(lastName, "Last name") ?? undefined,
    suffix: validateSuffix(suffix) ?? undefined,
    gender: requiredText(gender, "Gender") ?? undefined,
    civilStatus: requiredText(civilStatus, "Civil Status") ?? undefined,
    governmentIdType: requiredText(governmentIdType, "Government ID type") ?? undefined,
    governmentIdNumber: governmentIdChanged ? (validateGovIdNumber(governmentIdNumber, governmentIdType) ?? undefined) : undefined,
    dateOfBirth: validatePastDate(dateOfBirth, "Birth date", "Birth date cannot be future.") ?? undefined,
    mobile: mobileNumber.trim() ? (validateMobileNumber(mobileNumber) ?? undefined) : undefined,
    email: validateEmailAddress(email) ?? undefined,
    telephone: validateLandline(telephone, landlineChanged && !landlineFullNumber ? dial.areaCode : null) ?? undefined,
    facebook: validateFacebook(facebook) ?? undefined,
    tin: validateTinNumber(tin) ?? undefined,
    street: validateStreet(street) ?? undefined,
    province: validateProvince(province) ?? undefined,
    city: validateCity(city) ?? undefined,
    barangay: validateBarangay(barangay) ?? undefined,
    postalCode: validatePostalCode(postalCode) ?? undefined,
  };
  const liveKeys: Record<string, boolean> = { mobile: true, email: Boolean(email), postalCode: Boolean(postalCode), tin: Boolean(tin) };
  const visible = (key: string): string | undefined => (shownSteps.includes(STEP_OF[key]) || liveKeys[key] ? rules[key] : undefined);
  const stepHasErrors = (stepIndex: number) => Object.entries(rules).some(([key, message]) => message && STEP_OF[key] === stepIndex);
  const focusFirstInvalid = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());

  const handleAvatarFile = (file: File) => {
    setAvatarError(null);
    const imageError = validateProfileImageFile(file);
    if (imageError) {
      setAvatarError(imageError);
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = () => setAvatarUrl(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  // Clicking a step jumps there: backward is free, forward checks every step it skips.
  const goTo = (target: number) => {
    if (target <= step) return setStep(target);
    for (let from = step; from < target; from += 1) {
      if (stepHasErrors(from)) {
        setShownSteps((previous) => (previous.includes(from) ? previous : [...previous, from]));
        setStep(from);
        focusFirstInvalid();
        return;
      }
    }
    setStep(target);
  };
  const handleNext = () => goTo(Math.min(step + 1, LAST_STEP));

  const save = async () => {
    setSubmitting(true);
    try {
      if (canEditProfile) {
        let nextAvatarUrl = avatarUrl;
        if (avatarFile) {
          const uploaded = await uploadAvatar.mutateAsync({ id: staff.id, file: avatarFile });
          nextAvatarUrl = uploaded.avatarUrl;
          setAvatarUrl(nextAvatarUrl);
          setAvatarFile(null);
        }
        // Profile fields only. The repository checks email uniqueness and keeps
        // the linked account's name and email in step with the staff record.
        await updateStaff.mutateAsync({
          id: staff.id,
          displayName,
          email: email.trim() || staff.email,
          avatarUrl: nextAvatarUrl,
          prefix: prefix || null,
          firstName: firstName.trim(),
          middleName: noMiddleName ? null : middleName.trim(),
          lastName: lastName.trim(),
          suffix: suffix || null,
          gender: gender ?? null,
          civilStatus: civilStatus ?? null,
          governmentIdType: governmentIdType ?? null,
          governmentIdNumber: governmentIdNumber.trim(),
          dateOfBirth: dateOfBirth.trim() || undefined,
          mobileNumber: mobileNumber.trim() ? normalizePhilippineMobile(mobileNumber) : null,
          telephone: telephone.trim() ? normalizeLandline(telephone) : null,
          facebook: facebook.trim() || null,
          tin: tin.trim() ? tin.replace(/\D/g, "") : null,
          street: street.trim(),
          province: province.trim(),
          city: city.trim(),
          barangay: barangay.trim(),
          postalCode: normalizePostalCode(postalCode),
        });
      }
      reset();
      setConfirmSave(false);
      onClose();
      toast.success("Account updated successfully.", { description: "Your profile has been saved." });
    } catch (err) {
      setConfirmSave(false);
      notify.actionError(err, "Update failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    // Enter and Next move through the steps; saving runs only from Review.
    if (step < LAST_STEP) {
      handleNext();
      return;
    }
    const invalidSteps = [...new Set(Object.entries(rules).filter(([, message]) => Boolean(message)).map(([key]) => STEP_OF[key]))];
    if (invalidSteps.length > 0) {
      setShownSteps((previous) => [...new Set([...previous, ...invalidSteps])]);
      setStep(Math.min(...invalidSteps));
      focusFirstInvalid();
      return;
    }
    setConfirmSave(true);
  };

  // A dirty form asks before it is thrown away; a clean one closes at once.
  const requestClose = () => {
    if (submitting) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="tw:mt-3 tw:flex tw:max-w-3xl tw:flex-col tw:gap-4">
      <StepIndicator steps={STEPS} current={step} onStepClick={goTo} />

      {step === 0 ? (
        <fieldset disabled={!canEditProfile} className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-5 tw:border-0 tw:p-0">
          <FormSection title="Profile Photo">
            {canEditProfile ? (
              <ProfilePhotoUploader
                value={avatarUrl}
                onSelect={handleAvatarFile}
                onClear={() => { setAvatarUrl(null); setAvatarFile(null); }}
                error={avatarError}
                accept="image/*"
                hint={`Any image, max ${MAX_UPLOAD_LABEL}.`}
                uploadLabel="Select image"
              />
            ) : (
              <Avatar className="tw:size-16 tw:text-lg">
                {avatarUrl ? <AvatarImage src={avatarUrl} alt="Profile picture preview" /> : null}
                <AvatarFallback>{initials(displayName || "Staff")}</AvatarFallback>
              </Avatar>
            )}
          </FormSection>
          <FormSection title="Personal Details">
            <FormGrid>
              <PrefixField id="account-prefix" value={prefix || undefined} onChange={setPrefix} error={visible("prefix")} />
              <PersonNameField id="account-first-name" label="First Name" required value={firstName} onChange={setFirstName} error={visible("firstName")} />
              <MiddleNameField
                id="account-middle-name"
                label="Middle Name"
                required
                value={middleName}
                onChange={setMiddleName}
                noMiddleName={noMiddleName}
                onNoMiddleNameChange={setNoMiddleName}
                error={visible("middleName")}
              />
              <PersonNameField id="account-last-name" label="Last Name" required value={lastName} onChange={setLastName} error={visible("lastName")} />
              <SuffixField id="account-suffix" value={suffix || undefined} onChange={setSuffix} error={visible("suffix")} />
            </FormGrid>
            <FormGrid>
              <StandardDateField id="account-date-of-birth" label="Birth Date" required value={dateOfBirth} onChange={setDateOfBirth} error={visible("dateOfBirth")} />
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
        </fieldset>
      ) : null}

      {step === 1 ? (
        <fieldset disabled={!canEditProfile} className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-5 tw:border-0 tw:p-0">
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
          <FormSection title="Contact Information">
            <FormGrid>
              <PhilippineMobileField id="account-mobile" label="Mobile Number" fixedPrefix value={mobileNumber} onChange={setMobileNumber} error={visible("mobile")} />
              <EmailField
                id="account-email"
                label="Email"
                required
                value={email}
                maxLength={120}
                error={visible("email")}
                onChange={(value) => setEmail(cleanEmailInput(value))}
              />
              <PhilippineLandlineField
                id="account-telephone"
                label="Landline"
                value={telephone}
                onChange={setTelephone}
                localDigitsOnly={!landlineFullNumber}
                maxLength={15}
                error={visible("telephone")}
                countryCode={landlineFullNumber ? "" : dial.countryCode}
                areaCode={landlineFullNumber ? undefined : (dial.areaCode ?? undefined)}
                hint={!landlineFullNumber && dial.areaCode ? "Area code filled from the address." : undefined}
              />
              <TextField
                id="account-facebook"
                label="Facebook"
                value={facebook}
                onChange={(value) => setFacebook(capitalizeAfterSpace(value))}
                onBlur={() => setFacebook(facebook.trim().replace(/\s+/g, " "))}
                maxLength={MAX_FACEBOOK_NAME_LENGTH}
                hint={`Maximum ${MAX_FACEBOOK_NAME_LENGTH} characters.`}
                placeholder="Juan Dela Cruz"
                error={visible("facebook")}
              />
              <TinField id="account-tin" label="TIN number" maxLength={TIN_DISPLAY_LENGTH} value={tin} onChange={setTin} error={visible("tin")} />
            </FormGrid>
          </FormSection>
        </fieldset>
      ) : null}

      {step === 2 ? (
        <div className="tw:flex tw:flex-col tw:gap-5">
          <FormSection title="Employment and Access">
            <DetailList>
              <DetailRow term="Status">
                <StatusBadge status={linkedAccount?.status ?? staff.status} />
              </DetailRow>
              <DetailRow term="Linked account">{linkedAccount?.email ?? EMPTY}</DetailRow>
              <DetailRow term="Department">{departments.find((item) => item.id === staff.departmentId)?.name ?? EMPTY}</DetailRow>
            </DetailList>
            <p className="tw:text-xs tw:text-muted-foreground">Your department and account status are managed by an authorized administrator.</p>
          </FormSection>
        </div>
      ) : null}

      {step === LAST_STEP ? (
        <FormSection title="Review and Confirmation">
          <DetailList>
            <DetailRow term="Name">{displayName || EMPTY}</DetailRow>
            <DetailRow term="Birth Date">{dateOfBirth || EMPTY}</DetailRow>
            <DetailRow term="Email">{email.trim() || EMPTY}</DetailRow>
            <DetailRow term="Mobile Number">{mobileNumber.trim() || EMPTY}</DetailRow>
            <DetailRow term="Landline">{telephone.trim() ? landlineWithAreaCode(telephone, province, city) : EMPTY}</DetailRow>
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
            <DetailRow term="Department">{departments.find((item) => item.id === staff.departmentId)?.name ?? EMPTY}</DetailRow>
          </DetailList>
        </FormSection>
      ) : null}

      <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
        <Button type="button" variant="gray" onClick={requestClose} className={BUTTON_CLASS}>
          Cancel
        </Button>
        {step > 0 ? (
          <Button key="account-back" type="button" variant="outline" onClick={() => setStep(Math.max(step - 1, 0))} className={BUTTON_CLASS}>
            Back
          </Button>
        ) : null}
        {step < LAST_STEP ? (
          <Button key="account-next" type="button" onClick={handleNext} className={BUTTON_CLASS}>
            Next
          </Button>
        ) : (
          <Button key="account-submit" type="submit" loading={submitting} disabled={!canEditProfile || !dirty} className={BUTTON_CLASS}>
            Save Changes
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmSave}
        title="Save Changes to Your Account?"
        description="Your profile information will be updated."
        confirmText="Save"
        pending={submitting}
        onConfirm={() => void save()}
        onClose={() => setConfirmSave(false)}
      />
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard your changes?"
        description="The changes you made will be lost."
        confirmText="Discard"
        danger
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        onClose={() => setConfirmDiscard(false)}
      />
    </form>
  );
}

/** Read-only first: the profile is shown as details, and only the Edit button opens the form. */
function MyAccountProfileForm({
  staff,
  linkedAccount,
  editing,
  onEditingChange,
}: {
  staff: StaffMember;
  linkedAccount: LinkedAccountSummary | null;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  if (editing) return <MyAccountEditForm staff={staff} linkedAccount={linkedAccount} onClose={() => onEditingChange(false)} />;
  return <MyAccountDetails staff={staff} linkedAccount={linkedAccount} />;
}

function MyAccountDetails({ staff, linkedAccount }: { staff: StaffMember; linkedAccount: LinkedAccountSummary | null }) {
  const departmentsQuery = useDepartments();
  const requestPasswordReset = useRequestPasswordReset();
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const address = [staff.street, staff.barangay, staff.city, staff.province, staff.postalCode].map((part) => (part ?? "").trim()).filter(Boolean).join(", ");

  const sendPasswordReset = async () => {
    if (!linkedAccount) return;
    try {
      const { message } = await requestPasswordReset.mutateAsync(linkedAccount.id);
      setResetNotice(message);
    } catch (err) {
      notify.actionError(err, "Password reset failed.");
    }
  };

  return (
    <div className="tw:mt-3 tw:flex tw:max-w-3xl tw:flex-col tw:gap-4">
      <CardSection title="Profile Information">
        <div className="tw:flex tw:items-center tw:gap-3">
          <Avatar className="tw:size-16 tw:text-lg">
            {staff.avatarUrl ? <AvatarImage src={staff.avatarUrl} alt="Profile picture" /> : null}
            <AvatarFallback>{initials(staff.displayName || "Staff")}</AvatarFallback>
          </Avatar>
          <span className="tw:text-lg tw:font-semibold">{staff.displayName}</span>
        </div>
        <DetailList>
          <DetailRow term="Prefix">{staff.prefix || EMPTY}</DetailRow>
          <DetailRow term="Birth Date">{staff.dateOfBirth || EMPTY}</DetailRow>
          <DetailRow term="Gender">{staff.gender || EMPTY}</DetailRow>
          <DetailRow term="Civil Status">{staff.civilStatus || EMPTY}</DetailRow>
          <DetailRow term="Government ID">
            {staff.governmentIdType
              ? staff.governmentIdNumber
                ? `${staff.governmentIdType} (${maskGovIdNumber(staff.governmentIdNumber)})`
                : staff.governmentIdType
              : EMPTY}
          </DetailRow>
        </DetailList>
      </CardSection>

      <CardSection title="Contact and Address">
        <DetailList>
          <DetailRow term="Email">{staff.email || EMPTY}</DetailRow>
          <DetailRow term="Mobile Number">{staff.mobileNumber || EMPTY}</DetailRow>
          <DetailRow term="Landline">{staff.telephone ? landlineWithAreaCode(staff.telephone, staff.province ?? "", staff.city ?? "") : EMPTY}</DetailRow>
          <DetailRow term="Facebook">{staff.facebook || EMPTY}</DetailRow>
          <DetailRow term="TIN">{staff.tin || EMPTY}</DetailRow>
          <DetailRow term="Address">{address || EMPTY}</DetailRow>
        </DetailList>
      </CardSection>

      <CardSection title="Employment and Access">
        <DetailList>
          <DetailRow term="Status">
            <StatusBadge status={linkedAccount?.status ?? staff.status} />
          </DetailRow>
          <DetailRow term="Linked account">{linkedAccount?.email ?? EMPTY}</DetailRow>
          <DetailRow term="Department">{departments.find((item) => item.id === staff.departmentId)?.name ?? EMPTY}</DetailRow>
        </DetailList>
        <p className="tw:text-xs tw:text-muted-foreground">Your department and account status are managed by an authorized administrator.</p>
      </CardSection>

      <CardSection title="Change Password">
        <p className="tw:text-sm tw:text-muted-foreground">
          Send a secure reset link to your email. Your current password keeps working until you use the link.
        </p>
        <div className="tw:flex tw:justify-end">
          <Button
            type="button"
            variant="outline"
            loading={requestPasswordReset.isPending}
            disabled={!linkedAccount}
            onClick={() => void sendPasswordReset()}
            className={BUTTON_CLASS}
          >
            <KeyRound aria-hidden="true" /> Send password reset email
          </Button>
        </div>
        <AppAlert
          open={resetNotice !== null}
          title="Password reset requested"
          description={resetNotice ?? ""}
          confirmText="Done"
          onConfirm={() => setResetNotice(null)}
          onClose={() => setResetNotice(null)}
        />
      </CardSection>
    </div>
  );
}
