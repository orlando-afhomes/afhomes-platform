import type { TeamMovement, TeamMovementRow } from "@/modules/reports/team-movement";
import { colorSeries, graphColor, monthLabel, pieData, type GraphData } from "@/shared/components/dashboard/graph-model";
import { formatPeso } from "@/shared/lib/money";
import type { ReportColumn } from "./report-shell";

/** The team level a chart compares. One team per leader of that position. */
export type TeamLevel = "svd" | "ssm" | "sm";

export const LEVEL_OPTIONS: { value: TeamLevel; label: string }[] = [
  { value: "svd", label: "Show by SVD" },
  { value: "ssm", label: "Show by SSM" },
  { value: "sm", label: "Show by SM" },
];

const FIELD = { svd: "svdId", ssm: "ssmId", sm: "smId" } as const;
const NONE = { svd: "No team", ssm: "No SSM", sm: "No SM" };

export type TeamFigure = "closedDealCentavos" | "currentCentavos" | "previousCentavos" | "collectionsCentavos" | "reservations";

export const sumOf = (rows: readonly TeamMovementRow[], field: TeamFigure) => rows.reduce((total, row) => total + row[field], 0);

export type TeamGroup = { key: string; label: string; rows: TeamMovementRow[] };

/** The teams of one level, within the chosen SVD and SSM. Records without a leader at that level stay visible. */
export function groupTeams(report: TeamMovement | undefined, level: TeamLevel, svd = "all", ssm = "all"): { groups: TeamGroup[]; rows: TeamMovementRow[] } {
  if (!report) return { groups: [], rows: [] };
  const field = FIELD[level];
  const rows = report.rows.filter((row) => (svd === "all" || row.svdId === svd) && (ssm === "all" || row.ssmId === ssm));
  const names = new Map(report.teams.map((team) => [team.id, team.name]));
  const groups = [...new Set(rows.map((row) => row[field]))]
    .map((id) => ({ key: id ?? `none-${level}`, label: id ? names.get(id) ?? "Unnamed team" : NONE[level], rows: rows.filter((row) => row[field] === id) }))
    .sort((a, b) => Number(a.key.startsWith("none-")) - Number(b.key.startsWith("none-")) || a.label.localeCompare(b.label));
  return { groups, rows };
}

const BARS = [
  { key: "closedDealCentavos", label: "Closed Deal TCP" },
  { key: "currentCentavos", label: "Collected Current Month" },
  { key: "previousCentavos", label: "Collected Previous Month/s" },
] as const;

/** TCP beside the month's collections from its own sales and from earlier ones, with the amounts above the bars. */
export function performanceData(groups: readonly TeamGroup[]): GraphData {
  return {
    format: "money",
    categoryLabel: "Team",
    categories: groups.map(({ key, label }) => ({ key, label })),
    series: BARS.map((bar, index) => ({ key: bar.key, label: bar.label, color: graphColor(index), values: groups.map((group) => sumOf(group.rows, bar.key)) })),
    showValues: true,
  };
}

export const FIGURES: { value: TeamFigure; label: string }[] = [
  ...BARS.map(({ key, label }) => ({ value: key, label })),
  { value: "collectionsCentavos", label: "Collections" },
  { value: "reservations", label: "Reservations" },
];
export const FIGURE_OPTIONS = FIGURES.map((item) => ({ value: item.value, label: `Figure: ${item.label}` }));
export const figureLabel = (figure: TeamFigure) => FIGURES.find((item) => item.value === figure)!.label;

const formatOf = (figure: TeamFigure) => (figure === "reservations" ? "count" : "money");
const monthCategories = (months: readonly string[]) => months.map((month) => ({ key: month, label: monthLabel(month) }));
const inMonth = (rows: readonly TeamMovementRow[], month: string) => rows.filter((row) => row.month === month);

/** The three figures by month, the given teams together. */
export function performanceLine(rows: readonly TeamMovementRow[], months: readonly string[]): GraphData {
  return {
    format: "money",
    categoryLabel: "Month",
    categories: monthCategories(months),
    series: BARS.map((bar, index) => ({ key: bar.key, label: bar.label, color: graphColor(index), values: months.map((month) => sumOf(inMonth(rows, month), bar.key)) })),
  };
}

/** One figure by month, one series per team. */
export function monthlyByTeam(groups: readonly TeamGroup[], months: readonly string[], figure: TeamFigure): GraphData {
  return {
    format: formatOf(figure),
    categoryLabel: "Month",
    categories: monthCategories(months),
    series: colorSeries(groups.map((group) => ({ key: group.key, label: group.label, values: months.map((month) => sumOf(inMonth(group.rows, month), figure)) })), "Other teams"),
  };
}

/** Each team's share of one figure. */
export function shareByTeam(groups: readonly TeamGroup[], figure: TeamFigure): GraphData {
  return pieData(formatOf(figure), "Team", figureLabel(figure), groups.map((group) => ({ key: group.key, label: group.label, value: sumOf(group.rows, figure) })), "Other teams");
}

/** "Dec 2026", or "Jan 2026 to Dec 2026". */
export function periodName(months: readonly string[]): string {
  if (!months.length) return "";
  const first = monthLabel(months[0]);
  const last = monthLabel(months[months.length - 1]);
  return first === last ? first : `${first} to ${last}`;
}

export type PerformanceRow = { team: string; values: string[] };

export const PERFORMANCE_COLUMNS: ReportColumn<PerformanceRow>[] = [
  { header: "Team", value: (row) => row.team },
  ...["Closed Deal TCP", "Collected Current Month", "Collected Previous Month/s", "Collections", "Reservations"].map((header, index) => ({ header, value: (row: PerformanceRow) => row.values[index] })),
];

export function performanceRows(groups: readonly TeamGroup[]): PerformanceRow[] {
  return groups.map((group) => ({
    team: group.label,
    values: [
      ...(["closedDealCentavos", "currentCentavos", "previousCentavos", "collectionsCentavos"] as const).map((field) => formatPeso(sumOf(group.rows, field))),
      String(sumOf(group.rows, "reservations")),
    ],
  }));
}
