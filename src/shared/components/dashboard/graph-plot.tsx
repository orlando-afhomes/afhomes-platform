"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MARGIN } from "./graph-scale";
import { formatAxis, formatValue, describeCategory, type GraphData } from "./graph-model";

/** Width used before the element is measured (and where ResizeObserver does not exist). */
const DEFAULT_WIDTH = 640;
/** Below this width per category the plot scrolls sideways instead of squeezing. */
const MIN_BAND = 56;
/** "Jan 2026" is written on two lines, so twelve months stay readable in a narrow card. */
const MONTH_YEAR = /^([A-Z][a-z]{2,3}) (\d{4})$/;
const MONTH_BAND = 36;
const YEAR_ROW = 14;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/**
 * Frame shared by the bar and line views: value grid, category labels, one
 * focusable column per category and its tooltip. Children draw the marks.
 */
export function GraphPlot({
  data,
  height,
  ticks,
  y,
  minBand = 0,
  startAtEnd = false,
  children,
}: {
  data: GraphData;
  height: number;
  ticks: readonly number[];
  y: (value: number) => number;
  /** Room one category needs, for views that write on their marks. */
  minBand?: number;
  /** Opens scrolled to the last category, for months where the latest matters most. */
  startAtEnd?: boolean;
  children: (width: number, band: number, active: number | null) => ReactNode;
}) {
  const { ref, width: measured } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const count = data.categories.length;
  const months = data.categories.map((category) => MONTH_YEAR.exec(category.label));
  const dated = count > 0 && months.every(Boolean);
  const width = Math.max(measured, MARGIN.left + MARGIN.right + count * Math.max(dated ? MONTH_BAND : MIN_BAND, minBand));
  const band = (width - MARGIN.left - MARGIN.right) / Math.max(1, count);
  const tipLeft = active === null ? 0 : MARGIN.left + band * (active + 0.5);
  const fit = Math.floor(band / 7);
  useEffect(() => {
    if (startAtEnd && ref.current) ref.current.scrollLeft = ref.current.scrollWidth;
  }, [ref, startAtEnd, width, count]);

  return (
    <div ref={ref} data-slot="graph-scroll" className="tw:min-w-0 tw:overflow-x-auto">
      <div className="tw:relative" style={{ width }} onPointerLeave={() => setActive(null)}>
        <svg width={width} height={dated ? height + YEAR_ROW : height} className="tw:block tw:motion-safe:animate-in tw:motion-safe:fade-in tw:motion-safe:duration-500">
          {ticks.map((tick) => (
            <g key={tick} aria-hidden="true">
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke="var(--color-border-default)" strokeDasharray={tick === 0 ? undefined : "4 4"} />
              <text x={MARGIN.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="tw:fill-muted-foreground tw:text-xs tw:tabular-nums">
                {formatAxis(tick, data.format)}
              </text>
            </g>
          ))}
          {children(width, band, active)}
          {data.categories.map((category, index) => (
            <g key={category.key}>
              <text aria-hidden="true" x={MARGIN.left + band * (index + 0.5)} y={height - 8} textAnchor="middle" className="tw:fill-muted-foreground tw:text-xs">
                {dated ? (
                  <>
                    <tspan>{months[index]![1]}</tspan>
                    <tspan x={MARGIN.left + band * (index + 0.5)} dy={YEAR_ROW}>{months[index]![2]}</tspan>
                  </>
                ) : category.label.length > fit ? `${category.label.slice(0, Math.max(1, fit - 1))}…` : category.label}
              </text>
              <rect
                role="img"
                aria-label={describeCategory(data, index)}
                tabIndex={0}
                x={MARGIN.left + band * index}
                y={MARGIN.top}
                width={band}
                height={height - MARGIN.top - MARGIN.bottom}
                fill="transparent"
                className="tw:outline-none tw:focus-visible:stroke-ring"
                strokeWidth={2}
                onPointerEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
              />
            </g>
          ))}
        </svg>
        {active !== null && data.categories[active] ? (
          <div
            data-slot="graph-tooltip"
            aria-hidden="true"
            className="tw:pointer-events-none tw:absolute tw:top-2 tw:z-10 tw:rounded-lg tw:border tw:border-border tw:bg-popover tw:px-3 tw:py-2 tw:text-xs tw:whitespace-nowrap tw:shadow-(--shadow-raised)"
            style={{ left: tipLeft, transform: `translateX(-${(tipLeft / width) * 100}%)` }}
          >
            <p className="tw:m-0 tw:text-muted-foreground">{data.categories[active].label}</p>
            {data.series.map((series) => (
              <p key={series.key} className="tw:m-0 tw:flex tw:items-center tw:gap-2 tw:tabular-nums">
                <span className="tw:size-2 tw:rounded-full" style={{ backgroundColor: series.color }} />
                {series.label}
                <span className="tw:ml-auto tw:pl-3 tw:font-semibold">{formatValue(series.values[active] ?? 0, data.format)}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
