"use client";

import type { OldPerson } from "@/modules/history/types";
import { PhilippineMobileField, StandardDateField, TextField } from "@/shared/forms/modern";

export const EMPTY_PERSON: OldPerson = { firstName: "", middleName: "", lastName: "", suffix: "", mobile: "", email: "", birthDate: "" };

/** The name and contact details as they are on the paper. */
export function PersonFields({ value, onChange }: { value: OldPerson; onChange: (next: OldPerson) => void }) {
  const set = (field: keyof OldPerson) => (text: string) => onChange({ ...value, [field]: text });
  return (
    <>
      <TextField label="First Name" required value={value.firstName} onChange={set("firstName")} />
      <TextField label="Last Name" required value={value.lastName} onChange={set("lastName")} />
      <TextField label="Middle Name" value={value.middleName} onChange={set("middleName")} />
      <TextField label="Suffix" value={value.suffix} onChange={set("suffix")} />
      <PhilippineMobileField label="Mobile Number" value={value.mobile} onChange={set("mobile")} />
      <TextField label="Email" value={value.email} onChange={set("email")} />
      <StandardDateField label="Birth Date" value={value.birthDate} onChange={set("birthDate")} />
    </>
  );
}
