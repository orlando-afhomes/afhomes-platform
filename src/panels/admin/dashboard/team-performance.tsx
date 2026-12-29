"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { UsersRound } from "lucide-react";
import { useTeamsReport } from "@/data/business-queries";
import { GraphBoard, printableGraphs, useGraphViews, type GraphSpec } from "@/shared/components/dashboard/graph-board";
import { monthKeys } from "@/shared/components/dashboard/graph-model";
import { SearchSelect } from "@/shared/components/modern/search-select";
import { manilaToday } from "@/shared/lib/dates";
import { buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { GraphImageAudit } from "../components/graph-audit";
import { ReportExport } from "../components/report-shell";
import { FIGURE_OPTIONS, figureLabel, groupTeams, LEVEL_OPTIONS, PERFORMANCE_COLUMNS, performanceData, performanceLine, performanceRows, periodName, shareByTeam, type TeamFigure, type TeamLevel } from "../components/sales-performance";
import { useAdminAreaTabAccess } from "../use-navigation";

function SalesPerformance() {
  const monthId = useId();
  const [month, setMonth] = useState(() => manilaToday().slice(0, 7));
  const [level, setLevel] = useState<TeamLevel>("svd");
  const [figure, setFigure] = useState<TeamFigure>("closedDealCentavos");
  const board = useGraphViews("dashboard");
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const lastDay = valid ? new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate() : 0;
  const year = month.slice(0, 4);
  const range = { from: `${month}-01`, to: `${month}-${lastDay}` };
  // One read from January serves the month's bars and pie and the year's line.
  const report = useTeamsReport({ from: `${year}-01-01`, to: range.to }, valid);
  const data = valid ? report.data : undefined;
  const { groups } = groupTeams(data && { ...data, rows: data.rows.filter((row) => row.month === month) }, level);
  const months = valid ? monthKeys(`${year}-01-01`, range.to) : [];
  const name = valid ? periodName([month]) : "";
  const loading = valid && report.isLoading;
  const error = valid ? report.error : null;
  const spec: GraphSpec = {
    id: "performance", title: "Team Sales Performance", help: "Closed Deal sales and collections of each team. Previous Month/s is money collected for sales closed earlier.", description: `Per team, ${name}`, loading, error,
    emptyText: valid ? `No sales or collections in ${name}.` : "Choose a month.",
    data: performanceData(groups), line: performanceLine(data?.rows ?? [], months), pie: shareByTeam(groups, figure),
    notes: { line: `All teams, ${periodName(months)}`, pie: `Share of ${figureLabel(figure)} per team, ${name}` },
  };

  return (
    <section aria-label="Team Sales Performance" className="tw:grid tw:min-w-0 tw:gap-3">
      <div className="tw:flex tw:flex-col tw:gap-3 tw:sm:flex-row tw:sm:flex-wrap tw:sm:items-end">
        <div className="tw:grid tw:gap-2">
          <Label htmlFor={monthId}>Month</Label>
          <Input id={monthId} type="month" value={month} className="tw:h-11" onChange={(event) => setMonth(event.currentTarget.value)} />
        </div>
        <div className="tw:sm:w-44">
          <SearchSelect aria-label="Show By" items={LEVEL_OPTIONS} value={level} onChange={(value) => setLevel((value ?? "svd") as TeamLevel)} />
        </div>
        {board.types[spec.id] === "pie" ? (
          <div className="tw:sm:w-72">
            <SearchSelect aria-label="Figure" items={FIGURE_OPTIONS} value={figure} onChange={(value) => setFigure((value ?? "closedDealCentavos") as TeamFigure)} />
          </div>
        ) : null}
        <ReportExport report="Team Sales Performance" fileName={`team-sales-performance-${month}`} label="PDF/Print" pdfOnly columns={PERFORMANCE_COLUMNS} rows={performanceRows(groups)} range={valid ? range : null} metadata={["By the closing seller's team at the time of the sale."]} graphs={printableGraphs([spec], board.types)} disabled={!valid || loading || Boolean(error)} />
        <Link href="/admin/reports?tab=teams" className={buttonVariants({ variant: "outline", className: "tw:h-11" })}><UsersRound aria-hidden="true" /> Teams Report</Link>
      </div>
      <GraphImageAudit><GraphBoard board={board} specs={[{ ...spec, wide: true }]} /></GraphImageAudit>
    </section>
  );
}

/** The month's team chart on the Dashboard, for the same people who see the Teams report. Others send no request. */
export function TeamPerformance() {
  return useAdminAreaTabAccess("reports").teams ? <SalesPerformance /> : null;
}
