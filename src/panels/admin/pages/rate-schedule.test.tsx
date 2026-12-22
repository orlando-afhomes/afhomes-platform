import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Swal from "sweetalert2";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommissionRatePeriod } from "@/modules/commissions/types";
import { recordKey } from "@/modules/notifications/unread";
import { NotificationsContext } from "@/shared/providers/notifications-provider";
import { json, renderWithApi, type ApiHandler } from "@/test/api-harness";
import { CommissionRateSchedule } from "./rate-schedule";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Swal.close();
});

function period(overrides: Partial<CommissionRatePeriod>): CommissionRatePeriod {
  return {
    id: "period-1",
    product: "VIP",
    designation: "OST",
    role: "DSC",
    rateBp: 1000,
    effectiveFrom: "2020-01-01",
    effectiveUntil: null,
    version: 1,
    ...overrides,
  };
}

function renderSchedule(periods: CommissionRatePeriod[], handler?: ApiHandler, canManage = true) {
  return renderWithApi(<CommissionRateSchedule periods={periods} canManage={canManage} />, "dev-super-admin", handler);
}

describe("Commission Rate Schedule", () => {
  it("lists Active, Scheduled and Expired periods and filters them", async () => {
    const user = userEvent.setup();
    renderSchedule([
      period({ id: "active", effectiveFrom: "2020-01-01", effectiveUntil: null }),
      period({ id: "expired", effectiveFrom: "2019-01-01", effectiveUntil: "2019-12-31" }),
      period({ id: "scheduled", product: "IGP", designation: "SM", role: "DRI", rateBp: 400, effectiveFrom: "2999-01-01", effectiveUntil: null }),
    ]);

    const activeRow = await screen.findByRole("row", { name: /Open rate period for VIP.*Closing Seller.*Jan 1, 2020/i });
    expect(within(activeRow).getByText("Active")).toBeInTheDocument();
    expect(within(activeRow).getByText("10%")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Effective From" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Effective Until" })).toBeInTheDocument();
    expect(within(activeRow).getByRole("cell", { name: "01/01/2020" })).toBeInTheDocument();
    expect(within(activeRow).getByRole("cell", { name: "No end date" })).toBeInTheDocument();
    const expiredRow = screen.getByRole("row", { name: /Open rate period for VIP.*Jan 1, 2019/i });
    expect(within(expiredRow).getByText("Expired")).toBeInTheDocument();
    expect(within(expiredRow).getByRole("cell", { name: "12/31/2019" })).toBeInTheDocument();
    const scheduledRow = screen.getByRole("row", { name: /Open rate period for Property \(IGP\).*Sales Manager.*Referrer.*Jan 1, 2999/i });
    expect(within(scheduledRow).getByText("Scheduled")).toBeInTheDocument();
    expect(within(scheduledRow).getByText("4%")).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Schedule product filter" }));
    await user.click(await screen.findByRole("option", { name: "Property (IGP)" }));
    expect(screen.getByRole("row", { name: /Open rate period for Property \(IGP\)/ })).toBeVisible();
    expect(screen.queryByRole("row", { name: /Open rate period for VIP/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Schedule product filter" }));
    await user.click(await screen.findByRole("option", { name: "All products" }));
    await user.click(screen.getByRole("combobox", { name: "Schedule status filter" }));
    await user.click(await screen.findByRole("option", { name: "Expired" }));
    expect(screen.getByRole("row", { name: /Open rate period for VIP.*Jan 1, 2019/i })).toBeVisible();
    expect(screen.queryByRole("row", { name: /Open rate period for VIP.*Jan 1, 2020/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Schedule status filter" }));
    await user.click(await screen.findByRole("option", { name: "All statuses" }));
    await user.click(screen.getByRole("combobox", { name: "Schedule position filter" }));
    await user.click(await screen.findByRole("option", { name: "Sales Manager (SM)" }));
    expect(screen.getByRole("row", { name: /Open rate period for Property \(IGP\).*Sales Manager/i })).toBeVisible();
    expect(screen.queryByRole("row", { name: /Open rate period for VIP/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Schedule position filter" }));
    await user.click(await screen.findByRole("option", { name: "All positions" }));
    await user.click(screen.getByRole("combobox", { name: "Schedule commission type filter" }));
    await user.click(await screen.findByRole("option", { name: "Referrer" }));
    expect(screen.getByRole("row", { name: /Referrer.*Jan 1, 2999/i })).toBeVisible();
    expect(screen.queryByRole("row", { name: /Closing Seller/ })).not.toBeInTheDocument();
  });

  it("warns about saved gaps and overlapping periods", async () => {
    renderSchedule([
      period({ id: "gap-1", effectiveFrom: "2020-01-01", effectiveUntil: "2020-12-31" }),
      period({ id: "gap-2", effectiveFrom: "2021-02-01", effectiveUntil: null }),
      period({ id: "overlap-a", role: "DRI", effectiveFrom: "2020-01-01", effectiveUntil: "2021-12-31" }),
      period({ id: "overlap-b", role: "DRI", effectiveFrom: "2021-01-01", effectiveUntil: null }),
    ]);

    expect(await screen.findByText("Rate schedule has gaps")).toBeInTheDocument();
    expect(screen.getByText("Overlapping Rate Periods")).toBeInTheDocument();
    expect(screen.getByText(/VIP · Outsourced Seller \(OST\) · Referrer: periods starting Jan 1, 2020 and Jan 1, 2021 overlap/)).toBeInTheDocument();
  });

  it("opens the gap list from the warning and starts a new period from it", async () => {
    const user = userEvent.setup();
    renderSchedule([period({ effectiveFrom: "2020-01-01", effectiveUntil: "2999-04-16" })]);

    // Every other product, position and type has no period at all, so only this one has a gap.
    expect(await screen.findByText("VIP rates end Apr 16, 2999")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "View 1 gap" }));
    const popup = await screen.findByRole("dialog", { name: "VIP rate gaps" });
    expect(within(popup).getByRole("row", { name: /Outsourced Seller \(OST\) Missing No rate/ })).toBeInTheDocument();

    await user.click(within(popup).getByRole("button", { name: "Add Period" }));
    expect(await screen.findByRole("dialog", { name: "Add Period" })).toBeInTheDocument();
  });

  it("names both rates in the row details panel", async () => {
    const user = userEvent.setup();
    renderSchedule([period({ id: "dsc" }), period({ id: "dri", role: "DRI", rateBp: 500 })]);
    await user.click(await screen.findByRole("row", { name: /Open rate period for VIP/ }));
    const panel = await screen.findByRole("dialog", { name: /VIP · Outsourced Seller \(OST\) from Jan 1, 2020/ });
    expect(within(panel).getByText("Closing Seller (DSC) rate")).toBeInTheDocument();
    expect(within(panel).getByText("Referrer (DRI) rate")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Edit Rates" })).toBeInTheDocument();
  });

  it("changes both rates of a row in one save", async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    renderSchedule(
      [period({ id: "dsc", version: 2 }), period({ id: "dri", role: "DRI", rateBp: 500, version: 3 })],
      (url, init) => {
        if (!String(url).endsWith("/commissions/rate-periods/pair/edit")) return undefined;
        sent.push(JSON.parse(String(init?.body)));
        return json({ periods: [] });
      },
    );

    const row = await screen.findByRole("row", { name: /Open rate period for VIP/ });
    await user.click(within(row).getByRole("button", { name: /actions/i }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Edit Rates", "Remove Period"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Edit Rates" }));

    const dialog = await screen.findByRole("dialog", { name: "Edit Rates" });
    const referrer = within(dialog).getByRole("textbox", { name: /Referrer \(DRI\)/ });
    await user.clear(referrer);
    await user.type(referrer, "6");
    await user.click(within(dialog).getByRole("button", { name: "Save Rates" }));

    await waitFor(() => expect(sent).toEqual([{
      periods: [{ id: "dsc", version: 2, rateBp: 1000 }, { id: "dri", version: 3, rateBp: 600 }],
      effectiveFrom: "2020-01-01",
      effectiveUntil: null,
    }]));
  });

  it("marks an unread period row and clears its unread event when the sheet opens", async () => {
    const user = userEvent.setup();
    const markRecordsRead = vi.fn();
    const unreadRecords = new Map([[recordKey("commission-rate-period", "unread-period"), ["event-1"]]]);
    renderWithApi(
      <NotificationsContext.Provider value={{
        unreadTotal: 1, unreadByNavKey: { commissions: 1 }, unreadByTab: { rates: 1 }, events: [], unreadIds: new Set(["event-1"]),
        denied: false, unreadRecords, recordFeedReady: true, markRecordsRead, markRead: () => {}, markAllRead: () => {},
      }}>
        <CommissionRateSchedule periods={[period({ id: "unread-period", effectiveFrom: "2020-01-01", effectiveUntil: null })]} canManage={false} />
      </NotificationsContext.Provider>,
      "dev-super-admin",
    );

    const row = await screen.findByRole("row", { name: /Open rate period for VIP.*Jan 1, 2020/i });
    expect(row).toHaveAccessibleDescription("Unread");
    expect(row).toHaveAttribute("data-unread", "true");
    await user.click(row);
    expect(await screen.findByRole("dialog", { name: /VIP.*Jan 1, 2020/i })).toBeInTheDocument();
    await waitFor(() => expect(markRecordsRead).toHaveBeenCalledWith(["event-1"]));
  });

  it("adds a rate period and sends its values and optional reason", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    renderSchedule([period({ id: "existing", effectiveFrom: "2020-01-01", effectiveUntil: null })], (url, init) => {
      if (url.pathname === "/api/v1/commissions/rate-periods" && init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return json({ period: period({ id: "new", role: "DRI", rateBp: 750, effectiveFrom: "2099-01-01", effectiveUntil: "2099-12-31" }) }, 201);
      }
      return undefined;
    });

    await user.click(await screen.findByRole("button", { name: "Add Period" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add Period" }));
    await user.click(dialog.getByRole("combobox", { name: "Position" }));
    await user.click(await screen.findByRole("option", { name: "Outsourced Seller (OST)" }));
    await user.click(dialog.getByRole("combobox", { name: "Commission Type" }));
    await user.click(await screen.findByRole("option", { name: "Referrer" }));
    fireEvent.change(dialog.getByLabelText(/^Rate \(%\)/), { target: { value: "7.5" } });
    fireEvent.change(dialog.getByLabelText(/Effective from/i), { target: { value: "2099-01-01" } });
    fireEvent.change(dialog.getByLabelText(/Effective until/i), { target: { value: "2099-12-31" } });
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Board resolution 2026-12" } });
    await user.click(dialog.getByRole("button", { name: "Add Period" }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      product: "VIP",
      designation: "OST",
      role: "DRI",
      rateBp: 750,
      effectiveFrom: "2099-01-01",
      effectiveUntil: "2099-12-31",
      reason: "Board resolution 2026-12",
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add Period" })).not.toBeInTheDocument());
  });

  it("shows an overlap notice and refuses to save an overlapping period", async () => {
    const user = userEvent.setup();
    let posts = 0;
    renderSchedule([period({ id: "existing", effectiveFrom: "2020-01-01", effectiveUntil: "2020-12-31" })], (url, init) => {
      if (url.pathname === "/api/v1/commissions/rate-periods" && init?.method === "POST") {
        posts += 1;
        return json({ period: period({ id: "new" }) }, 201);
      }
      return undefined;
    });

    await user.click(await screen.findByRole("button", { name: "Add Period" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add Period" }));
    await user.click(dialog.getByRole("combobox", { name: "Position" }));
    await user.click(await screen.findByRole("option", { name: "Outsourced Seller (OST)" }));
    fireEvent.change(dialog.getByLabelText(/^Rate \(%\)/), { target: { value: "8" } });
    fireEvent.change(dialog.getByLabelText(/Effective from/i), { target: { value: "2020-06-01" } });

    expect(await dialog.findByText("Overlapping Period")).toBeInTheDocument();
    expect(dialog.getByText(/overlaps an existing rate period/i)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Add Period" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(/overlaps an existing rate period/i);
    expect(posts).toBe(0);
  });

  it("warns and refuses to save an edit that would expire an active period", async () => {
    const user = userEvent.setup();
    let posts = 0;
    const active = period({ id: "active", effectiveFrom: "2020-01-01", effectiveUntil: null, version: 2 });
    renderSchedule([active], (url, init) => {
      if (url.pathname === "/api/v1/commissions/rate-periods/active/edit" && init?.method === "POST") {
        posts += 1;
        return json({ period: { ...active, effectiveUntil: "2020-01-02", version: 3 } });
      }
      return undefined;
    });

    await user.click(await screen.findByRole("button", { name: /Actions for VIP.*Closing Seller.*Jan 1, 2020/i }));
    const menu = await screen.findByRole("menu");
    await user.click(within(menu).getByRole("menuitem", { name: "Edit Rate Period" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit Rate Period" }));
    fireEvent.change(dialog.getByLabelText(/Effective until/i), { target: { value: "2020-01-02" } });
    expect(await dialog.findByText("Already Expired")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save Rate Period" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(/expired and read-only/i);
    expect(posts).toBe(0);
  });

  it("edits a current period with its version guard", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    const active = period({ id: "active", effectiveFrom: "2020-01-01", effectiveUntil: null, version: 3 });
    renderSchedule([active], (url, init) => {
      if (url.pathname === "/api/v1/commissions/rate-periods/active/edit" && init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return json({ period: { ...active, rateBp: 1150, effectiveUntil: "2099-12-31", version: 4 } });
      }
      return undefined;
    });

    await user.click(await screen.findByRole("button", { name: /Actions for VIP.*Closing Seller.*Jan 1, 2020/i }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Edit Rate Period", "Remove Rate Period"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Edit Rate Period" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit Rate Period" }));
    expect(dialog.getByLabelText(/^Rate \(%\)/)).toHaveValue("10");
    fireEvent.change(dialog.getByLabelText(/^Rate \(%\)/), { target: { value: "11.5" } });
    fireEvent.change(dialog.getByLabelText(/Effective until/i), { target: { value: "2099-12-31" } });
    await user.click(dialog.getByRole("button", { name: "Save Rate Period" }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      product: "VIP",
      designation: "OST",
      role: "DSC",
      rateBp: 1150,
      effectiveFrom: "2020-01-01",
      effectiveUntil: "2099-12-31",
      version: 3,
    });
  });

  it("keeps expired periods read-only and removes a future period after confirmation", async () => {
    const user = userEvent.setup();
    const removed: unknown[] = [];
    renderSchedule([
      period({ id: "expired", effectiveFrom: "2019-01-01", effectiveUntil: "2019-12-31" }),
      period({ id: "future", effectiveFrom: "2999-01-01", effectiveUntil: null }),
    ], (url, init) => {
      if (url.pathname === "/api/v1/commissions/rate-periods/future/remove" && init?.method === "POST") {
        removed.push(JSON.parse(String(init.body)));
        return json({ ok: true });
      }
      return undefined;
    });

    const expiredRow = await screen.findByRole("row", { name: /Open rate period for VIP.*Jan 1, 2019/i });
    expect(within(expiredRow).queryByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();
    await user.click(expiredRow);
    const sheet = within(await screen.findByRole("dialog", { name: /VIP.*Jan 1, 2019/i }));
    expect(sheet.getByText(/Expired periods cannot be edited or removed/i)).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Edit Rate Period" })).not.toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Remove Rate Period" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(await screen.findByRole("button", { name: /Actions for VIP.*Jan 1, 2999/i }));
    const menu = await screen.findByRole("menu");
    await user.click(within(menu).getByRole("menuitem", { name: "Remove Rate Period" }));
    const alert = await screen.findByRole("alertdialog", { name: "Remove rate period?" });
    await user.click(within(alert).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(removed).toHaveLength(1));
    expect(removed[0]).toEqual({ version: 1 });
  });
});
