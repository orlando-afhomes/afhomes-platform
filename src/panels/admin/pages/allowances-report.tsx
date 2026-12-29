"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Award, Banknote, Briefcase, Calendar, Coins, Star, TrendingUp, Users, Wallet, BriefcaseBusiness, ChartColumn, UserRound } from "lucide-react";
import type { PayrollRowView, PositionRate } from "@/data/contracts/leader-payroll";
import { targetProgress } from "@/modules/commissions/allowances";
import { ALLOWANCE_KINDS, individualAllowanceRow, type AllowanceReportRow } from "@/modules/commissions/allowance-report";
import { designationLabel } from "@/modules/sales-network/display";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Money } from "@/shared/components/modern/money";
import { Pagination } from "@/shared/components/modern/pagination";
import { QueryState } from "@/shared/components/modern/query-state";
import { manilaToday } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { formatBasisPoints, formatPeso } from "@/shared/lib/money";
import { matchesSearch } from "@/shared/lib/search";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { useAllowanceGraphs } from "../components/allowance-graphs";
import { describeFilters, ReportExport, type ReportColumn } from "../components/report-shell";
import { PayrollExports, useLeaderPayrollRegister } from "./leader-payroll";

const allowanceDate = (value: string | null) => (value ? formatDate(value) : "Not recorded");
const positionName = (position: PayrollRowView["position"]) => `${designationLabel(position)} (${position})`;
const totalOf = ({ result }: AllowanceReportRow) => result.baCentavos + result.paCentavos + result.pbCentavos;
const cell = "tw:px-4 tw:py-3 tw:align-middle";
const amountCell = `${cell} tw:text-right`;

type Progress = ReturnType<typeof targetProgress>;
type Test = { name: string; progress: Progress | "none" };

/** The paid periods of a leader's month for one allowance. Basic Allowance in the Qualifying Period has no test. */
function targetTests(row: AllowanceReportRow, target: number, daysInMonth: number, basic: boolean): Test[] {
  const parts = [["Qualifying", row.qualifying], ["Extended", row.extended]] as const;
  return parts.flatMap(([name, part]) => (part && part.days > 0
    ? [{ name, progress: basic && name === "Qualifying" ? "none" as const : targetProgress(part, target, daysInMonth) }]
    : []));
}

/** Whole pesos drop ".00"; centavos still show when there are any. */
const peso = (centavos: number) => <span className="tw:whitespace-nowrap tw:tabular-nums">{formatPeso(centavos).replace(/\.00$/, "")}</span>;

/** One bar per paid period; a split month names each period. */
function Percentages({ tests, field }: { tests: Test[]; field: "sales" | "collections" }) {
  if (!tests.length) return "—";
  // A reached condition reads 100%, never more.
  const shown = (value: number) => Math.min(value, 100);
  return tests.map(({ name, progress }) => <div key={name} className="tw:flex tw:items-center tw:gap-2 tw:whitespace-nowrap">
    {tests.length > 1 ? <span className="tw:w-18 tw:shrink-0 tw:text-xs tw:text-muted-foreground">{name} </span> : null}
    {progress === "none" ? <span className="tw:text-xs tw:text-muted-foreground">No test</span> : !progress ? "—" : <>
      <span aria-hidden="true" className="tw:h-2 tw:min-w-12 tw:flex-1 tw:overflow-hidden tw:rounded-full tw:bg-muted">
        <span className={`tw:block tw:h-full ${progress[field] >= 100 ? "tw:bg-success" : "tw:bg-warning"}`} style={{ width: `${shown(progress[field])}%` }} />
      </span>
      <span className={`tw:w-12 tw:text-right tw:font-semibold ${progress[field] >= 100 ? "tw:text-success" : "tw:text-warning"}`}>{shown(progress[field])}%</span>
    </>}
  </div>);
}

/** Met, Partly met or Not met across the tested periods; null when nothing is tested. */
function resultLabel(tests: Test[]) {
  const tested = tests.flatMap(({ progress }) => (progress && progress !== "none" ? [progress] : []));
  if (!tested.length) return null;
  const met = tested.filter(({ sales, collections }) => sales >= 100 && collections >= 100).length;
  return met === tested.length ? "Met" as const : met ? "Partly met" as const : "Not met" as const;
}

