"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import type { Designation, OrgMember } from "@/modules/organization/types";
import {
  capitalizeAfterSpace,
  cleanBusinessInput,
  cleanBusinessLiveInput,
  MAX_BUSINESS_TEXT,
  MAX_FACEBOOK_NAME_LENGTH,
  normalizeLandline,
  normalizePhilippineMobile,
  normalizePostalCode,
} from "@/shared/utils/input-sanitizers";
import { CIVIL_STATUS_OPTIONS, GENDER_OPTIONS, programHasCardLevel, validateCardLevelForProgram } from "@/modules/sales-network/accredited-seller";
import { useVipProducts } from "@/data/business-queries";
import { hasFullSellerProfile } from "@/modules/sales-network/list-view";
import { DetailSkeleton } from "@/shared/components/modern/skeletons";
import { useReferenceOptions } from "@/data/settings-queries";
import { defaultProductCode, tierOptions } from "@/modules/vip/tier-options";
import type { VipTierCode } from "@/modules/vip/types";
import {
  type AddressValue,
  formatPhilippineLandlineDisplay,
  validateBarangay,
  validateBusinessName,
  validateCity,
  validateDateString,
  validateEmailAddress,
  validateFacebook,
  validateGovIdNumber,
  validateJobPosition,
  validateLandline,
  validateMiddleName,
  validateMobileNumber,
  validatePersonName,
  validatePostalCode,
  validateProvince,
  validateStreet,
  validateSuffix,
  validateTinNumber,
  validatePastDate,
} from "@/shared/forms";
import {
  EmailField,
  GovernmentIdFields,
  MiddleNameField,
  PersonNameField,
  PhilippineAddressFields,
  PhilippineMobileField,
  ProfilePhotoUploader,
  SelectField,
  StandardDateField,
  SuffixField,
  TextField,
  TinField,
} from "@/shared/forms/modern";
import { useFormErrors } from "@/shared/forms/modern/use-errors";
import { useFormDirty } from "@/shared/forms/modern/use-dirty";
import { designationLabel, teamDisplayName } from "@/modules/sales-network/display";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { FormGrid, FormSection } from "@/shared/components/modern/form-layout";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import {
  useDeleteSalesNetworkMemberAvatar,
  useEligibleSalesNetworkParents,
  useMembers,
  useSalesNetworkMember,
  useTransferSalesNetworkMember,
  useUpdateSalesNetworkMember,
  useUploadSalesNetworkMemberAvatar,
} from "@/data/queries";
import { getTotalDescendantCount } from "@/modules/sales-network/genealogy";
import { initialTransferSelection, transferPositionOptions } from "@/modules/sales-network/transfer";

const BUTTON_CLASS = "tw:min-h-11 tw:sm:min-h-8";

