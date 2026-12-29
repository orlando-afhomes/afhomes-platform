import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { formatPeso, pesos } from "@/shared/lib/money";
import { graphColor, type GraphData } from "./graph-model";
import { ReportGraph } from "./report-graph";

afterEach(cleanup);

const money: GraphData = {
  format: "money",
  categoryLabel: "Team",
  categories: [
    { key: "a", label: "Team Alpha" },
    { key: "b", label: "Team Bravo" },
  ],
  series: [
    { key: "closed", label: "Closed Deal TCP", color: graphColor(0), values: [pesos(300_000), pesos(100_000)] },
    { key: "collected", label: "Collections", color: graphColor(1), values: [pesos(50_000), pesos(-10_000)] },
  ],
};

function show(props: Partial<Parameters<typeof ReportGraph>[0]> = {}) {
  return render(<ReportGraph title="Team movement" data={money} loading={false} error={null} emptyText="Nothing yet." {...props} />);
}

const marks = (container: HTMLElement, name: string) => container.querySelectorAll(`[data-mark="${name}"]`);

describe("ReportGraph", () => {
  it("draws one bar per value, including a negative one below zero", () => {
    const { container } = show();
    const bars = [...marks(container, "bar")];
    expect(bars).toHaveLength(4);
    expect(bars.every((bar) => Number(bar.getAttribute("height")) >= 0)).toBe(true);
    const bottomOfPositive = Number(bars[0].getAttribute("y")) + Number(bars[0].getAttribute("height"));
    const negative = bars.find((bar) => bar.getAttribute("data-value") === String(pesos(-10_000)))!;
    expect(Number(negative.getAttribute("y"))).toBeCloseTo(bottomOfPositive, 5);
  });

  it("writes each amount above its bar when asked, with room so they do not collide", () => {
    const teams = ["a", "b", "c", "d", "e"].map((key) => ({ key, label: `Team ${key}` }));
    const five: GraphData = { ...money, showValues: true, categories: teams, series: [0, 1, 2].map((index) => ({ key: `s${index}`, label: `Series ${index}`, color: graphColor(index), values: teams.map((_, team) => (index === 2 && team === 0 ? 0 : pesos(443_873))) })) };
    const { container } = show({ data: five });
    const amounts = [...marks(container, "amount")];
    // A zero amount is not written.
    expect(amounts).toHaveLength(14);
    expect(amounts[0]).toHaveTextContent("₱443,873");
    const xs = amounts.map((item) => Number(item.getAttribute("x"))).sort((a, b) => a - b);
    xs.slice(1).forEach((x, index) => expect(x - xs[index]).toBeGreaterThanOrEqual(56));
    cleanup();
    expect(marks(show().container, "amount")).toHaveLength(0);
  });

  it("centres the bars that show over their name when one series is zero", () => {
    const one: GraphData = { ...money, categories: [{ key: "a", label: "Team Alpha" }], series: [0, 1, 2].map((index) => ({ key: `s${index}`, label: `Series ${index}`, color: graphColor(index), values: [index === 2 ? 0 : pesos(312_000)] })) };
    const { container } = show({ data: one });
    const middles = [...marks(container, "bar")].slice(0, 2).map((bar) => Number(bar.getAttribute("x")) + Number(bar.getAttribute("width")) / 2);
    const name = within(container.querySelector("svg")! as unknown as HTMLElement).getByText("Team Alpha");
    expect((middles[0] + middles[1]) / 2).toBeCloseTo(Number(name.getAttribute("x")), 5);
  });

  it("names every series in a legend and shows exact values on keyboard focus", () => {
    const { container } = show();
    const legend = screen.getByRole("list", { name: "Team movement legend" });
    expect(within(legend).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Closed Deal TCP", "Collections"]);
    fireEvent.focus(screen.getByRole("img", { name: new RegExp(`Team Alpha: Closed Deal TCP ${formatPeso(pesos(300_000))}`) }));
    expect(container.querySelector('[data-slot="graph-tooltip"]')).toHaveTextContent(formatPeso(pesos(50_000)));
  });

  it("switches to line, pie and table views", () => {
    const changes: string[] = [];
    const { container } = show({ onTypeChange: (type) => changes.push(type) });
    fireEvent.click(screen.getByRole("radio", { name: "Line" }));
    expect(marks(container, "line")).toHaveLength(2);
    fireEvent.click(screen.getByRole("radio", { name: "Pie" }));
    // The pie shows the first series, one slice per category.
    expect(marks(container, "slice")).toHaveLength(2);
    expect(screen.getByRole("list", { name: "Team movement legend" })).toHaveTextContent("75%");
    fireEvent.click(screen.getByRole("radio", { name: "Table" }));
    expect(screen.getByRole("row", { name: /Team Bravo/ })).toHaveTextContent(formatPeso(pesos(-10_000)));
    expect(changes).toEqual(["line", "pie", "table"]);
  });

  it("keeps the data table available to screen readers while a graph is shown", () => {
    show();
    expect(screen.getByRole("table", { name: "Team movement: data" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Team" })).toBeInTheDocument();
  });

  it("draws the line and pie from their own numbers and notes, and asks for more months when a line has one", () => {
    const one = (key: string, label: string, value: number): GraphData => ({ format: "money", categoryLabel: "Month", categories: [{ key, label }], series: [{ key: "v", label: "Value", color: graphColor(0), values: [value] }] });
    const share: GraphData = { ...one("x", "Only team", pesos(7)), categoryLabel: "Team" };
    show({ line: one("m", "Jan 2026", pesos(5)), pie: share, description: "Per team", notes: { pie: "Share of TCP" } });
    fireEvent.click(screen.getByRole("radio", { name: "Line" }));
    expect(screen.getByText("Choose more months to see a line.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Pie" }));
    expect(screen.getByText("Share of TCP")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Team movement: data" })).toHaveTextContent("Only team");
    fireEvent.click(screen.getByRole("radio", { name: "Table" }));
    expect(screen.getByRole("table", { name: "Team movement: data" })).toHaveTextContent("Team Alpha");
  });

  it("opens a line at its latest month when it has to scroll", () => {
    const widths = Object.getOwnPropertyDescriptor(Element.prototype, "scrollWidth")!;
    Object.defineProperty(Element.prototype, "scrollWidth", { configurable: true, get: () => 900 });
    try {
      const { container } = show({ first: "line" });
      expect(container.querySelector('[data-slot="graph-scroll"]')!.scrollLeft).toBe(900);
    } finally {
      Object.defineProperty(Element.prototype, "scrollWidth", widths);
    }
  });

  it("starts on the view it is given, with all four offered", () => {
    const { container } = show({ first: "pie" });
    expect(screen.getAllByRole("radio").map((item) => item.textContent)).toEqual(["Bar", "Line", "Pie", "Table"]);
    expect(marks(container, "slice")).toHaveLength(2);
  });

  it("shows counts as whole numbers, not pesos", () => {
    const { container } = show({ data: { ...money, format: "count", series: [{ key: "r", label: "Reservations", color: graphColor(0), values: [2, 1] }] } });
    expect(container.textContent).not.toContain("₱");
    expect(screen.queryByRole("list", { name: "Team movement legend" })).toBeNull();
  });

  it("shows honest empty, loading and error states without a graph", () => {
    const zero = { ...money, series: [{ ...money.series[0], values: [0, 0] }] };
    const { container } = show({ data: zero });
    expect(screen.getByText("Nothing yet.")).toBeInTheDocument();
    expect(marks(container, "bar")).toHaveLength(0);
    cleanup();
    const loading = show({ loading: true });
    expect(loading.container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    cleanup();
    show({ error: "failed" });
    expect(screen.getByText("Could not load the graph.")).toBeInTheDocument();
  });

  it("never reuses a series color past the validated set", () => {
    const colors = Array.from({ length: 8 }, (_, index) => graphColor(index));
    expect(new Set(colors).size).toBe(8);
    expect(graphColor(8)).toBe("var(--color-text-muted)");
  });
});

describe("ReportGraph help", () => {
  it("explains the graph from an info button beside the title, without renaming the card", async () => {
    const user = userEvent.setup();
    show({ help: "What this graph shows." });
    expect(screen.getByRole("region", { name: "Team movement" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "About this graph" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("What this graph shows.");
  });

  it("has no info button without an explanation", () => {
    show();
    expect(screen.queryByRole("button", { name: "About this graph" })).toBeNull();
  });
});
