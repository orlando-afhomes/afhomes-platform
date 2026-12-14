import { route } from "@/server/api/route";
import { readPayrollSettings, savePayrollSettings } from "@/server/services/payroll-settings";

export const GET = route({ write: false, template: "GET /commissions/payroll-settings" }, async ({ actor }) => ({
  body: await readPayrollSettings(actor),
}));

export const POST = route({ write: true, template: "POST /commissions/payroll-settings" }, async ({ actor, body }) => ({
  body: await savePayrollSettings(actor, body),
}));
