import { afterEach, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { json, renderWithApi } from "@/test/api-harness";
import { ActivityPage } from "./pages/activity";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows one Activity page at a time and returns to page one after filtering", async () => {
  const events = Array.from({ length: 11 }, (_, index) => ({
    id: `event-${index + 1}`,
    timestamp: "2026-12-14T10:00:00+08:00",
    action: index === 0 ? "PAYMENT_VERIFIED" : "PAYMENT_SUBMITTED",
    entityType: "payment",
    actorName: `Staff ${index + 1}`,
  }));
  renderWithApi(<ActivityPage />, "dev-admin", async (url) => {
    if (url.pathname !== "/api/v1/audit" || url.searchParams.get("surface") !== "activity") return undefined;
    const action = url.searchParams.get("action");
    const matching = action ? events.filter((event) => event.action === action) : events;
    const page = Number(url.searchParams.get("page"));
    const pageSize = Number(url.searchParams.get("pageSize"));
    return json({ items: matching.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: matching.length });
  });

  const user = userEvent.setup();
  expect(await screen.findByText("Staff 1")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Next page" }));
  expect(await screen.findByText("Staff 11")).toBeInTheDocument();
  expect(screen.queryByText("Staff 1")).not.toBeInTheDocument();

  const search = screen.getByRole("searchbox", { name: "Search by action" });
  await user.type(search, "Payment verified");
  expect(await screen.findByText("Staff 1")).toBeInTheDocument();
  expect(screen.queryByText("Staff 11")).not.toBeInTheDocument();

  await user.clear(search);
  await user.type(search, "No matching action");
  expect(await screen.findByText("No activity matches.")).toBeInTheDocument();
  expect(screen.queryByText("Showing 0 of 0 events.")).not.toBeInTheDocument();
});

it("returns to the last valid page when the event count shrinks", async () => {
  const event = { id: "event-1", timestamp: "2026-12-14T10:00:00+08:00", action: "PAYMENT_VERIFIED", entityType: "payment", actorName: "Staff 1" };
  let total = 11;
  renderWithApi(<ActivityPage />, "dev-admin", (url) => {
    if (url.pathname !== "/api/v1/audit" || url.searchParams.get("surface") !== "activity") return undefined;
    const page = Number(url.searchParams.get("page"));
    return json({ items: page === 1 ? [event] : [], page, pageSize: 10, total });
  });
  await screen.findByText("Staff 1");
  total = 10;
  await userEvent.setup().click(screen.getByRole("button", { name: "Next page" }));
  expect(await screen.findByText("Page 1 of 1")).toBeInTheDocument();
  expect(screen.getByText("Staff 1")).toBeInTheDocument();
});
