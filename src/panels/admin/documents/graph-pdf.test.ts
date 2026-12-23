import { describe, expect, it } from "vitest";
import type { PDFPage } from "pdf-lib";
import type { PrintGraph } from "@/shared/components/dashboard/graph-model";
import { drawGraphPages } from "./graph-pdf";

/** Records what is written, with a fixed character width, so labels and values can be checked. */
function draw(graphs: PrintGraph[]) {
  const texts: { text: string; x: number; y: number; end: number; page: number }[] = [];
  let bars = 0;
  let pages = 0;
  const page = () => {
    pages += 1;
    return { number: pages, getWidth: () => 595, getHeight: () => 842, drawLine: () => {}, drawCircle: () => {}, drawSvgPath: () => {}, drawRectangle: () => { bars += 1; } } as unknown as PDFPage;
  };
  const width = (text: string, size: number) => text.length * size * 0.5;
  const writer = { width, wrap: (text: string) => [text], draw: (target: PDFPage, text: string, x: number, y: number, size: number) => { texts.push({ text, x, y, end: x + width(text, size), page: (target as unknown as { number: number }).number }); } };
  drawGraphPages({ graphs, addPage: page, regular: writer, bold: writer });
  return { texts, bars };
}
const data = (count: number) => ({
  format: "money" as const, categoryLabel: "Month",
  categories: Array.from({ length: count }, (_, index) => ({ key: `${index}`, label: `Mon ${1000 + index}` })),
  series: [{ key: "a", label: "Approved", color: "var(--graph-series-1)", values: Array.from({ length: count }, (_, index) => index * 100) }],
});

describe("graph pages", () => {
  it("writes the title, the legend and every exact value", () => {
    const { texts, bars } = draw([{ id: "a", title: "Approved by month", type: "bar", data: data(3) }]);
    const written = texts.map((item) => item.text);
    expect(written).toEqual(expect.arrayContaining(["Approved by month", "Approved", "Mon 1002", "₱2.00", "₱1.00"]));
    // One legend square and one bar per value above zero.
    expect(bars).toBe(3);
  });

  it("skips month labels instead of overlapping them over a long period", () => {
    const { texts } = draw([{ id: "a", title: "Five years", type: "line", data: data(60) }]);
    // Axis labels share one line; the table below puts one label on each line.
    const lines = Map.groupBy(texts.filter((item) => item.text.startsWith("M")), (item) => `${item.page}:${item.y}`);
    const axis = [...lines.values()].find((items) => items.length > 1)!;
    expect(axis[0].text).toBe("Mon 1000");
    expect(axis.at(-1)!.text).toBe("Mon 1059");
    axis.slice(1).forEach((item, index) => expect(item.x).toBeGreaterThan(axis[index].end));
  });

  it("writes the amounts above the bars, shortened when there is no room", () => {
    const amounts = (count: number) => {
      const base = data(count);
      const shown = { ...base, showValues: true, series: [{ ...base.series[0], values: base.categories.map(() => 51_600_000) }] };
      const { texts } = draw([{ id: "a", title: "Sales", type: "bar", data: shown }]);
      // The plot's amounts sit above the axis labels; the table repeats the exact figure lower down.
      return texts.filter((item) => item.text === "₱516,000" || item.text === "₱516K");
    };
    expect(amounts(3).map((item) => item.text)).toEqual(["₱516,000", "₱516,000", "₱516,000"]);
    expect(amounts(20).every((item) => item.text === "₱516K")).toBe(true);
    expect(amounts(20)).toHaveLength(20);
  });
});
