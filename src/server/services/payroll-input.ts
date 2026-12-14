import { z } from "zod";
import { parseManilaDateOnly } from "@/shared/lib/dates";

export const PayrollMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).refine((value) => Boolean(parseManilaDateOnly(`${value}-01`)));
const memberId = z.string().regex(/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => Boolean(parseManilaDateOnly(value)));
const amountCentavos = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const text = (maximum: number) => z.string().trim().min(1).max(maximum);
const month = PayrollMonth;

export const PayrollCommandBody = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("prepare"), month }),
  z.strictObject({ action: z.literal("approve"), month }),
  z.strictObject({ action: z.literal("withhold"), month, memberId, reason: text(500).nullable() }),
  z.strictObject({ action: z.literal("request-early"), month, memberId, amountCentavos }),
  z.strictObject({ action: z.literal("approve-early"), month, memberId, advanceId: z.string().uuid() }),
  z.strictObject({ action: z.literal("record-payment"), month, memberId, amountCentavos, paidOn: date, method: z.enum(["cash", "bank-transfer", "check", "other"]), reference: text(120), proof: text(240), advanceId: z.string().uuid().optional() }),
  z.strictObject({ action: z.literal("confirm-payment"), month, memberId, paymentId: z.string().uuid() }),
  z.strictObject({
    action: z.literal("correct"), month, memberId,
    baCentavos: z.number().int().refine(Number.isSafeInteger), paCentavos: z.number().int().refine(Number.isSafeInteger), pbCentavos: z.number().int().refine(Number.isSafeInteger),
    reference: text(120), reason: text(500),
  }),
]);

export type PayrollCommand = z.infer<typeof PayrollCommandBody>;
