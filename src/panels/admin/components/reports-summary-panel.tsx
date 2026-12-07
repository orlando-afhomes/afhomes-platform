"use client";

import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, BadgeCheck, Gift, TrendingUp, UserCheck, UserPlus, Wallet, type LucideIcon } from "lucide-react";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { KpiDelta } from "@/shared/components/dashboard/kpi-delta";
import { Money } from "@/shared/components/modern/money";
import { Skeleton } from "@/shared/ui/skeleton";
import { manilaDateOf } from "@/shared/lib/dates";
import { formatPeso } from "@/shared/lib/money";
import { OPEN_FROM, OPEN_TO, ReportExport, ReportFrame, useReportRange, type ReportColumn, type ReportRange } from "./report-shell";
import { useCollectionsFigures } from "../pages/collections-report-page";
import { useCommissionFigures } from "../pages/commission-report-page";
import { useCustomerGrowthFigures } from "../pages/customer-growth-report-page";
import { useMembershipFigures } from "../pages/membership-report-page";
import { usePromoPointsFigures } from "../pages/promo-points-report-page";
import { useSalesFigures } from "../pages/sales-performance-report-page";
import { useStayPointsFigures } from "../pages/stay-points-report-page";

/** Report tabs of the Reports area, in the same values as its tab navigation. */
export type ReportKey = "sales" | "customers" | "collections" | "commissions" | "membership" | "stay-points" | "promo-points";

/** One color per report card, so no two cards look alike. All come from `src/theme/tokens.css`. */
const CARD_ACCENT: Record<ReportKey, string> = {
  sales: "var(--color-brand-secondary)",
  collections: "var(--color-info)",
  commissions: "var(--color-accent-strong)",
  customers: "var(--color-dashboard-violet)",
  membership: "var(--color-rose)",
  "stay-points": "var(--color-indigo)",
  "promo-points": "var(--color-orange)",
};

type SummaryCard = {
  key: ReportKey;
  /** Name of the report, used for the accessible "Open the ... report" button. */
  report: string;
  label: string;
  caption: string;
  value: ReactNode;
  /** The same figure as plain text for the PDF export. */
  plain: string;
  current: number;
  previous: number;
  icon: LucideIcon;
  loading: boolean;
  error: unknown;
};

type SummaryRow = { group: string; measure: string; value: string; comparison: string };

const SUMMARY_COLUMNS: ReportColumn<SummaryRow>[] = [
  { header: "Group", value: (row) => row.group },
  { header: "Measure", value: (row) => row.measure },
  { header: "Value", value: (row) => row.value },
  { header: "Compared with Previous Period", value: (row) => row.comparison },
];

const DAY_MS = 86_400_000;
const dayNumber = (dateOnly: string) => {
  const [year, month, day] = dateOnly.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
};
const dateOfDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/**
 * The period right before `range`, with the same number of days. `comparable` is false when the range has no
 * start or end date, or starts after it ends, so no comparison is shown.
 */
export function previousPeriod(range: Pick<ReportRange, "from" | "to">) {
  const comparable = range.from !== OPEN_FROM && range.to !== OPEN_TO && range.from <= range.to;
  const length = comparable ? dayNumber(range.to) - dayNumber(range.from) + 1 : 1;
  const to = comparable ? dateOfDay(dayNumber(range.from) - 1) : range.to;
  const from = comparable ? dateOfDay(dayNumber(to) - (length - 1)) : range.from;
  const inRange = (date: string | null | undefined) => Boolean(date) && manilaDateOf(date as string) >= from && manilaDateOf(date as string) <= to;
  return { from, to, inRange, comparable };
}

/** Direction, KpiDelta wording and a plain sentence for the PDF. Null when there is nothing to compare. */
function comparisonParts(current: number, previous: number, comparable: boolean) {
  if (!comparable || previous <= 0) return null;
  const percent = Math.round((Math.abs(current - previous) / previous) * 100);
  const formattedPercent = percent.toLocaleString("en-PH");
  const unchanged = current === previous;
  const up = current > previous;
  return {
    unchanged,
    up,
    value: unchanged ? "No Change" : `${up ? "+" : "−"}${formattedPercent}%`,
    label: unchanged ? "No change" : `${up ? "Up" : "Down"} ${formattedPercent}%`,
  };
}

function comparisonText(current: number, previous: number, comparable: boolean): string {
  return comparisonParts(current, previous, comparable)?.label ?? "No comparison available";
}

/** Compare the selected period with the immediately preceding period of the same length. */
function Comparison({ current, previous, comparable }: { current: number; previous: number; comparable: boolean }) {
  const parts = comparisonParts(current, previous, comparable);
  if (!parts) {
    return <p className="tw:m-0 tw:text-xs tw:text-muted-foreground">No comparison available</p>;
  }
  return (
    <p className="tw:m-0 tw:flex tw:flex-wrap tw:items-center tw:gap-x-2 tw:gap-y-1 tw:text-xs tw:text-muted-foreground">
      <KpiDelta direction={parts.unchanged ? "flat" : parts.up ? "up" : "down"}
        value={parts.value}
        label={parts.label} />
      <span>vs. previous period</span>
    </p>
  );
}

