import type { NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/server/api/errors";
import { parse, pathId } from "@/server/api/validate";
import { requireActor } from "@/server/auth/actor";
import { recordAudit } from "@/server/audit";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { payrollRegisterTotals, payrollView } from "@/server/services/leader-payroll";
import { notFound } from "@/server/services/common";
import { renderPayrollExport, type PayrollExportDocument } from "@/server/services/payroll-export";
import { PayrollMonth } from "@/server/services/payroll-input";

const ExportFormat = z.enum(["csv", "xlsx", "pdf", "print"]);
const pesos = (amount: number) => amount / 100;
const leaderColumns = ["Leader", "Position", "Status", "BA (PHP)", "PA (PHP)", "PB (PHP)", "Deductions (PHP)", "Adjustments (PHP)", "Net (PHP)", "Paid (PHP)", "Balance (PHP)"];

export async function GET(request: NextRequest) {
  try {
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const query = request.nextUrl.searchParams;
    const month = parse(PayrollMonth, query.get("month"));
    const format = parse(ExportFormat, query.get("format"));
    const memberId = query.has("memberId") ? pathId(query.get("memberId") ?? undefined, "Leader") : undefined;
    const paymentId = query.get("paymentId");
    const view = await payrollView(actor, month, memberId);
    const selected = memberId ? view.rows.find((row) => row.memberId === memberId) : undefined;
    if (memberId && !selected) throw notFound("Leader payroll record");
    const payment = paymentId && selected ? selected.payments.find((entry) => entry.id === paymentId && entry.confirmed) : undefined;
    if (paymentId && !payment) throw notFound("Confirmed payroll payment");
    const exportRow = (row: (typeof view.rows)[number]) => [
      row.memberName, row.position, row.status,
      pesos(row.result.baCentavos), pesos(row.result.paCentavos), pesos(row.result.pbCentavos),
      pesos(row.deductionsCentavos), pesos(row.adjustmentsCentavos), pesos(row.netCentavos),
      pesos(row.confirmedCentavos), pesos(row.balanceCentavos),
    ];
    let document: PayrollExportDocument;
    let rowCount: number;
    if (payment && selected) {
      document = {
        title: "Leader Payroll Payment Receipt", subtitle: `${month} · ${selected.memberName}`,
        columns: ["Receipt ID", "Payment date", "Method", "Reference", "Amount (PHP)"],
        rows: [[payment.id, payment.paidOn, payment.method, payment.reference, pesos(payment.amountCentavos)]],
      };
      rowCount = 1;
    } else if (selected) {
      document = {
        title: "Leader Allowance Statement", subtitle: month,
        draft: view.lifecycle === "draft", columns: leaderColumns, rows: [exportRow(selected)],
      };
      rowCount = 1;
    } else {
      const registerRows = view.rows.map(exportRow);
      const totals = payrollRegisterTotals(view.rows);
      document = {
        title: "Leader Payroll Register", subtitle: month, draft: view.lifecycle === "draft", columns: leaderColumns,
        rows: registerRows.length ? [...registerRows, [
          "Total", "", "",
          pesos(totals.baCentavos), pesos(totals.paCentavos), pesos(totals.pbCentavos),
          pesos(totals.deductionsCentavos), pesos(totals.adjustmentsCentavos), pesos(totals.netCentavos),
          pesos(totals.confirmedCentavos), pesos(totals.balanceCentavos),
        ]] : registerRows,
      };
      rowCount = view.rows.length;
    }
    const output = await renderPayrollExport(format, document);
    await recordAudit({
      actorUserId: actor.userId,
      action: BUSINESS_AUDIT_ACTIONS.PAYROLL_EXPORTED,
      entityType: "leader-payroll-export",
      entityId: month,
      details: {
        module: "commissions", format,
        scope: payment ? "payment-receipt" : selected ? "leader-statement" : "register",
        rowCount,
      },
    });
    return new Response(output.body, { headers: {
      "Content-Type": output.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${format === "print" ? "inline" : "attachment"}; filename="leader-payroll-${month}.${output.extension}"`,
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    } });
  } catch (error) {
    return errorResponse(error);
  }
}
