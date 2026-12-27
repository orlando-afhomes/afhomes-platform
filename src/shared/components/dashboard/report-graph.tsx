"use client";

import { useContext, useRef, useState, type KeyboardEvent } from "react";
import { ImageDown, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import { BarGraph } from "./bar-graph";
import { DashboardCard, DashboardEmptyState, DashboardError } from "./dashboard-layout";
import { GraphImageContext, graphImage } from "./graph-image";
import { hasValues, viewOf, type GraphType, type GraphViews } from "./graph-model";
import { GraphTable } from "./graph-table";
import { LineGraph } from "./line-graph";
import { PieGraph } from "./pie-graph";

const TYPE_LABEL: Record<GraphType, string> = { bar: "Bar", line: "Line", pie: "Pie", table: "Table" };

function TypeSwitch({ label, types, value, onChange }: { label: string; types: readonly GraphType[]; value: GraphType; onChange: (type: GraphType) => void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + types.length) % types.length;
    onChange(types[next]);
    buttons.current[next]?.focus();
  };
  return (
    // Managed: the card header must not fold these into its "..." menu.
    <div role="radiogroup" aria-label={label} data-actions-managed className="tw:inline-flex tw:rounded-xl tw:border tw:border-border tw:bg-muted/60 tw:p-1">
      {types.map((type, index) => (
        <button
          key={type}
          ref={(element) => {
            buttons.current[index] = element;
          }}
          type="button"
          role="radio"
          aria-checked={type === value}
          tabIndex={type === value ? 0 : -1}
          onClick={() => onChange(type)}
          onKeyDown={(event) => move(event, index)}
          className={cn(
            "tw:min-h-9 tw:rounded-lg tw:px-3 tw:text-sm tw:font-medium tw:focus-visible:ring-3 tw:focus-visible:ring-ring/50 tw:focus-visible:outline-none tw:sm:min-h-8",
            type === value ? "tw:bg-primary tw:text-primary-foreground" : "tw:text-muted-foreground tw:hover:text-foreground",
          )}
        >
          {TYPE_LABEL[type]}
        </button>
      ))}
    </div>
  );
}

const VIEWS = ["bar", "line", "pie", "table"] as const;

/**
 * One graph card with Bar, Line, Pie and Table views. Pass `type` to control the
 * view (to remember it).
 */
export function ReportGraph({
  title,
  description,
  help,
  icon,
  data,
  line,
  pie,
  notes,
  first = "bar",
  type,
  onTypeChange,
  stacked = false,
  height = 280,
  loading,
  error,
  lineState,
  emptyText,
}: GraphViews & {
  title: string;
  help?: string;
  icon?: LucideIcon;
  /** View shown until the viewer chooses one. */
  first?: Exclude<GraphType, "table">;
  type?: GraphType;
  onTypeChange?: (type: GraphType) => void;
  stacked?: boolean;
  height?: number;
  loading: boolean;
  error: unknown;
  /** When the line comes from a different request than the other views. */
  lineState?: { loading: boolean; error: unknown };
  emptyText: string;
}) {
  const [chosen, setChosen] = useState<GraphType>(first);
  const view = type ?? chosen;
  const views = { data, line, pie, description, notes };
  const shown = viewOf(views, view);
  const state = view === "line" && lineState ? lineState : { loading, error };
  const oneMonth = view === "line" && shown.data.categories.length === 1;
  const empty = !hasValues(shown.data);
  const ready = !state.loading && !state.error && !empty && !oneMonth;
  // The buttons stay while any view has something, so an empty view can be left.
  const switchable = !loading && !error && [data, line, pie].some((item) => item && hasValues(item));

  const recordImage = useContext(GraphImageContext);
  const plot = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const download = async () => {
    const svg = plot.current?.querySelector("svg");
    if (!svg || !recordImage) return;
    setSaving(true);
    try {
      await recordImage({ report: title, rowCount: shown.data.categories.length });
      const url = URL.createObjectURL(await graphImage(svg, title, shown.description ?? "", shown.data, view));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The image could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const change = (next: GraphType) => {
    setChosen(next);
    onTypeChange?.(next);
  };

  return (
    <DashboardCard
      title={title}
      description={shown.description}
      help={help}
      icon={icon}
      actions={switchable ? (
        <div data-actions-managed className="report-print__hide tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          <TypeSwitch label={`${title} view`} types={VIEWS} value={view} onChange={change} />
          {recordImage && ready && view !== "table" ? (
            <Button type="button" variant="outline" size="icon" aria-label={`Download image of ${title}`} title="Download image" disabled={saving} onClick={() => void download()}>
              <ImageDown aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ) : undefined}
    >
      {state.loading ? (
        <Skeleton className="tw:h-72 tw:w-full" />
      ) : state.error ? (
        <DashboardError error={state.error} fallback="Could not load the graph." />
      ) : oneMonth && !empty ? (
        <DashboardEmptyState className="tw:min-h-64">Choose more months to see a line.</DashboardEmptyState>
      ) : empty ? (
        <DashboardEmptyState className="tw:min-h-64">{emptyText}</DashboardEmptyState>
      ) : view === "table" ? (
        <GraphTable title={title} data={shown.data} />
      ) : (
        <div ref={plot} className="tw:min-w-0">
          {view !== "pie" && shown.data.series.length > 1 ? (
            <ul aria-label={`${title} legend`} className="tw:m-0 tw:mb-3 tw:flex tw:list-none tw:flex-wrap tw:gap-x-4 tw:gap-y-1 tw:p-0 tw:text-sm">
              {shown.data.series.map((series) => (
                <li key={series.key} className="tw:flex tw:items-center tw:gap-2">
                  <span aria-hidden="true" className="tw:size-3 tw:rounded-full" style={{ backgroundColor: series.color }} />
                  {series.label}
                </li>
              ))}
            </ul>
          ) : null}
          {view === "bar" ? (
            <BarGraph data={shown.data} height={height} stacked={stacked} />
          ) : view === "line" ? (
            <LineGraph data={shown.data} height={height} />
          ) : (
            <PieGraph title={title} data={shown.data} height={height} />
          )}
          <div className="tw:sr-only">
            <GraphTable title={title} data={shown.data} />
          </div>
        </div>
      )}
    </DashboardCard>
  );
}