/** Why an allowance pays what it does: withheld, paid with no target test, or the test result. */
type Status = "Met" | "Partly met" | "Not met" | "Partly paid" | "Withheld" | "No test" | null;
function allowanceStatus(tests: Test[], amount: number, withheld: boolean): Status {
  if (withheld) return "Withheld";
  const label = resultLabel(tests);
  if (!label) return amount > 0 ? "No test" : null;
  // Basic pays the Qualifying Period without a test, even when the Extended test fails.
  return label === "Not met" && amount > 0 && tests.some(({ progress }) => progress === "none") ? "Partly paid" : label;
}

function Result({ label }: { label: Status }) {
  if (!label) return <span className="tw:text-muted-foreground">—</span>;
  return <span className={`tw:inline-block tw:whitespace-nowrap tw:rounded-full tw:px-3 tw:py-1 tw:text-xs tw:font-semibold ${label === "Met" ? "tw:bg-success tw:text-white" : label === "Partly met" || label === "Partly paid" || label === "Withheld" ? "tw:bg-warning/12 tw:text-warning" : "tw:bg-muted tw:text-muted-foreground"}`}>{label === "Met" ? <span aria-hidden="true">✓ </span> : null}{label}</span>;
}

function ReportTable({ title, columns, children }: { title: string; columns: { label: string; right?: boolean }[]; children: ReactNode }) {
  return <div role="region" aria-label={title} tabIndex={0} className="tw:min-w-0 tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:focus-visible:outline-2 tw:focus-visible:outline-ring">
    <Table aria-label={title} className="tw:min-w-220">
      <TableHeader className="tw:bg-muted"><TableRow>
        {columns.map((column) => <TableHead key={column.label} scope="col" className={`tw:px-4 tw:py-3 tw:font-semibold ${column.right ? "tw:text-right" : ""}`}>{column.label}</TableHead>)}
      </TableRow></TableHeader>
      {children}
    </Table>
  </div>;
}

const ALLOWANCE_HEADS = ALLOWANCE_KINDS.map(({ label }) => ({ label, right: true }));
const LEADER_COLUMNS = [{ label: "Allowance", width: "tw:w-[16%]" }, { label: "Target", width: "tw:w-[15%] tw:text-right" }, { label: "Sales", width: "tw:w-[24%]" }, { label: "Collections", width: "tw:w-[24%]" }, { label: "Result", width: "tw:w-[10%]" }, { label: "Amount", width: "tw:w-[11%] tw:text-right" }];
const POSITION_COLUMNS = [{ label: "Position" }, ...ALLOWANCE_HEADS, { label: "Effective Date" }];
const initials = (name: string) => { const words = name.trim().split(/\s+/); return `${words[0]?.[0] ?? ""}${words.length > 1 ? words[words.length - 1][0] : ""}`.toUpperCase(); };

