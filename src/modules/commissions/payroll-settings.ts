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
});
export type PayrollProfile = z.infer<typeof ProfileValues> & {
  memberId: string; position: PayrollPosition; version: number;
  /** The leader's own rate for the month being calculated; it comes from the dated override periods. */
  overrides?: { ba: number | null; pa: number | null; pbRateBp: number | null };
};

const terms = z.strictObject({ baTarget: cents, paTarget: cents, pbTarget: cents, ba: cents, pa: cents, pbRateBp: basisPoints });
const version = z.number().int().min(0).max(2_147_483_646);
const reason = z.string().trim().min(1).max(500);
const memberId = z.string().regex(/^(?:[\da-f]{32}|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/i, "Enter a valid seller ID.")
  .transform((value) => value.replaceAll("-", "").toLowerCase());

export const PayrollSettingsBody = ProfileValues.extend({ kind: z.literal("profile"), memberId, version, reason }).superRefine((value, ctx) => {
  if (value.appointmentDate && value.engagementEndDate && value.engagementEndDate < value.appointmentDate) {
    ctx.addIssue({ code: "custom", path: ["engagementEndDate"], message: "The engagement cannot end before the appointment date." });
  }
});

const startMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Enter a valid start month.");
const position = { kind: z.literal("position"), position: PayrollPosition };
const override = { kind: z.literal("override"), memberId };
const values = { ba: cents.nullable(), pa: cents.nullable(), pbRateBp: basisPoints.nullable() };
/** A stored period is found by its start month; null is the position baseline. */
const stored = { startMonth: startMonth.nullable(), version, reason };

export const AllowanceRateBody = z.union([
  z.strictObject({ action: z.literal("add"), ...position, startMonth, terms, reason }),
  z.strictObject({ action: z.literal("edit"), ...position, ...stored, newStartMonth: startMonth.optional(), terms }),
  z.strictObject({ action: z.literal("delete"), ...position, ...stored }),
  z.strictObject({ action: z.literal("add"), ...override, startMonth, ...values, reason }),
  z.strictObject({ action: z.literal("edit"), ...override, ...stored, newStartMonth: startMonth.optional(), ...values }),
  z.strictObject({ action: z.literal("delete"), ...override, ...stored }),
]);
export type AllowanceRateBody = z.infer<typeof AllowanceRateBody>;
