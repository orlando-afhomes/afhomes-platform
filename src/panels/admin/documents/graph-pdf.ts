import { arc, pie } from "d3-shape";
import { rgb, type PDFPage, type RGB } from "pdf-lib";
import { formatShare } from "@/shared/components/dashboard/chart-model";
import { formatAxis, formatBar, formatValue, graphColor, type PrintGraph } from "@/shared/components/dashboard/graph-model";
import { valueScale } from "@/shared/components/dashboard/graph-scale";

type Writer = {
  width: (text: string, size: number) => number;
  wrap: (text: string, maxWidth: number, size: number) => string[];
  draw: (page: PDFPage, text: string, x: number, y: number, size: number, color?: RGB) => void;
};

/** The --graph-series-* tokens of src/theme/tokens.css; a PDF cannot read CSS variables. */
const SERIES = ["#1f7a55", "#c98a12", "#2f6fb8", "#b5476b", "#6d4fc2", "#c25a1e", "#1c8ca8", "#7a7f2a"];
const hex = (value: string) => rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255);
const colorOf = (token: string) => hex(SERIES[Number(/--graph-series-(\d)/.exec(token)?.[1]) - 1] ?? "#64737f");

const grid = rgb(0.87, 0.86, 0.83);
const muted = rgb(64 / 255, 80 / 255, 95 / 255);
const margin = 36;
const PLOT = 190;
const AXIS = 56;
const SIZE = 8;
const AMOUNT = 7;
/** Narrower than this, a shortened name says nothing. */
const MIN_LABEL = 36;

/** Shortens a label to the space it has. */
function fit(writer: Writer, text: string, space: number): string {
  if (writer.width(text, SIZE) <= space) return text;
  let cut = text;
  while (cut.length > 1 && writer.width(`${cut}…`, SIZE) > space) cut = cut.slice(0, -1);
  return `${cut}…`;
}

/**
 * Which categories get an axis label. Every one while names have room (shortened if needed);
 * otherwise evenly spaced full labels with the first and the last, so none overlap.
 */
function axisLabels(writer: Writer, labels: readonly string[], band: number): Set<number> {
  const widest = Math.max(0, ...labels.map((label) => writer.width(label, SIZE)));
  if (widest <= band - 2 || band >= MIN_LABEL) return new Set(labels.keys());
  const step = Math.ceil((widest + 4) / band);
  const last = labels.length - 1;
  return new Set([...labels.keys()].filter((index) => index === last || (index % step === 0 && last - index >= step)));
}