/** One leader: who and how much on top, one row per allowance below. */
function LeaderCard({ row, daysInMonth }: { row: AllowanceReportRow; daysInMonth: number }) {
  const total = totalOf(row);
  const leader = row.leader ?? "";
  const allowances = ALLOWANCE_KINDS.map((kind) => {
    const target = row.targets?.[kind.target];
    const tests = target === undefined ? [] : targetTests(row, target, daysInMonth, kind.amount === "ba");
    return { kind, target, tests, status: allowanceStatus(tests, row.result[kind.result], kind.amount === "ba" && Boolean(row.withholdingReason)) };
  });
  // Only allowances that had a target test count toward "met".
  const tested = allowances.filter(({ status }) => status && status !== "No test" && status !== "Withheld");
  const met = tested.filter(({ status }) => status === "Met").length;
  const earned = total > 0;
  return <section aria-label={leader} className="tw:min-w-0 tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-card">
    <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-4 tw:border-b tw:border-border tw:bg-muted/60 tw:px-5 tw:py-4">
      <span aria-hidden="true" className="tw:flex tw:size-11 tw:items-center tw:justify-center tw:rounded-full tw:bg-primary tw:font-bold tw:text-primary-foreground">{initials(leader)}</span>
      <div className="tw:min-w-48 tw:flex-1">
        <h3 className="tw:m-0 tw:text-base tw:font-semibold">{leader}</h3>
        <div className="tw:mt-1 tw:grid tw:gap-1 tw:text-sm tw:text-muted-foreground">
          <span className="tw:flex tw:items-center tw:gap-2 tw:font-semibold tw:text-primary"><Briefcase aria-hidden="true" className="tw:size-3.5 tw:shrink-0" />{designationLabel(row.position)}</span>
          <span className="tw:flex tw:items-center tw:gap-2"><Calendar aria-hidden="true" className="tw:size-3.5 tw:shrink-0" />{row.effectiveDate ? `Effective ${formatDate(row.effectiveDate)}` : "Effective date not recorded"}</span>
          {row.needsReview ? <span className="tw:text-destructive">Needs review</span> : null}
        </div>
      </div>
      <div className="tw:flex tw:flex-wrap tw:gap-3">
        <div className="tw:flex tw:min-w-50 tw:items-center tw:gap-3 tw:rounded-2xl tw:border tw:border-info/20 tw:bg-info/8 tw:py-3 tw:pr-5 tw:pl-3">
          <span aria-hidden="true" className="tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-info tw:text-info-foreground"><Wallet className="tw:size-5" /></span>
          <div>
            <div className="tw:text-xs tw:text-muted-foreground">Collected</div>
            <div className="tw:text-xl tw:font-bold tw:text-info">{peso(row.collectedCentavos)}</div>
          </div>
        </div>
        <div className={`tw:flex tw:min-w-50 tw:items-center tw:gap-3 tw:rounded-2xl tw:border tw:py-3 tw:pr-5 tw:pl-3 ${earned ? "tw:border-primary tw:bg-primary tw:text-primary-foreground tw:shadow-lg" : "tw:border-border tw:bg-card tw:text-muted-foreground"}`}>
          <span aria-hidden="true" className={`tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl ${earned ? "tw:bg-(--color-accent-light) tw:text-foreground" : "tw:bg-muted"}`}><Award className="tw:size-5" /></span>
          <div>
            <div className="tw:text-xs">Total allowance</div>
            <div className="tw:text-2xl tw:font-bold tw:leading-tight">{peso(total)}</div>
            {tested.length ? <div className="tw:mt-1 tw:flex tw:items-center tw:gap-1 tw:text-xs">
              {tested.map(({ kind }, index) => <span key={kind.label} aria-hidden="true" className={`tw:h-1.5 tw:w-4 tw:rounded-full ${index < met ? "tw:bg-(--color-accent-light)" : "tw:bg-current/25"}`} />)}
              <span className="tw:ml-1">{met} of {tested.length} met</span>
            </div> : null}
          </div>
        </div>
      </div>
    </div>
    <Table aria-label={leader} className="tw:min-w-220">
      <TableHeader><TableRow className="tw:hover:bg-transparent">
        {LEADER_COLUMNS.map((column) => <TableHead key={column.label} scope="col" className={`tw:px-4 tw:text-xs tw:text-muted-foreground ${column.width}`}>{column.label}</TableHead>)}
      </TableRow></TableHeader>
      <TableBody>
        {allowances.map(({ kind, target, tests, status }) => {
          const amount = row.result[kind.result];
          return <TableRow key={kind.label} className="tw:hover:bg-transparent">
            <TableHead scope="row" className={cell}>{kind.label.replace(/ \(.*\)$/, "")}</TableHead>
            <TableCell className={`${amountCell} tw:text-muted-foreground`}>{target === undefined ? "Not recorded" : peso(target)}</TableCell>
            <TableCell className={cell}><Percentages tests={tests} field="sales" /></TableCell>
            <TableCell className={cell}><Percentages tests={tests} field="collections" /></TableCell>
            <TableCell className={cell}><Result label={status} /></TableCell>
            <TableCell className={`${amountCell} tw:font-bold`}>{amount ? peso(amount) : <span className="tw:text-muted-foreground">—</span>}</TableCell>
          </TableRow>;
        })}
      </TableBody>
    </Table>
  </section>;
}

const LEADERS_PER_PAGE = 5;

/** Cards are paged; the total panel always covers every listed leader. */
function LeaderCards({ rows, daysInMonth, page, onPageChange }: { rows: AllowanceReportRow[]; daysInMonth: number; page: number; onPageChange: (page: number) => void }) {
  const top = useRef<HTMLDivElement>(null);
  if (!rows.length) return <p className="tw:m-0 tw:py-6 tw:text-center tw:text-muted-foreground">No leader allowances match.</p>;
  const current = Math.min(page, Math.ceil(rows.length / LEADERS_PER_PAGE));
  // A new page starts at its first leader, not where the pager was.
  const goTo = (next: number) => {
    onPageChange(next);
    top.current?.scrollIntoView?.({ block: "start" });
  };
  return <div ref={top} className="tw:grid tw:min-w-0 tw:scroll-mt-24 tw:gap-4">
    {rows.slice((current - 1) * LEADERS_PER_PAGE, current * LEADERS_PER_PAGE).map((row) => <LeaderCard key={row.id} row={row} daysInMonth={daysInMonth} />)}
    <TotalPanel rows={rows} />
    <Pagination page={current} pageSize={LEADERS_PER_PAGE} total={rows.length} onPageChange={goTo} className="tw:rounded-2xl tw:border" />
  </div>;
}

