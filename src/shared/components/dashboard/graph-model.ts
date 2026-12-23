import { formatPeso } from "@/shared/lib/money";
import { compactPeso } from "./chart-model";

export type GraphCategory = { key: string; label: string; /** Slice colour in the pie view. */ color?: string };
export type GraphSeries = { key: string; label: string; color: string; values: readonly number[] };

/** One shape for every view. `values` align with `categories`; money is integer centavos. */
export type GraphData = {
  format: "money" | "count";
  /** Heading of the category column, for example "Team" or "Month". */
  categoryLabel: string;
  categories: readonly GraphCategory[];
  series: readonly GraphSeries[];
  /** Write each amount above its bar. */
  showValues?: boolean;
};

export type GraphType = "bar" | "line" | "pie" | "table";

/** The numbers one graph shows in each view. The table lists the bar view's numbers. */
export type GraphViews = {
  data: GraphData;
  /** By month, where the bar view compares something else. */
  line?: GraphData;
  /** Shares of one figure, one slice per category. */
  pie?: GraphData;
  description?: string;
  /** Replaces the description while that view is shown. */
  notes?: Partial<Record<"line" | "pie", string>>;
};

export function viewOf(views: GraphViews, type: GraphType): { data: GraphData; description: string | undefined } {
  const key = type === "line" || type === "pie" ? type : null;
  return { data: (key && views[key]) || views.data, description: (key && views.notes?.[key]) || views.description };
}

export const hasValues = (data: GraphData) => data.categories.length > 0 && data.series.some((series) => series.values.some((value) => value !== 0));

const SERIES_SLOTS = 8;

/** Colour of the nth series. Never cycled: past the validated set everything is neutral. */
export function graphColor(index: number): string {
  return index < SERIES_SLOTS ? `var(--graph-series-${index + 1})` : "var(--color-text-muted)";
}

export function formatValue(value: number, format: GraphData["format"]): string {
  return format === "money" ? formatPeso(value) : value.toLocaleString("en-PH");
}

/** The amount written on a bar: whole pesos drop ".00"; centavos still show when there are any. */
export function formatBar(value: number, format: GraphData["format"]): string {
  return formatValue(value, format).replace(/\.00$/, "");
}

export function formatAxis(value: number, format: GraphData["format"]): string {
  return format === "money" ? compactPeso(value) : value.toLocaleString("en-PH");
}

/** "Team Alpha: Closed Deal TCP ₱1.00, Collections ₱2.00" */
export function describeCategory(data: GraphData, index: number): string {
  const values = data.series.map((series) => `${series.label} ${formatValue(series.values[index] ?? 0, data.format)}`);
  return `${data.categories[index].label}: ${values.join(", ")}`;
}

/** "2026-01" to "2026-03" inclusive, from two dates. */
export function monthKeys(from: string, to: string): string[] {
  const keys: string[] = [];
  let [year, month] = from.split("-").map(Number);
  for (let key = from.slice(0, 7); key <= to.slice(0, 7); key = `${year}-${String(month).padStart(2, "0")}`) {
    keys.push(key);
    [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
  }
  return keys;
}

/** "2026-01" as "Jan 2026". */
export function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-PH", { month: "short", year: "numeric", timeZone: "UTC" });
}

const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);

/**
 * Colours a list of series (lines or stacks). Past the validated set the
 * smallest ones are added into one neutral "Other" series.
 */
export function colorSeries(series: readonly Omit<GraphSeries, "color">[], otherLabel = "Other"): GraphSeries[] {
  if (series.length <= SERIES_SLOTS) return series.map((item, index) => ({ ...item, color: graphColor(index) }));
  const ranked = [...series].sort((a, b) => total(b.values) - total(a.values));
  const rest = ranked.slice(SERIES_SLOTS - 1);
  return [
    ...colorSeries(ranked.slice(0, SERIES_SLOTS - 1)),
    { key: "other", label: otherLabel, color: graphColor(SERIES_SLOTS), values: rest[0].values.map((_, index) => total(rest.map((item) => item.values[index] ?? 0))) },
  ];
}

/** The same for the slices of a one-series pie. */
export function pieData(format: GraphData["format"], categoryLabel: string, seriesLabel: string, slices: readonly { key: string; label: string; value: number }[], otherLabel = "Other"): GraphData {
  const folded = colorSeries(slices.map((slice) => ({ key: slice.key, label: slice.label, values: [slice.value] })), otherLabel);
  return {
    format,
    categoryLabel,
    categories: folded.map(({ key, label, color }) => ({ key, label, color })),
    series: [{ key: "value", label: seriesLabel, color: graphColor(0), values: folded.map((item) => item.values[0]) }],
  };
}

/** One graph as it goes into a PDF: the numbers on screen and the view the person chose. */
export type PrintGraph = { id: string; title: string; description?: string; type: GraphType; data: GraphData; stacked?: boolean };
