"use client";

import { useState } from "react";
import { useCommissionMovement } from "@/data/business-queries";
import { commissionRoleLabel } from "@/modules/commissions/types";
import type { CommissionMovementRow } from "@/modules/reports/commission-movement";
import { GraphBoard, printableGraphs, useGraphViews, type GraphSpec } from "@/shared/components/dashboard/graph-board";
import { colorSeries, graphColor, monthKeys, monthLabel, pieData, type GraphData } from "@/shared/components/dashboard/graph-model";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { GraphImageAudit } from "./graph-audit";
import { useGraphPeriod } from "./graph-period";

const COMPARE = [{ value: "team", label: "Compare by team" }, { value: "position", label: "Compare by position" }, { value: "person", label: "Compare top 10 people" }];
const SHARES = [{ value: "team", label: "Shares by team" }, { value: "role", label: "Shares by DSC and DRI" }];

type Group = { key: string; label: string; approved: number; paid: number };

function group(rows: readonly CommissionMovementRow[], keyOf: (row: CommissionMovementRow) => string, labelOf: (key: string) => string): Group[] {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = keyOf(row);
    let item = groups.get(key);
    if (!item) groups.set(key, (item = { key, label: labelOf(key), approved: 0, paid: 0 }));
    item.approved += row.approvedCentavos;
    item.paid += row.paidCentavos;
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Approved by month for each group. Past eight lines the smallest join into "Other". */
function approvedByMonth(rows: readonly CommissionMovementRow[], months: readonly string[], groups: readonly Group[], keyOf: (row: CommissionMovementRow) => string): GraphData {
  return {
    format: "money",
    categoryLabel: "Month",
    categories: months.map((month) => ({ key: month, label: monthLabel(month) })),
    series: colorSeries(groups.map((item) => ({
      key: item.key,
      label: item.label,
      values: months.map((month) => rows.filter((row) => row.month === month && keyOf(row) === item.key).reduce((sum, row) => sum + row.approvedCentavos, 0)),
    }))),
  };
}

const approvedShares = (categoryLabel: string, groups: readonly Group[]) =>
  pieData("money", categoryLabel, "Approved", groups.map((item) => ({ key: item.key, label: item.label, value: item.approved })));

const series = (groups: readonly Group[]) => [
  { key: "approved", label: "Approved", color: graphColor(0), values: groups.map((item) => item.approved) },
  { key: "paid", label: "Paid", color: graphColor(1), values: groups.map((item) => item.paid) },
];

/** Commission graphs for management: Approved and Paid, never added together. */
export function useCommissionGraphs(enabled: boolean) {
  const period = useGraphPeriod();
  const query = useCommissionMovement(period.range, enabled && period.valid);
  const board = useGraphViews("commissions");
  const [compareBy, setCompareBy] = useState("team");
  const [sharesBy, setSharesBy] = useState("team");

  const data = query.data;
  const rows = data?.rows ?? [];
  const months = period.valid ? monthKeys(period.range.from, period.range.to) : [];
  const teamName = (key: string) => data?.teams.find((team) => team.id === key)?.name ?? "No team";
  const person = (key: string) => data?.people.find((item) => item.id === key);
  const byTeam = () => group(rows, (row) => row.svdId ?? "none", teamName);

  const byMonth = group(rows, (row) => row.month, monthLabel);
  const monthly: GraphData = {
    format: "money",
    categoryLabel: "Month",
    categories: months.map((month) => ({ key: month, label: monthLabel(month) })),
    series: series(months.map((month) => byMonth.find((item) => item.key === month) ?? { key: month, label: month, approved: 0, paid: 0 })),
  };

  const teamKey = (row: CommissionMovementRow) => row.svdId ?? "none";
  const compareKey = compareBy === "team" ? teamKey : compareBy === "position" ? (row: CommissionMovementRow) => row.position || "none" : (row: CommissionMovementRow) => row.recipientId;
  const compared = compareBy === "team" ? byTeam()
    : compareBy === "position" ? group(rows, compareKey, (key) => (key === "none" ? "Not recorded" : key))
    : group(rows, compareKey, (key) => person(key)?.name ?? "Unnamed")
      .sort((a, b) => b.approved - a.approved)
      .slice(0, 10);
  const compareLabel = compareBy === "team" ? "Team" : compareBy === "position" ? "Position" : "Person";
  const compare: GraphData = { format: "money", categoryLabel: compareLabel, categories: compared, series: series(compared) };

  const sharedKey = sharesBy === "team" ? teamKey : (row: CommissionMovementRow) => row.role ?? "none";
  const shared = sharesBy === "team" ? byTeam()
    : group(rows, sharedKey, (key) => (key === "DSC" || key === "DRI" ? commissionRoleLabel(key) : "Not recorded"));
  const sharedLabel = sharesBy === "team" ? "Team" : "Role";

  const state = { loading: enabled && period.valid && query.isLoading, error: period.valid ? query.error : null };
  const empty = period.valid ? `No ${data?.property ? "" : "VIP "}commission was approved or paid in this period.` : "Choose a From date and a To date no more than five years apart.";
  const span = period.valid ? `${monthLabel(months[0])} to ${monthLabel(months[months.length - 1])}` : "";
  const approvedOnly = `Approved only, ${span}`;
  const top = compareBy === "person" ? "Top 10 by Approved, " : "";
  const specs: GraphSpec[] = [
    {
      id: "monthly", title: "Monthly Commissions", help: "Commissions approved and paid each month.", wide: true, first: "line", description: span, ...state, emptyText: empty,
      data: monthly,
      pie: pieData("money", "Month", "Approved", monthly.categories.map((month, index) => ({ key: month.key, label: month.label, value: monthly.series[0].values[index] }))),
      notes: { pie: approvedOnly },
    },
    {
      id: "compare", title: "Approved vs Paid", help: "Compares what was approved with what was already paid, by team, position or top 10 people.", description: `${top}${span}`, ...state, emptyText: empty,
      data: compare, line: approvedByMonth(rows, months, compared, compareKey), pie: approvedShares(compareLabel, compared),
      notes: { line: `${top}${approvedOnly}`, pie: `${top}${approvedOnly}` },
    },
    {
      id: "shares", title: "Commission Shares", help: "Shows which team or role has the biggest part of the approved commissions.", first: "pie", description: span, ...state, emptyText: empty,
      data: { format: "money", categoryLabel: sharedLabel, categories: shared, series: [{ key: "approved", label: "Approved", color: graphColor(0), values: shared.map((item) => item.approved) }] },
      line: approvedByMonth(rows, months, shared, sharedKey),
      pie: approvedShares(sharedLabel, shared),
    },
  ];

  const section = (
    <section aria-label="Commission graphs" className="report-print__hide tw:grid tw:min-w-0 tw:gap-4">
      <h2 className="tw:m-0 tw:text-lg tw:font-semibold">Graphs ({data?.property ? "VIP and property commissions" : "VIP commissions"})</h2>
      <FilterBar
        filters={[
          { label: "Compare by", value: compareBy, onChange: setCompareBy, options: COMPARE },
          { label: "Shares by", value: sharesBy, onChange: setSharesBy, options: SHARES },
        ]}
      >
        {period.fields}
      </FilterBar>
      <GraphImageAudit><GraphBoard board={board} specs={specs} /></GraphImageAudit>
    </section>
  );
  return { section, printable: enabled ? printableGraphs(specs, board.types) : [] };
}
