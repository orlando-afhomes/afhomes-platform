"use client";

import { useState } from "react";
import { BadgeCheck, CalendarCheck, Info, Wallet } from "lucide-react";
import { useTeamsReport } from "@/data/business-queries";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { GraphBoard, printableGraphs, useGraphViews, type GraphSpec } from "@/shared/components/dashboard/graph-board";
import { monthKeys } from "@/shared/components/dashboard/graph-model";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Money } from "@/shared/components/modern/money";
import { formatPeso } from "@/shared/lib/money";
import { GraphImageAudit } from "../components/graph-audit";
import { useGraphPeriod } from "../components/graph-period";
import { describeFilters, ReportExport } from "../components/report-shell";
import { FIGURE_OPTIONS, figureLabel, groupTeams, LEVEL_OPTIONS, monthlyByTeam, PERFORMANCE_COLUMNS, performanceData, performanceLine, performanceRows, periodName, shareByTeam, sumOf, type TeamFigure, type TeamLevel } from "../components/sales-performance";

/** Teams tab: monthly movement of each team's Closed Deal TCP, Collections and Reservations, by the closing seller's team. */
export function TeamsReportPanel() {
  const period = useGraphPeriod();
  const report = useTeamsReport(period.range, period.valid);
  const board = useGraphViews("teams");
  const [svd, setSvd] = useState("all");
  const [ssm, setSsm] = useState("all");
  const [level, setLevel] = useState<TeamLevel>("svd");
  const [figure, setFigure] = useState<TeamFigure>("closedDealCentavos");

  const data = report.data;
  const byDesignation = (designation: "SVD" | "SSM", keep: (id: string) => boolean) =>
    (data?.teams ?? []).filter((team) => team.designation === designation && keep(team.id)).map((team) => ({ value: team.id, label: team.name }));
  const svdOptions = byDesignation("SVD", () => true);
  const ssmOptions = byDesignation("SSM", (id) => Boolean(data?.rows.some((row) => row.svdId === svd && row.ssmId === id)));
  const chosenSvd = svdOptions.some((option) => option.value === svd) ? svd : "all";
  const chosenSsm = chosenSvd !== "all" && ssmOptions.some((option) => option.value === ssm) ? ssm : "all";

  const { groups, rows } = groupTeams(data, level, chosenSvd, chosenSsm);
  const months = period.valid ? monthKeys(period.range.from, period.range.to) : [];
  const label = figureLabel(figure);

  const state = { loading: period.valid && report.isLoading, error: period.valid ? report.error : null };
  const empty = period.valid ? "No records for these teams in this period." : "Choose a From date and a To date no more than five years apart.";

  const span = periodName(months);
  const movement = monthlyByTeam(groups, months, figure);
  const reservationShares = shareByTeam(groups, "reservations");
  const specs: GraphSpec[] = [
    {
      id: "performance", title: "Sales Performance", help: "Closed Deal sales and collections of each team. Previous Month/s is money collected for sales closed earlier.", wide: true, description: `Per team, ${span}`, ...state, emptyText: empty,
      data: performanceData(groups), line: performanceLine(rows, months), pie: shareByTeam(groups, figure),
      notes: { line: `All teams shown, ${span}`, pie: `Share of ${label} per team, ${span}` },
    },
    {
      id: "movement", title: "Monthly movement", help: "How the chosen figure changes each month, per team.", wide: true, first: "line", description: `${label} per team, ${span}`, ...state, emptyText: empty,
      data: movement, pie: shareByTeam(groups, figure), notes: { pie: `Share of ${label} per team, ${span}` },
    },
    {
      id: "reservations", title: "Reservations", help: "Number of reservations of each team.", first: "pie", description: `Per team, ${span}`, ...state, emptyText: empty,
      data: { ...reservationShares, categories: reservationShares.categories.map(({ key, label: name }) => ({ key, label: name })) },
      line: monthlyByTeam(groups, months, "reservations"), pie: reservationShares,
    },
  ];
  const filtered = describeFilters([
    chosenSvd !== "all" && `SVD team: ${svdOptions.find((option) => option.value === chosenSvd)?.label}`,
    chosenSsm !== "all" && `SSM team: ${ssmOptions.find((option) => option.value === chosenSsm)?.label}`,
  ]);

  return (
    <section aria-label="Teams report" className="tw:grid tw:min-w-0 tw:gap-4">
      <FilterBar
        filters={[
          { label: "SVD team", value: chosenSvd, onChange: (value) => { setSvd(value); setSsm("all"); setLevel(value === "all" ? "svd" : "ssm"); }, options: [{ value: "all", label: "All SVD teams" }, ...svdOptions] },
          ...(chosenSvd !== "all" && ssmOptions.length ? [{ label: "SSM team", value: chosenSsm, onChange: (value: string) => { setSsm(value); setLevel(value === "all" ? "ssm" : "sm"); }, options: [{ value: "all", label: "All SSM teams" }, ...ssmOptions] }] : []),
          { label: "Show by", value: level, onChange: (value: string) => setLevel(value as TeamLevel), options: LEVEL_OPTIONS },
          { label: "Figure", value: figure, onChange: (value: string) => setFigure(value as TeamFigure), options: FIGURE_OPTIONS },
        ]}
      >
        {period.fields}
        <ReportExport report="Teams Report" fileName="teams" columns={PERFORMANCE_COLUMNS} rows={performanceRows(groups)} range={period.valid ? period.range : null} metadata={["By the closing seller's team at the time of the sale.", ...filtered]} graphs={printableGraphs(specs, board.types)} disabled={!period.valid || state.loading || Boolean(state.error)} />
      </FilterBar>
      <AdminStatGrid columns={3}>
        <AdminStatCard {...state} label="Closed Deal TCP" value={<Money value={sumOf(rows, "closedDealCentavos")} />} icon={BadgeCheck} tone="brand" />
        <AdminStatCard {...state} label="Collections" value={<Money value={sumOf(rows, "collectionsCentavos")} />} icon={Wallet} tone="success" />
        <AdminStatCard {...state} label="Reservations" value={sumOf(rows, "reservations").toLocaleString("en-PH")} icon={CalendarCheck} tone="accent" />
      </AdminStatGrid>
      <div className="teams-report__note tw:flex tw:items-start tw:gap-3 tw:rounded-2xl tw:border tw:border-primary/20 tw:bg-primary/5 tw:p-4">
        <span aria-hidden="true" className="tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-primary/10 tw:text-primary"><Info className="tw:size-5" /></span>
        <div className="tw:grid tw:min-w-0 tw:gap-1 tw:text-sm">
          <p className="tw:m-0 tw:font-semibold">How teams are counted</p>
          <p className="tw:m-0 tw:text-muted-foreground">By seller&apos;s team: each sale counts once, under the closing seller&apos;s team at the time of the sale.</p>
          {data && data.igpCollectionsCentavos !== 0 ? <p className="tw:m-0 tw:text-muted-foreground">Company Collections include <strong className="tw:font-semibold tw:text-foreground">{formatPeso(data.igpCollectionsCentavos)}</strong> from IGP. Payments Received lists them in their own Property Payments table.</p> : null}
        </div>
      </div>
      <GraphImageAudit><GraphBoard board={board} specs={specs} /></GraphImageAudit>
    </section>
  );
}
