import { scaleLinear } from "d3-scale";
import type { GraphData } from "./graph-model";

export const MARGIN = { top: 12, right: 12, bottom: 28, left: 64 };

/** Value axis that always includes zero; counts only get whole-number ticks. Shared by the screen and the PDF. */
export function valueScale(data: GraphData, values: readonly number[], height: number) {
  const scale = scaleLinear()
    .domain([Math.min(0, ...values), Math.max(1, ...values)])
    .nice(4)
    .range([height - MARGIN.bottom, MARGIN.top]);
  const ticks = scale.ticks(4).filter((tick) => data.format === "money" || Number.isInteger(tick));
  return { y: scale, ticks };
}
