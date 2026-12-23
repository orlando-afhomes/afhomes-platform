import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GraphImageContext, styledMarkup, graphImage } from "./graph-image";
import { graphColor, type GraphData } from "./graph-model";
import { ReportGraph } from "./report-graph";

vi.mock("./graph-image", async (load) => ({ ...await load<typeof import("./graph-image")>(), graphImage: vi.fn(async () => new Blob()) }));

afterEach(cleanup);

const data: GraphData = { format: "count", categoryLabel: "Team", categories: [{ key: "a", label: "Ana" }], series: [{ key: "r", label: "Reservations", color: graphColor(0), values: [3] }] };
const graph = <ReportGraph title="Reservations by team" data={data} loading={false} error={null} emptyText="None" />;

describe("graph image", () => {
  it("offers a download only where exports are recorded, and records before saving", async () => {
    render(graph);
    expect(screen.queryByRole("button", { name: /download image/i })).toBeNull();
    cleanup();
    const record = vi.fn(async () => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    render(<GraphImageContext.Provider value={record}>{graph}</GraphImageContext.Provider>);
    await userEvent.setup().click(screen.getByRole("button", { name: "Download image of Reservations by team" }));
    await waitFor(() => expect(graphImage).toHaveBeenCalledTimes(1));
    expect(record).toHaveBeenCalledWith({ report: "Reservations by team", rowCount: 1 });
  });

  it("copies the drawing with its colors written in, so it looks the same outside the page", () => {
    const host = document.createElement("div");
    host.innerHTML = '<svg width="10" height="10"><rect style="fill: rgb(1, 2, 3)" class="tw:motion-safe:animate-in"></rect></svg>';
    document.body.append(host);
    const markup = styledMarkup(host.querySelector("svg")!);
    expect(markup).toContain("rgb(1, 2, 3)");
    expect(markup).not.toContain("animate-in");
    expect(markup).toContain('xmlns="http://www.w3.org/2000/svg"');
    host.remove();
  });
});