/** Draws each graph with its exact numbers underneath, on pages of their own after the records. */
export function drawGraphPages(input: {
  graphs: readonly PrintGraph[];
  addPage: () => PDFPage;
  regular: Writer;
  bold: Writer;
}) {
  const { regular, bold } = input;
  let page!: PDFPage;
  let width = 0;
  let y = 0;
  const newPage = () => {
    page = input.addPage();
    width = page.getWidth();
    y = page.getHeight() - margin - 6;
  };
  const room = (needed: number) => {
    if (y - needed < margin) newPage();
  };
  const paragraph = (writer: Writer, text: string, size: number, color?: RGB) => {
    for (const row of writer.wrap(text, width - margin * 2, size)) {
      room(size + 4);
      writer.draw(page, row, margin, y - size, size, color);
      y -= size + 4;
    }
  };

  newPage();
  for (const graph of input.graphs) {
    const { data, type } = graph;
    // Keep a heading, its legend and its plot together.
    room(type === "table" ? 80 : PLOT + 90);
    paragraph(bold, graph.title, 12);
    if (graph.description) paragraph(regular, graph.description, SIZE, muted);
    y -= 4;

    if (type === "pie") {
      const slices = data.categories
        .map((category, index) => ({ ...category, value: data.series[0].values[index] ?? 0 }))
        .filter((slice) => slice.value > 0)
        .map((slice, index) => ({ ...slice, color: slice.color ?? graphColor(index) }));
      const total = slices.reduce((sum, slice) => sum + slice.value, 0);
      if (!total) paragraph(regular, "Nothing above zero to divide into shares.", SIZE, muted);
      else {
        const radius = PLOT / 2 - 10;
        const shape = arc<{ startAngle: number; endAngle: number }>().innerRadius(radius * 0.6).outerRadius(radius);
        const centre = { x: margin + radius, y: y - radius };
        const arcs = pie<(typeof slices)[number]>().value((slice) => slice.value).sort(null)(slices);
        for (const item of arcs) page.drawSvgPath(shape(item)!, { ...centre, color: colorOf(item.data.color), borderColor: rgb(1, 1, 1), borderWidth: 1 });
        let legendY = y - 14;
        const x = margin + radius * 2 + 24;
        for (const slice of slices) {
          page.drawRectangle({ x, y: legendY - 1, width: 8, height: 8, color: colorOf(slice.color) });
          const text = `${slice.label}: ${formatValue(slice.value, data.format)} (${formatShare(slice.value, total)})`;
          regular.draw(page, fit(regular, text, width - margin - x - 14), x + 14, legendY, SIZE);
          legendY -= 13;
        }
        y -= Math.max(radius * 2, y - legendY) + 12;
      }
    } else if (type !== "table") {
      let x = margin;
      for (const series of data.series) {
        const space = 14 + regular.width(series.label, SIZE) + 12;
        if (x + space > width - margin) {
          x = margin;
          y -= 13;
        }
        page.drawRectangle({ x, y: y - 9, width: 8, height: 8, color: colorOf(series.color) });
        regular.draw(page, series.label, x + 12, y - 8, SIZE);
        x += space;
      }
      y -= 18;
      room(PLOT);

      const count = data.categories.length;
      // Stack positive values upward from zero and negative ones downward.
      const spans = data.series.map((series, s) =>
        data.categories.map((_, index): [number, number] => {
          const value = series.values[index] ?? 0;
          if (type === "line" || !graph.stacked) return [0, value];
          const before = data.series.slice(0, s).reduce((sum, other) => {
            const previous = other.values[index] ?? 0;
            return Math.sign(previous) === Math.sign(value) ? sum + previous : sum;
          }, 0);
          return [before, before + value];
        }),
      );
      const { y: scale, ticks } = valueScale(data, spans.flat(2), PLOT);
      // The screen scale grows downward; a PDF page grows upward.
      const top = y;
      const at = (value: number) => top - scale(value);
      const left = margin + AXIS;
      const band = (width - margin - left) / Math.max(1, count);
      for (const tick of ticks) {
        page.drawLine({ start: { x: left, y: at(tick) }, end: { x: width - margin, y: at(tick) }, color: grid, thickness: tick === 0 ? 0.9 : 0.4 });
        const label = formatAxis(tick, data.format);
        regular.draw(page, label, left - 6 - regular.width(label, SIZE), at(tick) - 3, SIZE, muted);
      }
      data.series.forEach((series, s) => {
        const color = colorOf(series.color);
        if (type === "line") {
          series.values.forEach((value, index) => {
            const point = { x: left + band * (index + 0.5), y: at(value) };
            if (index > 0) page.drawLine({ start: { x: left + band * (index - 0.5), y: at(series.values[index - 1]) }, end: point, color, thickness: 1.6 });
            page.drawCircle({ ...point, size: 2.4, color });
          });
          return;
        }
        const bars = graph.stacked ? 1 : data.series.length;
        const written = Boolean(data.showValues) && !graph.stacked;
        const thickness = written ? Math.min(52, (band * 0.85) / bars) : Math.min(30, (band * 0.7) / bars);
        spans[s].forEach(([from, to], index) => {
          const offset = graph.stacked ? 0 : (s - (bars - 1) / 2) * thickness;
          const height = Math.abs(at(to) - at(from));
          const value = series.values[index] ?? 0;
          if (written && value !== 0) {
            // The full amount when it fits over its bar, else shortened; the table below keeps every exact figure.
            const text = [formatBar(value, data.format), formatAxis(value, data.format)].find((option) => regular.width(option, AMOUNT) <= thickness - 1);
            if (text) regular.draw(page, text, left + band * (index + 0.5) + offset - regular.width(text, AMOUNT) / 2, value > 0 ? at(value) + 2 : at(value) - AMOUNT - 1, AMOUNT);
          }
          if (height > 0) page.drawRectangle({ x: left + band * (index + 0.5) + offset - thickness / 2, y: Math.min(at(from), at(to)), width: Math.max(0.5, thickness - 1), height, color });
        });
      });
      const labelled = axisLabels(regular, data.categories.map((category) => category.label), band);
      data.categories.forEach((category, index) => {
        if (!labelled.has(index)) return;
        const label = band >= MIN_LABEL ? fit(regular, category.label, band - 2) : category.label;
        regular.draw(page, label, left + band * (index + 0.5) - regular.width(label, SIZE) / 2, top - PLOT + 14, SIZE, muted);
      });
      y = top - PLOT;
    }

    // The exact numbers behind the picture.
    const columns = data.series.length + 1;
    const perBand = Math.max(1, Math.floor((width - margin * 2 - 140) / 80));
    for (let start = 0; start < columns - 1; start += perBand) {
      const shown = data.series.slice(start, start + perBand);
      const cell = (width - margin * 2 - 140) / shown.length;
      const row = (writer: Writer, first: string, values: readonly string[]) => {
        room(13);
        writer.draw(page, fit(writer, first, 134), margin, y - SIZE, SIZE);
        values.forEach((value, index) => {
          const text = fit(writer, value, cell - 4);
          writer.draw(page, text, margin + 140 + cell * (index + 1) - writer.width(text, SIZE), y - SIZE, SIZE);
        });
        y -= 13;
        page.drawLine({ start: { x: margin, y: y + 1 }, end: { x: width - margin, y: y + 1 }, color: grid, thickness: 0.3 });
      };
      room(26);
      row(bold, data.categoryLabel, shown.map((series) => series.label));
      data.categories.forEach((category, index) => row(regular, category.label, shown.map((series) => formatValue(series.values[index] ?? 0, data.format))));
      y -= 4;
    }
    y -= 14;
  }
}