function SummaryStatCard({ card, comparable, onOpen }: { card: SummaryCard; comparable: boolean; onOpen: (reportKey: ReportKey) => void }) {
  const Icon = card.icon;
  return (
    // The card's own color is set once as --reports-summary-accent; the glow, icon tile, hover border and footer tint all mix from it.
    <div
      style={{ "--reports-summary-accent": CARD_ACCENT[card.key] } as CSSProperties}
      className="reports-summary__card tw:group tw:relative tw:flex tw:min-w-0 tw:flex-col tw:overflow-hidden tw:rounded-[1.25rem] tw:border tw:border-border tw:bg-card tw:text-card-foreground tw:shadow-(--shadow-soft) tw:transition-[border-color,box-shadow,translate] tw:duration-200 tw:hover:-translate-y-0.5 tw:hover:border-[color-mix(in_srgb,var(--reports-summary-accent)_45%,transparent)] tw:hover:shadow-(--shadow-raised) tw:focus-within:border-ring tw:motion-reduce:transition-none tw:motion-reduce:hover:translate-y-0"
    >
      <span
        aria-hidden="true"
        className="tw:pointer-events-none tw:absolute tw:-top-16 tw:-right-16 tw:size-44 tw:rounded-full tw:bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--reports-summary-accent)_20%,transparent),transparent)]"
      />
      <div className="tw:relative tw:flex tw:items-center tw:gap-3 tw:px-4 tw:pt-4 tw:sm:px-5 tw:sm:pt-5">
        <span aria-hidden="true" className="tw:flex tw:size-11 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-[color-mix(in_srgb,var(--reports-summary-accent)_13%,white)] tw:text-(--reports-summary-accent)">
          <Icon className="tw:size-5.5" strokeWidth={1.75} />
        </span>
        <span className="tw:min-w-0 tw:flex-1 tw:text-[0.9375rem] tw:font-semibold">{card.label}</span>
        <span aria-hidden="true" className="report-print__hide tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-[color-mix(in_srgb,var(--reports-summary-accent)_10%,white)] tw:text-(--reports-summary-accent) tw:transition-colors tw:group-hover:bg-(--reports-summary-accent) tw:group-hover:text-white">
          <ArrowRight className="tw:size-4" />
        </span>
      </div>
      <div className="tw:relative tw:flex tw:flex-1 tw:flex-col tw:gap-1 tw:px-4 tw:pt-4 tw:pb-4 tw:sm:px-5">
        {card.loading ? (
          <Skeleton className="tw:h-9 tw:w-32 tw:max-w-full" />
        ) : card.error ? (
          <p className="tw:m-0 tw:text-base tw:font-medium tw:text-muted-foreground">Unavailable</p>
        ) : (
          <p className="tw:m-0 tw:text-[2rem] tw:leading-tight tw:font-bold tw:tracking-tight tw:tabular-nums tw:wrap-anywhere">{card.value}</p>
        )}
        <p className="tw:m-0 tw:text-[0.8125rem] tw:text-muted-foreground">{card.caption}</p>
      </div>
      <div className="tw:relative tw:flex tw:min-h-11 tw:items-center tw:border-t tw:border-[color-mix(in_srgb,var(--reports-summary-accent)_16%,transparent)] tw:bg-[color-mix(in_srgb,var(--reports-summary-accent)_6%,white)] tw:px-4 tw:py-2 tw:sm:px-5">
        {card.loading ? <Skeleton className="tw:h-5 tw:w-36" /> : card.error ? null : <Comparison current={card.current} previous={card.previous} comparable={comparable} />}
      </div>
      <button
        type="button"
        aria-label={`Open the ${card.report} report`}
        onClick={() => onOpen(card.key)}
        className="tw:absolute tw:inset-0 tw:cursor-pointer tw:rounded-[1.25rem] tw:outline-none tw:focus-visible:ring-2 tw:focus-visible:ring-ring tw:focus-visible:ring-inset"
      />
    </div>
  );
}

/**
 * Headline numbers for the selected range, grouped as Money, People and Points. Each card compares with the
 * previous period of the same length and opens its report through `onOpen`. The Collections card shows only with
 * `finance.reports.view`, the same rule as its report.
 */
