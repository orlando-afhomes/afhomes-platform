"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/data/http/client";
import type { LeaderPayrollHistory } from "@/data/contracts/leader-payroll";
import { ALLOWANCE_KINDS, type AllowanceReportRow } from "@/modules/commissions/allowance-report";
import { GraphBoard, printableGraphs, useGraphViews, type GraphSpec } from "@/shared/components/dashboard/graph-board";
import { colorSeries, graphColor, monthLabel, pieData, type GraphData, type GraphSeries } from "@/shared/components/dashboard/graph-model";
import { matchesSearch } from "@/shared/lib/search";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { GraphImageAudit } from "./graph-audit";

/** "Basic Allowance (BA)" to "BA". */
const CODES = ALLOWANCE_KINDS.map((kind) => ({ ...kind, code: /\((.*)\)/.exec(kind.label)?.[1] ?? kind.label }));
const amounts = (rows: readonly Pick<AllowanceReportRow, "result">[]) => CODES.map((kind) => rows.reduce((sum, row) => sum + row.result[kind.result], 0));

/**
 * Allowance graphs from the leader payroll results, so they follow the current upline rule. Open months are estimates.
 * Amounts are before adjustments and deductions. `rows` are the chosen month's leaders after the report's own filters;
 * the earlier months are read only on the Graphs view (`load`).
 */
export function useAllowanceGraphs({ month, rows, position, search, load }: { month: string; rows: readonly AllowanceReportRow[]; position: string; search: string; load: boolean }) {
  const { identity } = useDevIdentity();
  const board = useGraphViews("allowances");
  const history = useQuery({
    // Under the payroll key, so a payroll or rate change refreshes it too.
    queryKey: ["leader-payroll", identity.id, "history", month],
    enabled: load && Boolean(month),
    retry: false,
    queryFn: ({ signal }) => apiFetch<LeaderPayrollHistory>(`/commissions/payroll/history?${new URLSearchParams({ month })}`, { signal }),
  });
  const months = history.data?.months ?? [];
  const monthRows = months.map((item) => item.rows.filter((row) => (position === "all" || row.position === position) && matchesSearch(search, row.memberName)));
  const totals = monthRows.map(amounts);
  const monthCategories = months.map((item) => ({ key: item.month, label: item.lifecycle === "draft" ? `${monthLabel(item.month)} (estimate)` : monthLabel(item.month) }));
  const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);
  const kindSeries = CODES.map((kind, index) => ({ key: kind.code, label: kind.code, color: graphColor(index + 1), values: totals.map((values) => values[index]) }));
  const monthly: GraphData = {
    format: "money",
    categoryLabel: "Month",
    categories: monthCategories,
    series: [{ key: "total", label: "Total", color: graphColor(0), values: totals.map(total) }, ...kindSeries],
  };
  const kindShares = (kindTotals: readonly number[]) => pieData("money", "Allowance", "Amount", CODES.map((kind, index) => ({ key: kind.code, label: kind.code, value: kindTotals[index] })));

  const kinds: GraphSeries[] = CODES.map((kind, index) => ({ key: kind.code, label: kind.code, color: graphColor(index + 1), values: rows.map((row) => row.result[kind.result]) }));
  const leaders: GraphData = { format: "money", categoryLabel: "Leader", categories: rows.map((row) => ({ key: row.id, label: row.leader ?? "" })), series: kinds };
  const leaderLines: GraphData = {
    format: "money",
    categoryLabel: "Month",
    categories: monthCategories,
    series: colorSeries(rows.map((row) => ({
      key: row.id,
      label: row.leader ?? "",
      values: monthRows.map((list) => total(amounts(list.filter((item) => item.memberId === row.id)))),
    })), "Other leaders"),
  };
  const leaderShares = pieData("money", "Leader", "Total", rows.map((row) => ({ key: row.id, label: row.leader ?? "", value: total(CODES.map((kind) => row.result[kind.result])) })), "Other leaders");
  const share = kindShares(amounts(rows));

  const at = month ? monthLabel(month) : "";
  const since = month ? `${monthLabel(`${month.slice(0, 4)}-01`)} to ${at}` : "";
  const state = { loading: false, error: null };
  // The months come from their own request; the other views use the register already on screen.
  const past = { loading: !history.data && !history.error, error: history.error };
  const empty = "No leader allowances match.";
  const specs: GraphSpec[] = [
    {
      id: "monthly", title: "Monthly allowances", help: "Total BA, PA and PB of the leaders for each month.", wide: true, first: "line", description: since, ...past, emptyText: "No allowances in these months.",
      data: monthly, pie: kindShares(CODES.map((_, index) => total(totals.map((values) => values[index])))), notes: { pie: `BA, PA and PB, ${since}` },
    },
    {
      id: "leaders", title: "Allowances by leader", help: "How much allowance each leader gets, split into BA, PA and PB.", description: at, stacked: true, ...state, lineState: past, emptyText: empty,
      data: leaders, line: leaderLines, pie: leaderShares, notes: { line: `Total per leader, ${since}` },
    },
    {
      id: "share", title: "Share of BA, PA and PB", help: "Shows which allowance takes the biggest part.", first: "pie", description: at, ...state, lineState: past, emptyText: empty,
      data: share, line: { format: "money", categoryLabel: "Month", categories: monthCategories, series: kindSeries }, pie: share, notes: { line: since },
    },
  ];

  const section = (
    <div className="report-print__hide tw:grid tw:min-w-0 tw:gap-4">
      <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Before adjustments and deductions. Open months are estimates.</p>
      <GraphImageAudit><GraphBoard board={board} specs={specs} /></GraphImageAudit>
    </div>
  );
  return { section, printable: printableGraphs(specs, board.types) };
}
