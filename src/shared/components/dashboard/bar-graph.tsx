import { stack, stackOffsetDiverging } from "d3-shape";
import { GraphPlot } from "./graph-plot";
import { MARGIN, valueScale } from "./graph-scale";
import { formatBar, type GraphData } from "./graph-model";

const MAX_BAR = 40;

/** Bars side by side per category, or stacked into one bar (for parts of a total). */
export function BarGraph({ data, height, stacked }: { data: GraphData; height: number; stacked: boolean }) {
  const rows = data.categories.map((_, index) => Object.fromEntries(data.series.map((series) => [series.key, series.values[index] ?? 0])));
  const layers = stacked ? stack<Record<string, number>>().keys(data.series.map((series) => series.key)).offset(stackOffsetDiverging)(rows) : null;
  // One [from, to] pair per series and category.
  const spans = data.series.map((series, s) =>
    data.categories.map((_, index): [number, number] => (layers ? [layers[s][index][0], layers[s][index][1]] : [0, series.values[index] ?? 0])),
  );
  const { y, ticks } = valueScale(data, spans.flat(2), height);

  const bars = stacked ? 1 : data.series.length;
  // Written amounts need side-by-side bars spaced at least one amount apart.
  const written = Boolean(data.showValues) && !stacked;
  const slot = written ? Math.max(0, ...data.series.flatMap((series) => series.values.map((value) => formatBar(value, data.format).length))) * 6.5 + 6 : 0;

  return (
    <GraphPlot data={data} height={height} ticks={ticks} y={y} minBand={(bars * slot) / 0.85}>
      {(_, band, active) => {
        const group = band * 0.7;
        const thickness = Math.min(MAX_BAR, group / Math.max(1, bars) - (stacked ? 0 : 2));
        const spacing = Math.max(thickness + 2, slot);
        // A zero value draws no bar, so it takes no room: the bars that show stay centred over their name.
        const shown = data.categories.map((_, index) => data.series.flatMap((series, s) => ((series.values[index] ?? 0) === 0 ? [] : [s])));
        const centre = (s: number, index: number) => MARGIN.left + band * (index + 0.5) + (stacked ? 0 : (Math.max(0, shown[index].indexOf(s)) - (shown[index].length - 1) / 2) * spacing);
        const rects = data.series.map((series, s) =>
          spans[s].map(([from, to], index) => {
            return (
              <rect
                key={`${series.key}-${data.categories[index].key}`}
                data-mark="bar"
                data-value={series.values[index] ?? 0}
                aria-hidden="true"
                x={centre(s, index) - thickness / 2}
                y={Math.min(y(from), y(to))}
                width={Math.max(1, thickness)}
                height={Math.abs(y(from) - y(to))}
                rx={stacked ? 0 : 3}
                fill={series.color}
                stroke={stacked ? "var(--color-bg-surface-raised)" : undefined}
                opacity={active === null || active === index ? 1 : 0.45}
              />
            );
          }),
        );
        // Amounts are drawn after every bar, so none is covered.
        const amounts = written ? data.series.flatMap((series, s) => series.values.map((value, index) => (value === 0 ? null : (
          <text key={`${series.key}-${data.categories[index].key}`} data-mark="amount" aria-hidden="true" x={centre(s, index)} y={value > 0 ? y(value) - 4 : y(value) + 12} textAnchor="middle" className="tw:fill-foreground tw:text-[11px] tw:tabular-nums">
            {formatBar(value, data.format)}
          </text>
        )))) : null;
        return <>{rects}{amounts}</>;
      }}
    </GraphPlot>
  );
}
