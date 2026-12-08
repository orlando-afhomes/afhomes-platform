"use client";

import { useEffect, useState } from "react";
import type { RegistrationCompletion } from "@/modules/accreditation/types";
import { validateCompletion } from "@/modules/accreditation/registration";
import { CIVIL_STATUS_OPTIONS, GENDER_OPTIONS, programHasCardLevel } from "@/modules/sales-network/accredited-seller";
import { useVipProducts } from "@/data/business-queries";
import { useReferenceOptions } from "@/data/settings-queries";
import { defaultProductCode, tierOptions } from "@/modules/vip/tier-options";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { FormGrid, FormSection } from "@/shared/components/modern/form-layout";
import { GovernmentIdFields, ProfilePhotoUploader, SelectField, StandardDateField } from "@/shared/forms/modern";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";

const EMPTY: RegistrationCompletion = {
  gender: "",
  civilStatus: "",
  governmentIdType: "",
  governmentIdNumber: "",
  cardApplicationDate: "",
  programCategory: "",
  vipCardLevel: "",
  profilePhotoName: "",
};

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Check and complete step: the office adds the seller details the applicant does not give on the public form. Mount it only while open. */
export function RegistrationCompletionDialog({
  initial,
  onClose,
  onSubmit,
}: {
  initial: RegistrationCompletion | null;
  onClose: () => void;
  onSubmit: (completion: RegistrationCompletion) => Promise<unknown>;
}) {
  const products = useVipProducts();
  // An inactive value already saved on this record stays selectable and valid.
  const govIdOptions = useReferenceOptions("gov-id-type", [initial?.governmentIdType]);
  const programOptions = useReferenceOptions("program-category", [initial?.programCategory]);
  const [value, setValue] = useState<RegistrationCompletion>(initial ?? EMPTY);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);

  useEffect(
    () => () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    },
    [photoUrl],
  );

  // Until the office picks one, the card level is the first active product.
  const showCardLevel = programHasCardLevel(value.programCategory);
  // A Non-VIP Client holds no card, so no level is saved.
  const cardLevel = showCardLevel ? value.vipCardLevel || defaultProductCode(products.data) : "";
  const patch = (change: Partial<RegistrationCompletion>) => setValue((previous) => ({ ...previous, ...change }));

  const acceptPhoto = (file: File) => {
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_UPLOAD_BYTES) {
      setError(`Photo must be a JPEG, PNG or WebP image of ${MAX_UPLOAD_LABEL} or less.`);
      return;
    }
    setError(undefined);
    setPhotoUrl(typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null);
    patch({ profilePhotoName: file.name });
  };

  const submit = async () => {
    const completed = { ...value, vipCardLevel: cardLevel };
    const problem = validateCompletion(completed, { govIdTypes: govIdOptions.map((option) => option.value), programCategories: programOptions.map((option) => option.value) });
    if (problem) {
      setError(problem);
      return;
    }
    setPending(true);
    try {
      await onSubmit(completed);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Request failed.");
    } finally {
      setPending(false);
    }
  };

  return (
    <FormDialog
      open
      title="Check and Complete"
      description="Check the applicant's details, then add the seller details below. The Administrator decides after this step."
      submitText="Save as Checked"
      pending={pending}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <FormSection title="Profile Photo">
        <ProfilePhotoUploader
          value={photoUrl}
          fileName={value.profilePhotoName || null}
          onSelect={acceptPhoto}
          onClear={() => {
            setPhotoUrl(null);
            patch({ profilePhotoName: "" });
          }}
        />
      </FormSection>
      <FormSection title="Personal Details">
        <FormGrid>
          <SelectField id="registration-gender" label="Gender" required value={value.gender || undefined} options={GENDER_OPTIONS} onChange={(gender) => patch({ gender })} placeholder="Select gender" />
          <SelectField id="registration-civil-status" label="Civil status" required value={value.civilStatus || undefined} options={CIVIL_STATUS_OPTIONS} onChange={(civilStatus) => patch({ civilStatus })} placeholder="Select civil status" />
          <GovernmentIdFields
            idPrefix="registration-gov-id"
            idType={value.governmentIdType || undefined}
            onIdTypeChange={(governmentIdType) => patch({ governmentIdType })}
            idNumber={value.governmentIdNumber}
            onIdNumberChange={(governmentIdNumber) => patch({ governmentIdNumber })}
            idTypeOptions={govIdOptions}
            required
          />
        </FormGrid>
      </FormSection>
      <FormSection title="Program Details">
        <FormGrid>
          <StandardDateField id="registration-card-date" label="Application date" required value={value.cardApplicationDate} onChange={(cardApplicationDate) => patch({ cardApplicationDate })} />
          <SelectField id="registration-program" label="Program category" required value={value.programCategory || undefined} options={programOptions} onChange={(programCategory) => patch({ programCategory })} placeholder="Select program category" />
          {showCardLevel ? <SelectField id="registration-card-level" label="Card level" required value={cardLevel} options={tierOptions(products.data, [cardLevel])} onChange={(vipCardLevel) => patch({ vipCardLevel })} /> : null}
        </FormGrid>
      </FormSection>
    </FormDialog>
  );
}