export function SalesNetworkMemberDialogs({
  editMember,
  transferMember,
  onCloseEdit,
  onCloseTransfer,
  canChangeDesignation,
}: {
  editMember: OrgMember | null;
  transferMember: OrgMember | null;
  onCloseEdit: () => void;
  onCloseTransfer: () => void;
  /** A designation change is an account-role change; only Accounts (Staff Access) authority may make it. */
  canChangeDesignation: boolean;
}) {
  return (
    <>
      <Dialog open={editMember !== null} onOpenChange={(next) => (!next ? onCloseEdit() : undefined)}>
        <DialogContent className="tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Edit Member</DialogTitle>
            <DialogDescription>Update the seller profile for this member.</DialogDescription>
          </DialogHeader>
          {editMember ? <EditMemberLoader key={editMember.id} member={editMember} onDone={onCloseEdit} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={transferMember !== null} onOpenChange={(next) => (!next ? onCloseTransfer() : undefined)}>
        <DialogContent className="tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transfer Member</DialogTitle>
            <DialogDescription>
              {canChangeDesignation
                ? "Move the member and their team below to a new seller type and sponsor."
                : "Move the member and their team below to a new sponsor. Changing the seller type or designation needs Staff Access authority."}
            </DialogDescription>
          </DialogHeader>
          {transferMember ? <TransferMemberForm key={transferMember.id} member={transferMember} onDone={onCloseTransfer} canChangeDesignation={canChangeDesignation} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function splitMemberDisplayName(displayName: string): { first: string; middle: string; last: string } {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", middle: "", last: "" };
  if (parts.length === 1) return { first: parts[0], middle: "", last: "" };
  if (parts.length === 2) return { first: parts[0], middle: "", last: parts.slice(1).join(" ") };
  return { first: parts[0], middle: parts.slice(1, -1).join(" "), last: parts[parts.length - 1] };
}

const orUndefined = (message: string | null) => message ?? undefined;

const PROFILE_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** The member list carries only contact and photo, so the form opens on the full record read for this one member. */
function EditMemberLoader({ member, onDone }: { member: OrgMember; onDone: () => void }) {
  const full = hasFullSellerProfile(member);
  const query = useSalesNetworkMember(full ? "" : member.id);
  if (full) return <EditMemberForm member={member} onDone={onDone} />;
  if (query.data) return <EditMemberForm member={query.data} onDone={onDone} />;
  if (query.isError) return <p role="alert" className="tw:p-4 tw:text-destructive">The member details could not be loaded. Close this window and try again.</p>;
  return <DetailSkeleton />;
}

function EditMemberForm({ member, onDone }: { member: OrgMember; onDone: () => void }) {
  const access = useAccessSnapshot();
  const { identity } = useDevIdentity();
  // The email is also the seller's sign-in, so a team leader changes only their own.
  const emailLocked = Boolean(member.accountId) && member.id !== identity.memberId && access.ready && !access.can("accounts", "edit");
  const updateMember = useUpdateSalesNetworkMember();
  const uploadAvatar = useUploadSalesNetworkMemberAvatar();
  const deleteAvatar = useDeleteSalesNetworkMemberAvatar();
  const formRef = useRef<HTMLFormElement>(null);
  const profile = member.sellerProfile ?? null;
  const initialPhotoUrl = profile?.profilePhotoUrl ?? null;
  const split = splitMemberDisplayName(member.displayName);
  // A value already saved on this member stays selectable even if its entry was deactivated.
  const programOptions = useReferenceOptions("program-category", [profile?.programCategory]);
  const govIdOptions = useReferenceOptions("gov-id-type", [profile?.governmentIdType]);

  const [firstName, setFirstName] = useState(profile?.firstName ?? split.first);
  const [middleName, setMiddleName] = useState(profile?.middleName ?? split.middle);
  const [noMiddleName, setNoMiddleName] = useState(profile ? profile.middleName === null : !split.middle);
  const [lastName, setLastName] = useState(profile?.lastName ?? split.last);
  const [suffix, setSuffix] = useState(profile?.suffix ?? "");
  const [mobileNumber, setMobileNumber] = useState(profile?.mobileNumber ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(profile?.dateOfBirth ?? "");
  const [email, setEmail] = useState(profile?.email ?? "");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoCleared, setPhotoCleared] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [street, setStreet] = useState(profile?.address.street ?? "");
  const [province, setProvince] = useState(profile?.address.province ?? "");
  const [city, setCity] = useState(profile?.address.city ?? "");
  const [barangay, setBarangay] = useState(profile?.address.barangay ?? "");
  const [postalCode, setPostalCode] = useState(profile?.address.postalCode ?? "");
  const [telephone, setTelephone] = useState(profile?.telephone ?? "");
  const [facebook, setFacebook] = useState(profile?.facebook ?? "");
  const [tin, setTin] = useState(profile?.tin ?? "");
  const [businessEmployer, setBusinessEmployer] = useState(profile?.businessEmployer ?? "");
  const [businessAddress, setBusinessAddress] = useState<AddressValue>(() => ({
    street: profile?.businessAddress?.street ?? "",
    province: profile?.businessAddress?.province ?? "",
    city: profile?.businessAddress?.city ?? "",
    barangay: profile?.businessAddress?.barangay ?? "",
    postalCode: profile?.businessAddress?.postalCode ?? "",
  }));
  const [jobPosition, setJobPosition] = useState(profile?.jobPosition ?? "");
  const [gender, setGender] = useState<string | undefined>(profile?.gender ?? undefined);
  const [civilStatus, setCivilStatus] = useState<string | undefined>(profile?.civilStatus ?? undefined);
  const [governmentIdType, setGovernmentIdType] = useState<string | undefined>(profile?.governmentIdType ?? undefined);
  const [governmentIdNumber, setGovernmentIdNumber] = useState(profile?.governmentIdNumber ?? "");
  const [cardApplicationDate, setCardApplicationDate] = useState(profile?.cardApplicationDate ?? "");
  const [programCategory, setProgramCategory] = useState<string | undefined>(profile?.programCategory ?? undefined);
  const [chosenCardLevel, setVipCardLevel] = useState<VipTierCode>(profile?.vipCardLevel ?? "");
  const products = useVipProducts();
  // Until a card level is picked, it is the first active product.
  const pickedCardLevel = chosenCardLevel || defaultProductCode(products.data);
  const showCardLevel = programHasCardLevel(programCategory ?? "");
  // A Non-VIP Client holds no card, so no level is saved.
  const vipCardLevel = showCardLevel ? pickedCardLevel : "";
  const [confirmSave, setConfirmSave] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const acceptPhotoFile = (file: File | undefined) => {
    if (!file) return;
    if (!PROFILE_PHOTO_TYPES.includes(file.type)) {
      setPhotoError("Photo must be a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setPhotoError(`Photo must be ${MAX_UPLOAD_LABEL} or smaller.`);
      return;
    }
    setPhotoError(null);
    setPhotoFile(file);
    setPhotoCleared(false);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    setPhotoCleared(Boolean(initialPhotoUrl));
    setPhotoError(null);
  };

  const displayName = [firstName.trim(), noMiddleName ? "" : middleName.trim(), lastName.trim(), suffix.trim()].filter(Boolean).join(" ");
  const { dirty, reset } = useFormDirty({
    photo: photoFile ? `${photoFile.name}:${photoFile.size}:${photoFile.lastModified}` : photoCleared ? "removed" : initialPhotoUrl,
    firstName,
    middleName: noMiddleName ? null : middleName,
    noMiddleName,
    lastName,
    suffix,
    mobileNumber,
    dateOfBirth,
    email,
    street,
    province,
    city,
    barangay,
    postalCode,
    telephone,
    facebook,
    tin,
    businessEmployer,
    businessAddress,
    jobPosition,
    gender: gender ?? null,
    civilStatus: civilStatus ?? null,
    governmentIdType: governmentIdType ?? null,
    governmentIdNumber,
    cardApplicationDate,
    programCategory: programCategory ?? null,
    vipCardLevel,
  });
  // A stored legacy ID stays saveable while it is unchanged; the current format applies when it is edited.
  const governmentIdChanged =
    !profile ||
    governmentIdNumber.trim() !== (profile.governmentIdNumber ?? "").trim() ||
    (governmentIdType ?? "") !== (profile.governmentIdType ?? "");

  const { visible, reveal } = useFormErrors(
    {
      firstName: orUndefined(validatePersonName(firstName, "First name")),
      middleName: orUndefined(validateMiddleName(middleName, noMiddleName)),
      lastName: orUndefined(validatePersonName(lastName, "Last name")),
      suffix: orUndefined(validateSuffix(suffix)),
      mobile: orUndefined(validateMobileNumber(mobileNumber)),
      dateOfBirth: orUndefined(validatePastDate(dateOfBirth, "Birth date", "Birth date cannot be future.")),
      email: orUndefined(validateEmailAddress(email)),
      street: orUndefined(validateStreet(street)),
      province: orUndefined(validateProvince(province)),
      city: orUndefined(validateCity(city)),
      barangay: orUndefined(validateBarangay(barangay)),
      postalCode: orUndefined(validatePostalCode(postalCode)),
      telephone: orUndefined(validateLandline(telephone)),
      facebook: orUndefined(validateFacebook(facebook)),
      tin: orUndefined(validateTinNumber(tin)),
      businessEmployer: orUndefined(validateBusinessName(businessEmployer)),
      jobPosition: orUndefined(validateJobPosition(jobPosition)),
      cardApplicationDate: orUndefined(validateDateString(cardApplicationDate, "Application date")),
      programCategory: programCategory ? undefined : "Select a program category.",
      vipCardLevel: validateCardLevelForProgram(programCategory ?? "", vipCardLevel) ?? undefined,
      gender: gender?.trim() ? undefined : "Gender is required.",
      civilStatus: civilStatus?.trim() ? undefined : "Civil Status is required.",
      governmentIdType: governmentIdType ? undefined : "Government ID type is required.",
      governmentIdNumber: governmentIdChanged ? orUndefined(validateGovIdNumber(governmentIdNumber, governmentIdType)) : undefined,
    },
    { mobile: Boolean(mobileNumber.trim()), email: Boolean(email), postalCode: Boolean(postalCode), tin: Boolean(tin) },
    formRef,
  );

  const save = async () => {
    setSubmitting(true);
    try {
      if (photoFile) await uploadAvatar.mutateAsync({ id: member.id, file: photoFile });
      else if (photoCleared) await deleteAvatar.mutateAsync(member.id);
      await updateMember.mutateAsync({
        id: member.id,
        firstName: firstName.trim(),
        middleName: noMiddleName ? null : middleName.trim(),
        lastName: lastName.trim(),
        suffix: suffix.trim() ? suffix.trim() : null,
        mobileNumber: normalizePhilippineMobile(mobileNumber),
        dateOfBirth,
        email: email.trim(),
        street: street.trim(),
        province: province.trim(),
        city: city.trim(),
        barangay: barangay.trim(),
        postalCode: normalizePostalCode(postalCode),
        telephone: telephone.trim() ? normalizeLandline(telephone) : null,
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
        gender: gender ?? "",
        civilStatus: civilStatus ?? "",
        governmentIdType: governmentIdType ?? "",
        governmentIdNumber: governmentIdNumber.trim(),
        cardApplicationDate,
        programCategory: programCategory ?? "",
        vipCardLevel,
      });
      reset();
      setConfirmSave(false);
      onDone();
      toast.success("Member updated successfully.", { description: `${displayName} has been saved.` });
    } catch (err) {
      setConfirmSave(false);
      notify.actionError(err, "Update failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!dirty) return;
    if (reveal()) setConfirmSave(true);
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="tw:flex tw:flex-col tw:gap-5">
      <FormSection title="Profile Photo">
        <ProfilePhotoUploader
          value={photoPreview ?? (photoCleared ? null : initialPhotoUrl)}
          fileName={photoFile?.name ?? (photoCleared ? null : profile?.profilePhotoName ?? null)}
          onSelect={acceptPhotoFile}
          onClear={clearPhoto}
          error={photoError}
        />
      </FormSection>
      <FormSection title="Name & Contact">
        <FormGrid>
          <PersonNameField id="edit-first-name" label="First Name" required value={firstName} onChange={setFirstName} error={visible("firstName")} />
          <PersonNameField id="edit-last-name" label="Last Name" required value={lastName} onChange={setLastName} error={visible("lastName")} />
          <MiddleNameField
            id="edit-middle-name"
            label="Middle Name"
            required
            value={middleName}
            onChange={setMiddleName}
            noMiddleName={noMiddleName}
            onNoMiddleNameChange={setNoMiddleName}
            error={visible("middleName")}
          />
          <SuffixField id="edit-suffix" value={suffix || undefined} onChange={setSuffix} error={visible("suffix")} />
          <PhilippineMobileField id="edit-mobile" label="Mobile Number" required value={mobileNumber} onChange={setMobileNumber} error={visible("mobile")} />
          <StandardDateField id="edit-dob" label="Birth Date" required value={dateOfBirth} onChange={setDateOfBirth} error={visible("dateOfBirth")} />
          <EmailField id="edit-email" label="Email" required disabled={emailLocked} hint={emailLocked ? "The seller signs in with this email. Ask an Administrator to change it." : undefined} value={email} onChange={setEmail} error={visible("email")} className="tw:sm:col-span-2" />
        </FormGrid>
      </FormSection>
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
          <TextField
            id="edit-telephone"
            label="Telephone"
            value={telephone}
            onChange={setTelephone}
            onBlur={() => setTelephone(formatPhilippineLandlineDisplay(telephone))}
            maxLength={15}
            inputMode="tel"
            error={visible("telephone")}
          />
          <TextField id="edit-facebook" label="Facebook" value={facebook} onChange={(value) => setFacebook(capitalizeAfterSpace(value))} onBlur={() => setFacebook(facebook.trim().replace(/\s+/g, " "))} maxLength={MAX_FACEBOOK_NAME_LENGTH} hint={`Maximum ${MAX_FACEBOOK_NAME_LENGTH} characters.`} placeholder="Juan Dela Cruz" error={visible("facebook")} />
          <TinField id="edit-tin" label="TIN" value={tin} onChange={setTin} error={visible("tin")} />
          <TextField
            id="edit-job-position"
            label="Job Position"
            value={jobPosition}
            onChange={setJobPosition}
            onBlur={() => setJobPosition(jobPosition.trim())}
            maxLength={100}
            error={visible("jobPosition")}
          />
          <TextField
            id="edit-business"
            label="Business"
            value={businessEmployer}
            onChange={(value) => setBusinessEmployer(cleanBusinessLiveInput(value))}
            onBlur={() => setBusinessEmployer(cleanBusinessInput(businessEmployer))}
            maxLength={MAX_BUSINESS_TEXT}
            placeholder="Sari-sari store owner"
            error={visible("businessEmployer")}
            className="tw:sm:col-span-2"
          />
        </FormGrid>
      </FormSection>
      <FormSection title="Business Address (Optional)">
        <PhilippineAddressFields
          idPrefix="afhomes-business-edit"
          value={businessAddress}
          onChange={setBusinessAddress}
          required={{ street: false, province: false, city: false, barangay: false }}
        />
      </FormSection>
      <FormSection title="Program Details">
        <FormGrid>
          <StandardDateField id="edit-card-application" label="Application Date" required value={cardApplicationDate} onChange={setCardApplicationDate} error={visible("cardApplicationDate")} />
          {showCardLevel ? <SelectField id="edit-vip-level" label="Card Level" required value={vipCardLevel} options={tierOptions(products.data, [vipCardLevel])} onChange={setVipCardLevel} error={visible("vipCardLevel")} /> : null}
          <SelectField
            id="edit-program-category"
            label="Program Category"
            required
            value={programCategory}
            options={programOptions}
            onChange={setProgramCategory}
            placeholder="Select program category"
            error={visible("programCategory")}
            className="tw:sm:col-span-2"
          />
        </FormGrid>
      </FormSection>
      <FormSection title="Personal Details">
        <FormGrid>
          <SelectField id="edit-gender" label="Gender" required value={gender} options={GENDER_OPTIONS} onChange={setGender} placeholder="Select gender" error={visible("gender")} />
          <SelectField id="edit-civil-status" label="Civil Status" required value={civilStatus} options={CIVIL_STATUS_OPTIONS} onChange={setCivilStatus} placeholder="Select civil status" error={visible("civilStatus")} />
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
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} className={BUTTON_CLASS}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting} disabled={!dirty} title={!dirty ? "No changes to save." : undefined} className={BUTTON_CLASS}>
          Save
        </Button>
      </DialogFooter>
      <ConfirmDialog
        open={confirmSave}
        title={`Save Changes to ${displayName}?`}
        description="The member record will be updated."
        confirmText="Save"
        pending={submitting}
        onConfirm={() => void save()}
        onClose={() => setConfirmSave(false)}
      />
    </form>
  );
}

function TransferMemberForm({ member, onDone, canChangeDesignation }: { member: OrgMember; onDone: () => void; canChangeDesignation: boolean }) {
  const transferMember = useTransferSalesNetworkMember();
  const membersQuery = useMembers();
  const formRef = useRef<HTMLFormElement>(null);
  const allMembers = membersQuery.data ?? [];
  const descendantCount = getTotalDescendantCount(member.id, allMembers);
  const currentParent = member.parentId ? allMembers.find((parent) => parent.id === member.parentId) : undefined;
  const currentParentName = currentParent ? `${currentParent.displayName} (${designationLabel(currentParent.designation)})` : EMPTY;

  const initialSelection = initialTransferSelection(member.designation, canChangeDesignation);
  const [target, setTarget] = useState<"IST" | "OST">(initialSelection.target);
  const [position, setPosition] = useState<Designation>(initialSelection.position);
  const [newParentId, setNewParentId] = useState<string | undefined>(undefined);
  const [teamName, setTeamName] = useState("");
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const eligibleQuery = useEligibleSalesNetworkParents(position);
  const sponsorMember = (eligibleQuery.data ?? []).find((parent) => parent.id === newParentId);
  const inheritedTeam = sponsorMember ? (teamDisplayName(sponsorMember, allMembers) ?? null) : null;

  const switchTarget = (next: "IST" | "OST") => {
    if (!canChangeDesignation) return;
    setTarget(next);
    setPosition(next === "OST" ? "OST" : member.designation === "OST" ? "SSM" : member.designation);
    setNewParentId(undefined);
    setTeamName("");
  };

  const switchPosition = (next: Designation) => {
    if (!canChangeDesignation) return;
    setPosition(next);
    setNewParentId(undefined);
    setTeamName("");
  };

  const positionLocked = !canChangeDesignation || target === "OST" || member.designation !== "OST";
  const positionOptions = transferPositionOptions(member.designation, target, canChangeDesignation);

  const { visible, reveal } = useFormErrors(
    {
      parent: position === "SVD" || newParentId ? undefined : "A receiving parent is required.",
      teamName: position === "SVD" && !teamName.trim() ? "Team name is required for a Sales Vice Director." : undefined,
    },
    {},
    formRef,
  );

  const run = async () => {
    setSubmitting(true);
    try {
      await transferMember.mutateAsync({
        id: member.id,
        newParentId: position === "SVD" ? null : (newParentId as string),
        designation: position,
        teamName: position === "SVD" ? teamName.trim() : null,
      });
      setConfirmTransfer(false);
      onDone();
      toast.success("Transfer completed.", { description: `${member.displayName} is now ${designationLabel(target)}.` });
    } catch (err) {
      setConfirmTransfer(false);
      notify.actionError(err, "Transfer failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (reveal()) setConfirmTransfer(true);
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="tw:flex tw:flex-col tw:gap-5">
      <FormSection title="Transfer Details">
        {/* Read-only summary; the new assignment is chosen below. */}
        <TextField id="transfer-member" label="Member" value={member.displayName} onChange={() => undefined} disabled />
        <TextField id="transfer-current-parent" label="Current parent" value={currentParentName} onChange={() => undefined} disabled />
        <TextField id="transfer-descendants" label="Affected team members" value={String(descendantCount)} onChange={() => undefined} disabled inputMode="numeric" />
      </FormSection>
      <FormSection title="New Assignment">
        {canChangeDesignation ? (
          <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5 tw:border-0 tw:p-0">
            <legend className="tw:mb-1.5 tw:p-0 tw:text-sm tw:font-medium">Target Seller Type</legend>
            <RadioGroup value={target} onValueChange={(value) => switchTarget(value as "IST" | "OST")} className="tw:flex tw:gap-4" aria-label="Target Seller Type">
              {(["IST", "OST"] as const).map((option) => (
                <Label key={option} className="tw:flex tw:min-h-11 tw:cursor-pointer tw:items-center tw:gap-2 tw:sm:min-h-8">
                  <RadioGroupItem value={option} />
                  {designationLabel(option)}
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
        ) : (
          <p className="tw:text-sm tw:text-muted-foreground">
            The seller type and designation can only change with Staff Access authority. This transfer keeps {designationLabel(member.designation)}.
          </p>
        )}
        {canChangeDesignation ? (
          <SelectField
            id="transfer-position"
            label="Assigned Position"
            required
            value={position}
            options={positionOptions}
            onChange={(value) => switchPosition(value as Designation)}
            disabled={positionLocked}
          />
        ) : (
          <TextField id="transfer-position" label="Assigned Position" value={designationLabel(position)} onChange={() => undefined} disabled />
        )}
        {position === "SVD" ? (
          <TextField
            id="transfer-team-name"
            label="Team Name"
            required
            value={teamName}
            onChange={setTeamName}
            onBlur={() => setTeamName(teamName.trim())}
            maxLength={100}
            error={visible("teamName")}
          />
        ) : (
          <>
            <SelectField
              id="transfer-parent"
              label="Sponsor"
              required
              value={newParentId}
              options={(eligibleQuery.data ?? [])
                .filter((parent) => parent.id !== member.id)
                .map((parent) => ({ value: parent.id, label: `${parent.displayName} (${designationLabel(parent.designation)})` }))}
              onChange={setNewParentId}
              placeholder="Select sponsor"
              loading={eligibleQuery.isLoading}
              error={visible("parent")}
            />
            <TextField id="transfer-team" label="Team" value={inheritedTeam ?? "Select sponsor first"} onChange={() => undefined} disabled />
          </>
        )}
      </FormSection>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} className={BUTTON_CLASS}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting} className={BUTTON_CLASS}>
          Transfer
        </Button>
      </DialogFooter>
      <ConfirmDialog
        open={confirmTransfer}
        title={`Transfer ${member.displayName} to ${designationLabel(target)}?`}
        description={
          position === "SVD"
            ? `The member will become a Sales Vice Director at the top of new team ${teamName.trim()}.`
            : "The member and their team below will move to the selected parent."
        }
        confirmText={`Transfer to ${designationLabel(target)}`}
        tone="warning"
        pending={submitting}
        onConfirm={() => void run()}
        onClose={() => setConfirmTransfer(false)}
      />
    </form>
  );
}
