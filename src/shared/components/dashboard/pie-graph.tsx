"use client";

import { useState } from "react";
import { arc, pie } from "d3-shape";
import { formatShare } from "./chart-model";
import { DashboardEmptyState } from "./dashboard-layout";
import { formatValue, graphColor, type GraphData } from "./graph-model";

/**
 * Donut of the first series, one slice per category. Only positive amounts are
 * a share of a whole; the table view still lists every value.
 */
export function PieGraph({ title, data, height }: { title: string; data: GraphData; height: number }) {
  const [active, setActive] = useState<string | null>(null);
  const series = data.series[0];
  const slices = data.categories
    .map((category, index) => ({ ...category, value: series.values[index] ?? 0 }))
    .filter((slice) => slice.value > 0)
    .map((slice, index) => ({ ...slice, color: slice.color ?? graphColor(index) }));
  if (slices.length === 0) return <DashboardEmptyState>Nothing above zero to divide into shares. See the table.</DashboardEmptyState>;

  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = height / 2;
  const shape = arc<{ startAngle: number; endAngle: number }>()
    .innerRadius(radius * 0.6)
    .outerRadius(radius - 2);
  const arcs = pie<(typeof slices)[number]>()
    .value((slice) => slice.value)
    .sort(null)(slices);

  return (
    <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-center tw:gap-6">
      <svg width={height} height={height} viewBox={`${-radius} ${-radius} ${height} ${height}`} aria-hidden="true" className="tw:max-w-full tw:motion-safe:animate-in tw:motion-safe:fade-in tw:motion-safe:duration-500">
        {arcs.map((item) => (
          <path
            key={item.data.key}
            data-mark="slice"
            d={shape(item) ?? ""}
            fill={item.data.color}
            stroke="var(--color-bg-surface-raised)"
            strokeWidth={2}
            opacity={active === null || active === item.data.key ? 1 : 0.45}
            onPointerEnter={() => setActive(item.data.key)}
            onPointerLeave={() => setActive(null)}
          />
        ))}
      </svg>
      {/* The legend carries every value and share, so no slice needs hovering. */}
      <ul aria-label={`${title} legend`} className="tw:m-0 tw:min-w-56 tw:flex-1 tw:list-none tw:p-0">
        {slices.map((slice) => (
          <li
            key={slice.key}
            className="tw:flex tw:items-center tw:gap-3 tw:border-b tw:border-border tw:py-2 tw:text-sm tw:last:border-b-0"
            onPointerEnter={() => setActive(slice.key)}
            onPointerLeave={() => setActive(null)}
          >
            <span aria-hidden="true" className="tw:size-3 tw:shrink-0 tw:rounded-full" style={{ backgroundColor: slice.color }} />
            <span className="tw:min-w-0 tw:flex-1 tw:truncate">{slice.label}</span>
            <span className="tw:font-semibold tw:tabular-nums">{formatValue(slice.value, data.format)}</span>
            <span className="tw:w-12 tw:text-right tw:text-muted-foreground tw:tabular-nums">{formatShare(slice.value, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
