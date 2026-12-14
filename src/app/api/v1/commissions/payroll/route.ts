import { route } from "@/server/api/route";
import { parse } from "@/server/api/validate";
import { payrollView, runPayrollCommand } from "@/server/services/leader-payroll";
import { PayrollCommandBody, PayrollMonth } from "@/server/services/payroll-input";

export const GET = route({ write: false, template: "GET /commissions/payroll" }, async ({ actor, request }) => ({
  body: await payrollView(actor, parse(PayrollMonth, request.nextUrl.searchParams.get("month"))),
}));

export const POST = route({ write: true, template: "POST /commissions/payroll" }, async ({ actor, body }) => ({
  body: await runPayrollCommand(actor, parse(PayrollCommandBody, body)),
}));
