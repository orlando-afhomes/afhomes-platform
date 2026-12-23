import { line, curveMonotoneX } from "d3-shape";
import { GraphPlot } from "./graph-plot";
import { MARGIN, valueScale } from "./graph-scale";
import type { GraphData } from "./graph-model";

/** One line per series across the categories (normally months). */
export function LineGraph({ data, height }: { data: GraphData; height: number }) {
  const { y, ticks } = valueScale(data, data.series.flatMap((series) => series.values), height);

  return (
    <GraphPlot data={data} height={height} ticks={ticks} y={y} startAtEnd>
      {(_, band, active) => {
        const x = (index: number) => MARGIN.left + band * (index + 0.5);
        const path = line<number>()
          .x((_value, index) => x(index))
          .y((value) => y(value))
          .curve(curveMonotoneX);
        return data.series.map((series) => (
          <g key={series.key} aria-hidden="true">
            <path data-mark="line" d={path([...series.values]) ?? ""} fill="none" stroke={series.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {series.values.map((value, index) => (
              <circle
                key={data.categories[index].key}
                cx={x(index)}
                cy={y(value)}
                r={active === index ? 6 : 4}
                fill={series.color}
                stroke="var(--color-bg-surface-raised)"
                strokeWidth={2}
              />
            ))}
          </g>
        ));
      }}
    </GraphPlot>
  );
}
