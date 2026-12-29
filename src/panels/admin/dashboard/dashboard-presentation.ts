import { BadgeCheck, FileSignature, HandCoins, IdCard, ReceiptText, UserPlus, type LucideIcon } from "lucide-react";
import { compareKpi, previousPeriod } from "@/modules/reports/kpi-comparison";
import { isHexColor } from "@/modules/vip/tier-levels";
import type { DashboardActivityEntry } from "@/shared/components/dashboard/activity-list";
import type { DistributionRow } from "@/shared/components/dashboard/distribution-chart";
import type { DashboardKpiTrend } from "@/shared/components/dashboard/dashboard-kpi";
import type { DashboardTone } from "@/shared/components/dashboard/dashboard-layout";
import { formatDate } from "@/shared/lib/format-date";
import { type DashboardActivityItem, type DashboardActivityKind, type DashboardTierCode, type TierDistributionRow, type TierProduct } from "../dashboard-metrics";

/**
 * Each tier uses its own metal: warm saturated gold, cool neutral silver, and
 * deep copper-brown bronze. Labels and shares always accompany the color.
 */
export const TIER_COLORS: Record<string, string> = {
  G1: "var(--color-tier-gold)",
  S1: "var(--color-tier-silver)",
  B1: "var(--color-tier-bronze)",
};

/** Color of a managed tier level (its `colorKey`), using the same tier tokens. */
const TIER_LEVEL_COLORS: Record<string, string> = {
  gold: "var(--color-tier-gold)",
  silver: "var(--color-tier-silver)",
  bronze: "var(--color-tier-bronze)",
  neutral: "var(--color-muted-foreground)",
};

export function tierLevelColor(colorKey: string | undefined): string | undefined {
  if (!colorKey) return undefined;
  return isHexColor(colorKey) ? colorKey : TIER_LEVEL_COLORS[colorKey];
}

/** Extra tiers get a deterministic chart colour by position, from the brand series colours. */
const FALLBACK_TIER_COLORS = ["var(--color-brand-primary)", "var(--color-accent)", "var(--color-info)", "var(--color-dashboard-violet)"];

export function tierColor(code: DashboardTierCode): string {
  if (TIER_COLORS[code]) return TIER_COLORS[code];
  let hash = 0;
  for (const char of code) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return FALLBACK_TIER_COLORS[hash % FALLBACK_TIER_COLORS.length];
}

/** Chart colors from the brand tokens; every dashboard uses the same meaning for a color. */
export const SERIES_COLORS = {
  primary: "var(--color-brand-primary)",
  secondary: "var(--color-accent)",
  tertiary: "var(--color-info)",
} as const;

/** Legend rows, highest tier first as in the dashboard design. */
export function tierRows(rows: readonly TierDistributionRow[]): DistributionRow[] {
  return [...rows]
    .reverse()
    .map((row) => ({ key: row.code, label: `VIP ${row.label}`, count: row.count, color: tierLevelColor(row.colorKey) ?? tierColor(row.code) }));
}

const ACTIVITY_PRESENTATION: Record<DashboardActivityKind, { icon: LucideIcon; tone: DashboardTone; noun: string }> = {
  customer: { icon: UserPlus, tone: "brand", noun: "Customer" },
  contract: { icon: FileSignature, tone: "accent", noun: "Contract" },
  sale: { icon: BadgeCheck, tone: "brand", noun: "Sale" },
  payment: { icon: ReceiptText, tone: "info", noun: "Payment" },
  membership: { icon: IdCard, tone: "violet", noun: "Membership" },
  commission: { icon: HandCoins, tone: "accent", noun: "Commission" },
};

function tierName(code: string | undefined, products: ReadonlyArray<TierProduct> | undefined) {
  const product = products?.find((item) => item.code === code);
  return product ? `VIP ${product.tier}` : null;
}

/** Builds each row's sentence from the record reference and tier only; no customer details. */
export function toActivityEntries(items: readonly DashboardActivityItem[], products?: ReadonlyArray<TierProduct>): DashboardActivityEntry[] {
  return items.map((item) => {
    const { icon, tone, noun } = ACTIVITY_PRESENTATION[item.kind];
    const tier = tierName(item.productCode, products);
    return {
      id: item.id,
      label: item.label,
      description: `${[noun, item.reference].filter(Boolean).join(" ")}${tier ? ` for ${tier}` : ""}.`,
      timestamp: item.timestamp,
      icon,
      tone,
    };
  });
}

/** Labels a period KPI with the selected range, or says the range is invalid. */
export function periodScope(range: { label: string; valid: boolean }) {
  return range.valid ? range.label : "Invalid date range";
}

export const CURRENT_SCOPE = "Current";

/**
 * Comparison of a period KPI with the immediately preceding period of equal
 * length (doc 11 section 32). `measure` must be the same centralized
 * calculation used for the KPI value.
 */
export function periodTrend(
  range: { from: string; to: string; valid: boolean },
  measure: (from: string, to: string) => number,
): DashboardKpiTrend | undefined {
  if (!range.valid) return undefined;
  const previous = previousPeriod(range.from, range.to);
  if (!previous) return undefined;
  return {
    result: compareKpi(measure(range.from, range.to), measure(previous.from, previous.to)),
    previousLabel: `${formatDate(previous.from)} to ${formatDate(previous.to)}`,
  };
}
