import { z } from "zod";

export const PayrollPosition = z.enum(["SM", "SSM", "SVD"]);
export type PayrollPosition = z.infer<typeof PayrollPosition>;

const cents = z.number().int().nonnegative();
const basisPoints = z.number().int().min(0).max(10_000);
const date = z.iso.date().refine((value) => !value.startsWith("0000"), "Use a valid calendar date.");
const suspension = z.strictObject({ startDate: date, endDate: date.nullable() }).refine(
  ({ startDate, endDate }) => endDate === null || startDate <= endDate,
  { path: ["endDate"], message: "The last suspended day must be on or after the first suspended day." },
);

export const PayrollSuspensionPeriods = z.array(suspension).max(100).transform((periods) =>
  [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate)),
).superRefine((periods, ctx) => {
  for (let index = 1; index < periods.length; index += 1) {
    const previousEnd = periods[index - 1].endDate;
    if (previousEnd === null || periods[index].startDate <= previousEnd) {
      ctx.addIssue({ code: "custom", message: "Suspension periods must not overlap. An open period must be last." });
      break;
    }
  }
});

const ProfileValues = z.strictObject({
  appointmentDate: date.nullable(),
  engagementEndDate: date.nullable(),
  suspensionPeriods: PayrollSuspensionPeriods,
  overrides: z.strictObject({ ba: cents.nullable(), pa: cents.nullable(), pbRateBp: basisPoints.nullable() }),
});
export type PayrollProfile = z.infer<typeof ProfileValues> & { memberId: string; position: PayrollPosition; version: number };

const terms = z.strictObject({ baTarget: cents, paTarget: cents, pbTarget: cents, ba: cents, pa: cents, pbRateBp: basisPoints });
const version = z.number().int().min(0).max(2_147_483_646);
const reason = z.string().trim().min(1).max(500);
const memberId = z.string().regex(/^(?:[\da-f]{32}|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/i, "Enter a valid seller ID.")
  .transform((value) => value.replaceAll("-", "").toLowerCase());

export const PayrollSettingsBody = z.discriminatedUnion("kind", [
  ProfileValues.extend({ kind: z.literal("profile"), memberId, version, reason }),
  z.strictObject({ kind: z.literal("position"), position: PayrollPosition, terms, version, reason }),
]).superRefine((value, ctx) => {
  if (value.kind === "profile" && value.appointmentDate && value.engagementEndDate && value.engagementEndDate < value.appointmentDate) {
    ctx.addIssue({ code: "custom", path: ["engagementEndDate"], message: "The engagement cannot end before the appointment date." });
  }
});