/** Each allowance's share of the listed leaders, then the grand total. */
const TOTAL_TILES = [
  { kind: ALLOWANCE_KINDS[0], icon: Banknote, tone: "tw:bg-primary/10 tw:text-primary" },
  { kind: ALLOWANCE_KINDS[1], icon: TrendingUp, tone: "tw:bg-info/10 tw:text-info" },
  { kind: ALLOWANCE_KINDS[2], icon: Star, tone: "tw:bg-(--color-accent-soft) tw:text-(--color-accent-strong)" },
];

function TotalPanel({ rows }: { rows: AllowanceReportRow[] }) {
  return <div role="group" aria-label="Total before adjustments and deductions" className="tw:flex tw:flex-wrap tw:gap-4 tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:p-4 tw:shadow-lg">
    <div className="tw:flex tw:flex-[999_1_32rem] tw:flex-wrap tw:items-center tw:gap-3">
      {TOTAL_TILES.map(({ kind, icon: Icon, tone }) => <div key={kind.label} className="tw:flex tw:flex-[1_1_10rem] tw:items-center tw:gap-3 tw:rounded-2xl tw:bg-muted/50 tw:p-3">
        <span aria-hidden="true" className={`tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl ${tone}`}><Icon className="tw:size-5" /></span>
        <div>
          <div className="tw:text-xs tw:text-muted-foreground"><abbr title={kind.label.replace(/ \(.*\)$/, "")} className="tw:no-underline">{/\((.*)\)/.exec(kind.label)?.[1]}</abbr></div>
          <div className="tw:text-lg tw:font-bold">{peso(rows.reduce((sum, row) => sum + row.result[kind.result], 0))}</div>
        </div>
      </div>)}
    </div>
    <div className="tw:flex tw:flex-[1_1_34rem] tw:flex-wrap tw:items-center tw:gap-4 tw:rounded-2xl tw:bg-primary tw:px-5 tw:py-4 tw:text-primary-foreground">
      <span aria-hidden="true" className="tw:flex tw:size-12 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-2xl tw:bg-(--color-accent-light) tw:text-foreground"><Coins className="tw:size-6" /></span>
      <div className="tw:min-w-52 tw:flex-1">
        <div className="tw:text-sm">Total allowances</div>
        <div className="tw:text-xs">Before adjustments and deductions</div>
        <div className="tw:mt-1 tw:text-xs tw:font-semibold tw:text-(--color-accent-light)">{rows.filter((row) => totalOf(row) > 0).length} of {rows.length} leaders earned</div>
      </div>
      <strong className="tw:text-3xl">{peso(rows.reduce((sum, row) => sum + totalOf(row), 0))}</strong>
    </div>
  </div>;
}

function PositionTable({ rates }: { rates: PositionRate[] }) {
  return <ReportTable title="By Position" columns={POSITION_COLUMNS}>
    <TableBody>
      {rates.map((rate) => <TableRow key={rate.position} className="tw:even:bg-muted/30">
        <TableHead scope="row" className={cell}>
          <span className="tw:block tw:font-semibold">{designationLabel(rate.position)}</span>
          <span className="tw:block tw:text-xs tw:font-normal tw:text-muted-foreground">{rate.position}</span>
        </TableHead>
        {ALLOWANCE_KINDS.map((kind) => <TableCell key={kind.label} className={amountCell}>
          <div className="tw:font-semibold">{kind.amount === "pbRateBp" ? formatBasisPoints(rate.pbRateBp) : <Money value={rate[kind.amount]} />}</div>
          <div className="tw:text-xs tw:text-muted-foreground">Target <Money value={rate[kind.target]} /></div>
        </TableCell>)}
        <TableCell className={`${cell} tw:text-muted-foreground`}>{allowanceDate(rate.effectiveDate)}</TableCell>
      </TableRow>)}
    </TableBody>
  </ReportTable>;
}

const EXPORT_COLUMNS: ReportColumn<string[]>[] = ["Leader", "Position", ...ALLOWANCE_KINDS.map((kind) => kind.label), "Total"].map((header, index) => ({ header, value: (row) => row[index] }));
const VIEWS = [["leader", "By Leader", UserRound], ["position", "By Position", BriefcaseBusiness], ["graphs", "Graphs", ChartColumn]] as const;
const POSITION_FILTERS = [{ value: "all", label: "All positions" }, ...(["SVD", "SSM", "SM"] as const).map((value) => ({ value, label: positionName(value) }))];