export function ReportsSummaryPanel({ onOpen }: { onOpen: (reportKey: ReportKey) => void }) {
  const range = useReportRange();
  const previous = previousPeriod(range);
  const sales = useSalesFigures(range);
  const customers = useCustomerGrowthFigures(range);
  const collections = useCollectionsFigures(range);
  const commissions = useCommissionFigures(range);
  const membership = useMembershipFigures(range);
  const stayPoints = useStayPointsFigures(range);
  const promoPoints = usePromoPointsFigures(range);
  const salesBefore = useSalesFigures(previous);
  const customersBefore = useCustomerGrowthFigures(previous);
  const collectionsBefore = useCollectionsFigures(previous);
  const commissionsBefore = useCommissionFigures(previous);
  const membershipBefore = useMembershipFigures(previous);
  const stayPointsBefore = useStayPointsFigures(previous);
  const promoPointsBefore = usePromoPointsFigures(previous);
  const fmt = (value: number) => value.toLocaleString("en-PH");

  const groups: { title: string; cards: SummaryCard[] }[] = [
    {
      title: "Money",
      cards: [
        { key: "sales", report: "Sales", label: "Sales", caption: "Sales closed in this period", value: <Money value={sales.confirmedInPeriod} />, plain: formatPeso(sales.confirmedInPeriod), current: sales.confirmedInPeriod, previous: salesBefore.confirmedInPeriod, icon: TrendingUp, loading: sales.loading, error: sales.error },
        ...(collections.allowed
          ? [{ key: "collections" as const, report: "Collections", label: "Collections", caption: "Verified payments received", value: <Money value={collections.collected} />, plain: formatPeso(collections.collected), current: collections.collected, previous: collectionsBefore.collected, icon: Wallet, loading: collections.payments.isLoading, error: collections.payments.error }]
          : []),
        { key: "commissions", report: "Commissions", label: "Commissions", caption: "Commissions approved", value: <Money value={commissions.approvedInPeriod} />, plain: formatPeso(commissions.approvedInPeriod), current: commissions.approvedInPeriod, previous: commissionsBefore.approvedInPeriod, icon: BadgeCheck, loading: commissions.commissions.isLoading, error: commissions.commissions.error },
      ],
    },
    {
      title: "People",
      cards: [
        { key: "customers", report: "Customers", label: "New Customers", caption: "Customers added", value: fmt(customers.newCustomers), plain: fmt(customers.newCustomers), current: customers.newCustomers, previous: customersBefore.newCustomers, icon: UserPlus, loading: customers.customers.isLoading, error: customers.customers.error },
        { key: "membership", report: "Membership", label: "Memberships Activated", caption: "Memberships started", value: fmt(membership.activatedInPeriod), plain: fmt(membership.activatedInPeriod), current: membership.activatedInPeriod, previous: membershipBefore.activatedInPeriod, icon: UserCheck, loading: membership.memberships.isLoading, error: membership.memberships.error },
      ],
    },
    {
      title: "Points",
      cards: [
        { key: "stay-points", report: "Stay Points", label: "Stay Points Released", caption: "Points given to members", value: fmt(stayPoints.released), plain: fmt(stayPoints.released), current: stayPoints.released, previous: stayPointsBefore.released, icon: TrendingUp, loading: stayPoints.points.isLoading, error: stayPoints.points.error },
        { key: "promo-points", report: "Promo Points", label: "Promo Points Earned", caption: "Points earned from promos", value: fmt(promoPoints.earned), plain: fmt(promoPoints.earned), current: promoPoints.earned, previous: promoPointsBefore.earned, icon: Gift, loading: promoPoints.ledger.isLoading, error: promoPoints.ledger.error },
      ],
    },
  ];

  // The PDF carries the same figures and comparisons the cards show for this identity.
  const exportRows: SummaryRow[] = groups.flatMap((group) =>
    group.cards.map((card) => ({
      group: group.title,
      measure: card.label,
      value: card.error ? "Unavailable" : card.plain,
      comparison: card.error ? "No comparison available" : comparisonText(card.current, card.previous, previous.comparable),
    })),
  );
  const loading = groups.some((group) => group.cards.some((card) => card.loading));

  return (
    <ReportFrame range={range}>
      <div className="report-print__hide">
        <FilterBar>
          {range.dateFields}
          <ReportExport report="Reports Summary" fileName="reports-summary" columns={SUMMARY_COLUMNS} rows={exportRows} range={range} pdfOnly printable={false} disabled={loading} />
        </FilterBar>
      </div>
      {groups.map((group) => (
        <section key={group.title} aria-labelledby={`reports-summary-${group.title.toLowerCase()}`} className="tw:flex tw:flex-col tw:gap-3">
          <h2 id={`reports-summary-${group.title.toLowerCase()}`} className="tw:m-0 tw:text-sm tw:font-semibold tw:text-muted-foreground">{group.title}</h2>
          <div className="tw:grid tw:grid-cols-1 tw:gap-4 tw:sm:grid-cols-2 tw:lg:grid-cols-3">
            {group.cards.map((card) => (
              <SummaryStatCard key={card.key} card={card} comparable={previous.comparable} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ))}
    </ReportFrame>
  );
}
