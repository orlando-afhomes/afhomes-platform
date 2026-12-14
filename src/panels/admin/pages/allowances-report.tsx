"use client";

import { useId, useState } from "react";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { manilaToday } from "@/shared/lib/dates";
import { humanize } from "@/shared/lib/humanize";
import { Badge } from "@/shared/ui/badge";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { PayrollExports, useLeaderPayrollRegister } from "./leader-payroll";

type RegisterTotals = {
  ba: number;
  pa: number;
  pb: number;
  deductions: number;
  adjustments: number;
  net: number;
  paid: number;
  balance: number;
};

const emptyTotals: RegisterTotals = { ba: 0, pa: 0, pb: 0, deductions: 0, adjustments: 0, net: 0, paid: 0, balance: 0 };

/**
 * Read-only Leader Allowances register for the Reports area. It shares the payroll read with the
 * Commissions tab; preparing, approving, withholding and recording payments stay there.
 */
export function LeaderAllowancesReportPanel() {
  const monthId = useId();
  const [month, setMonth] = useState(() => manilaToday().slice(0, 7));
  const { validMonth, signedIn, query } = useLeaderPayrollRegister(month);
  const register = validMonth && signedIn && !query.isError ? query.data : undefined;
  const rows = register?.rows ?? [];
  const totals = rows.reduce<RegisterTotals>((sum, row) => ({
    ba: sum.ba + row.result.baCentavos,
    pa: sum.pa + row.result.paCentavos,
    pb: sum.pb + row.result.pbCentavos,
    deductions: sum.deductions + row.deductionsCentavos,
    adjustments: sum.adjustments + row.adjustmentsCentavos,
    net: sum.net + row.netCentavos,
    paid: sum.paid + row.confirmedCentavos,
    balance: sum.balance + row.balanceCentavos,
  }), emptyTotals);

  return <section aria-label="Leader allowances report" className="tw:grid tw:min-w-0 tw:gap-4">
    <div className="tw:flex tw:flex-wrap tw:items-end tw:justify-between tw:gap-3">
      <div className="tw:grid tw:gap-2">
        <Label htmlFor={monthId}>Payroll month</Label>
        <Input id={monthId} type="month" value={month} disabled={query.isFetching} onChange={(event) => setMonth(event.currentTarget.value)} />
      </div>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-3">
        {register ? <Badge variant="outline">{humanize(register.lifecycle) || "Draft"}</Badge> : null}
        {register ? <PayrollExports month={register.month} /> : null}
      </div>
    </div>
    <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">View and export only. Prepare, approve and payment actions stay in Commissions → Leader Allowances.</p>
    {register?.issues.length ? <div role="alert" className="tw:rounded-lg tw:border tw:border-border tw:p-3 tw:text-sm">
      <p className="tw:m-0 tw:font-semibold">Payroll issues for this month</p>
      <ul className="tw:my-0 tw:list-disc tw:pl-5">{register.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
    </div> : null}
    {validMonth ? <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
      <div className="tw:min-w-0 tw:overflow-x-auto tw:rounded-lg tw:border tw:border-border tw:bg-card">
        <Table aria-label="Leader allowances register">
          <TableHeader><TableRow>
            <TableHead scope="col">Leader</TableHead>
            <TableHead scope="col">Position</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col" className="tw:text-right">BA</TableHead>
            <TableHead scope="col" className="tw:text-right">PA</TableHead>
            <TableHead scope="col" className="tw:text-right">PB</TableHead>
            <TableHead scope="col" className="tw:text-right">Deductions</TableHead>
            <TableHead scope="col" className="tw:text-right">Adjustments</TableHead>
            <TableHead scope="col" className="tw:text-right">Net</TableHead>
            <TableHead scope="col" className="tw:text-right">Paid</TableHead>
            <TableHead scope="col" className="tw:text-right">Balance</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {rows.length ? rows.map((row) => <TableRow key={row.memberId}>
              <TableCell className="tw:font-medium">{row.memberName}</TableCell>
              <TableCell>{row.position}</TableCell>
              <TableCell>
                <Badge variant="outline">{row.status}</Badge>
                {row.issues.length ? <span className="tw:block tw:text-xs tw:text-destructive">Needs review</span> : null}
              </TableCell>
              <TableCell className="tw:text-right"><Money value={row.result.baCentavos} /></TableCell>
              <TableCell className="tw:text-right"><Money value={row.result.paCentavos} /></TableCell>
              <TableCell className="tw:text-right"><Money value={row.result.pbCentavos} /></TableCell>
              <TableCell className="tw:text-right"><Money value={row.deductionsCentavos} /></TableCell>
              <TableCell className="tw:text-right"><Money value={row.adjustmentsCentavos} /></TableCell>
              <TableCell className="tw:text-right"><Money value={row.netCentavos} /></TableCell>
              <TableCell className="tw:text-right"><Money value={row.confirmedCentavos} /></TableCell>
              <TableCell className="tw:text-right"><Money value={row.balanceCentavos} /></TableCell>
            </TableRow>) : <TableRow>
              <TableCell colSpan={11} className="tw:whitespace-normal tw:py-6 tw:text-center tw:text-muted-foreground">No leader allowances for this month.</TableCell>
            </TableRow>}
            {rows.length ? <TableRow>
              <TableCell colSpan={3} className="tw:font-semibold">Total</TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.ba} /></TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.pa} /></TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.pb} /></TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.deductions} /></TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.adjustments} /></TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.net} /></TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.paid} /></TableCell>
              <TableCell className="tw:text-right tw:font-semibold"><Money value={totals.balance} /></TableCell>
            </TableRow> : null}
          </TableBody>
        </Table>
      </div>
    </QueryState> : <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Choose a payroll month.</p>}
  </section>;
}