export function LeaderAllowancesReportPanel() {
  const monthId = useId();
  const [month, setMonth] = useState(() => manilaToday().slice(0, 7));
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("leader");
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState("all");
  const [page, setPage] = useState(1);
  const { validMonth, signedIn, query } = useLeaderPayrollRegister(month);
  const register = validMonth && signedIn && !query.isError ? query.data : undefined;
  const rows = register?.rows.map(individualAllowanceRow) ?? [];
  const shown = rows.filter((row) => (position === "all" || row.position === position) && matchesSearch(search, row.leader ?? ""));
  const rates = register?.positionRates?.filter((rate) => position === "all" || rate.position === position);
  const byLeader = view === "leader";
  const graphs = useAllowanceGraphs({ month: register?.month ?? "", rows: shown, position, search, load: view === "graphs" });
  const exportRows = shown.map((row) => [row.leader ?? "", positionName(row.position), ...ALLOWANCE_KINDS.map((kind) => formatPeso(row.result[kind.result])), formatPeso(totalOf(row))]);
  const stat = { loading: validMonth && query.isLoading, error: validMonth ? query.error : null };

  return <section aria-label="Leader allowances report" className="tw:grid tw:min-w-0 tw:gap-4">
    <AdminStatGrid columns={2}>
      <AdminStatCard {...stat} label="Total Allowances" value={register ? <Money value={rows.reduce((total, row) => total + totalOf(row), 0)} /> : "—"} description="Before adjustments · Others —" icon={Banknote} tone="brand" />
      <AdminStatCard {...stat} label="Leaders With Allowance" value={register ? `${rows.filter((row) => totalOf(row) > 0).length} of ${rows.length}` : "—"} icon={Users} tone="success" />
    </AdminStatGrid>
    <FilterBar
      search={search}
      onSearch={view !== "position" ? (value) => { setSearch(value); setPage(1); } : undefined}
      searchLabel="Search leaders" searchPlaceholder="Leader name"
      filters={[{ label: "Allowance position filter", value: position, onChange: (value) => { setPosition(value); setPage(1); }, options: POSITION_FILTERS }]}
      header={<div role="group" aria-label="Report view" className="tw:flex tw:flex-wrap tw:gap-2">
        {VIEWS.map(([key, label, Icon]) => <Button key={key} type="button" variant={view === key ? "default" : "outline"} aria-pressed={view === key} onClick={() => setView(key)}><Icon aria-hidden="true" /><span>{label}</span></Button>)}
      </div>}
    >
      <div className="tw:grid tw:gap-2">
        <Label htmlFor={monthId}>Payroll month</Label>
        <Input id={monthId} type="month" value={month} disabled={query.isFetching} onChange={(event) => { setMonth(event.currentTarget.value); setPage(1); }} />
      </div>
      {register ? <PayrollExports month={register.month} scope="allowances" triggerLabel="Export allowances" triggerClassName="tw:h-11" /> : null}
      {register ? <ReportExport report="Leader Allowances" fileName={`leader-allowances-${register.month}`} label="PDF/Print" pdfOnly columns={EXPORT_COLUMNS} rows={exportRows} range={null} metadata={[`Payroll month: ${register.month}${register.lifecycle === "draft" ? " (estimate)" : ""}`, "Before adjustments and deductions. Open months are estimates.", ...describeFilters([position !== "all" && `Position: ${position}`, search.trim() && `Search "${search.trim()}"`])]} graphs={graphs.printable} /> : null}
    </FilterBar>
    {register?.issues.length ? <div role="alert" className="tw:rounded-lg tw:border tw:border-border tw:p-3 tw:text-sm">
      <p className="tw:m-0 tw:font-semibold">Payroll issues for this month</p>
      <ul className="tw:my-0 tw:list-disc tw:pl-5">{register.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
    </div> : null}
    {validMonth ? <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
      {!register ? null : view === "graphs" ? graphs.section : byLeader ? <>
        <LeaderCards rows={shown} page={page} onPageChange={setPage} daysInMonth={new Date(Date.UTC(Number(register.month.slice(0, 4)), Number(register.month.slice(5, 7)), 0)).getUTCDate()} />
      </> : rates ? <>
        <PositionTable rates={rates} />
        <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Targets are full-month thresholds per leader.</p>
      </> : <p className="tw:m-0 tw:py-6 tw:text-center tw:text-muted-foreground">Position rates were not recorded for this month.</p>}
    </QueryState> : <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Choose a payroll month.</p>}
  </section>;
}
