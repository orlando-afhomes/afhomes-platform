import { route } from "@/server/api/route";
import { parse } from "@/server/api/validate";
import { payrollHistory } from "@/server/services/leader-payroll";
import { PayrollMonth } from "@/server/services/payroll-input";

export const GET = route({ write: false, template: "GET /commissions/payroll/history" }, async ({ actor, request }) => ({
  body: await payrollHistory(actor, parse(PayrollMonth, request.nextUrl.searchParams.get("month"))),
}));
