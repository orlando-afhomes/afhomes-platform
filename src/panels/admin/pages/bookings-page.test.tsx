import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ROOMS, DEFAULT_VENUES } from "@/modules/booking/catalog";
import type { StaffBookings, StaffHolder, StaffStay, StaffTable, StaffWait } from "@/modules/booking/types";
import { manilaToday } from "@/modules/accreditation/dates";
import { addDaysToDate } from "@/shared/lib/dates";
import { json, renderWithApi } from "@/test/api-harness";
import { NewBookingDialog } from "../components/booking-dialogs";
import { BookingSetupPanel } from "./booking-setup";
import { RoomStaysPanel } from "./room-stays";
import { TableBookingsPanel } from "./table-bookings";
import { WaitingListPanel } from "./waiting-list";

const today = manilaToday();
const day = (offset: number) => addDaysToDate(today, offset)!;
const card: StaffHolder = { membershipId: "membership", customerName: "Sample Member", vipNumber: "SAMPLE", phone: null, cardStopped: null };

const stay = (id: string, changes: Partial<StaffStay> = {}): StaffStay => ({
  id, reference: id, membershipId: "membership", customerId: "customer", vipNumber: "SAMPLE", venueKey: "hotel", roomKey: "hotel-standard", roomName: "Standard Room",
  checkIn: day(5), checkOut: day(6), guests: 2, note: null, nights: [], weekdayPoints: 1000, weekendPoints: 0, moneyNights: 0, moneyCentavos: 0,
  moneyReference: null, moneySettledAt: null, provisional: false, status: "requested", cutoffAt: `${day(3)}T06:00:00Z`, endedBy: null, endReason: null, decidedAt: null, holder: null,
  createdVia: "member", createdById: null, createdAt: "2026-12-01T00:00:00Z", version: 1, card, venueName: "Hotel", late: false, moneyToSettle: false, paymentLate: false, ...changes,
});
const table: StaffTable = {
  id: "RSV", reference: "RSV", membershipId: "membership", customerId: "customer", venueKey: "alm", date: day(2), time: "18:00", people: 4, occasion: "birthday", note: null,
  status: "requested", endReason: null, decidedById: null, decidedAt: null, createdAt: "2026-12-01T00:00:00Z", version: 1, card, venueName: "ALM",
};
const wait = (id: string, place: number): StaffWait => ({
  id, membershipId: id, customerId: id, roomKey: "hotel-standard", date: day(4), status: "waiting", offeredUntil: null, offeredAt: null, createdAt: "2026-12-01T00:00:00Z",
  card: { ...card, customerName: id }, roomName: "Standard Room", venueName: "Hotel", place, roomFree: true,
});

const data: StaffBookings = {
  setup: { venues: DEFAULT_VENUES.map((venue) => ({ ...venue, open: venue.key !== "resort", closedWeekdays: [] })), rooms: [...DEFAULT_ROOMS], holidays: [] },
  stays: [
    stay("RDM-new", { moneyNights: 1, moneyCentavos: null }),
    stay("RDM-pay", { status: "pending_payment", moneyNights: 1, moneyCentavos: 500_000 }),
    stay("RDM-closed", { venueKey: "resort", roomKey: "resort-villa" }),
    stay("RDM-late", { status: "lapsed", paymentLate: true, checkIn: day(-1), checkOut: day(0), moneyNights: 1, moneyCentavos: 500_000 }),
    stay("RDM-in", { status: "checked_in", checkIn: day(-2), checkOut: day(1), nights: [-2, -1, 0].map((offset) => ({ date: day(offset), reason: "weekday", bucket: "weekday", points: 1000, cashCentavos: 0 })), weekdayPoints: 3000 }),
    stay("RDM-gsd", { createdVia: "staff", createdById: "dev-gsd" }),
    stay("RDM-boss", { createdVia: "staff", createdById: "dev-super-admin" }),
    stay("RDM-here", { status: "confirmed", checkIn: day(0), checkOut: day(1), cutoffAt: `${day(-2)}T06:00:00Z` }),
  ],
  tables: [table],
  waits: [wait("First", 1), wait("Second", 2)],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function open(panel: React.ReactElement, identity = "dev-super-admin") {
  const bodies: unknown[] = [];
  renderWithApi(panel, identity, (url, init) => {
    if (url.pathname === "/api/v1/bookings") return json(data);
    if (url.pathname === "/api/v1/bookings/members") return json({ items: [{ membershipId: "m1", customerName: "Desk Member", vipNumber: "V1" }] });
    if (url.pathname === "/api/v1/bookings/act" || url.pathname === "/api/v1/bookings/setup") { bodies.push(JSON.parse(String(init?.body))); return json({}); }
  });
  return bodies;
}
const openMenu = async (name: string) => fireEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
const menuItems = async () => (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());

describe("Bookings page", () => {
  it("asks for a price before accepting a stay that has none", async () => {
    const user = userEvent.setup();
    const bodies = open(<RoomStaysPanel />);
    await openMenu("stay RDM-new");
    expect(await menuItems()).toEqual(["Accept Stay", "Decline Request", "Cancel Stay"]);
    await user.click(screen.getByRole("menuitem", { name: "Accept Stay" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Accept Stay" }));
    await user.click(dialog.getByRole("button", { name: "Accept Stay" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Enter the price");
    await user.type(dialog.getByRole("textbox", { name: /total price/i }), "5000");
    await user.click(dialog.getByRole("button", { name: "Accept Stay" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "stay-accept", id: "RDM-new", moneyCentavos: 500_000 }]));
  });

  it("checks in only after the ID is checked", async () => {
    const user = userEvent.setup();
    const bodies = open(<RoomStaysPanel />);
    await openMenu("stay RDM-here");
    expect(await menuItems()).toEqual(["Check In", "Cancel Stay"]);
    await user.click(screen.getByRole("menuitem", { name: "Check In" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Check In" }));
    await user.click(dialog.getByRole("button", { name: "Check In" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("valid ID");
    expect(bodies).toEqual([]);
    await user.click(dialog.getByRole("checkbox"));
    await user.click(dialog.getByRole("button", { name: "Check In" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "stay-check-in", id: "RDM-here", holder: "primary", idChecked: true }]));
  });

  it("says that a late cancellation by the member loses the points, and needs a reason", async () => {
    const user = userEvent.setup();
    const bodies = open(<RoomStaysPanel />);
    await openMenu("stay RDM-here");
    await user.click(await screen.findByRole("menuitem", { name: "Cancel Stay" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Cancel Stay" }));
    expect(dialog.getByText(/will not come back/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Cancel Stay" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Write the reason.");
    await user.type(dialog.getByRole("textbox", { name: /Reason/ }), "Guest called");
    await user.click(dialog.getByRole("button", { name: "Cancel Stay" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "stay-cancel", id: "RDM-here", by: "member", reason: "Guest called", expected: "late" }]));
  });

  it("gives Finance only the money step", async () => {
    open(<RoomStaysPanel />, "dev-finance");
    await openMenu("stay RDM-pay");
    expect(await menuItems()).toEqual(["Approve Payment"]);
    expect(screen.queryByRole("button", { name: "Actions for stay RDM-new" })).not.toBeInTheDocument();
  });

  it("does not offer to accept a request of a place that closed", async () => {
    open(<RoomStaysPanel />);
    await openMenu("stay RDM-closed");
    expect(await menuItems()).toEqual(["Decline Request", "Cancel Stay"]);
  });

  it("asks how many nights the guest used, with a missed first night, before it completes a stay", async () => {
    const user = userEvent.setup();
    const bodies = open(<RoomStaysPanel />);
    await openMenu("stay RDM-in");
    await user.click(await screen.findByRole("menuitem", { name: "Complete Stay" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Complete Stay" }));
    const box = dialog.getByRole("textbox", { name: /Nights Used/ });
    expect(box).toHaveAccessibleDescription(/Count from the booked arrival day, also when the guest came late/);
    expect(box).toHaveValue("2");
    await user.clear(box);
    await user.type(box, "3");
    await user.click(dialog.getByRole("button", { name: "Complete Stay" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("from 1 to 2");
    await user.clear(box);
    await user.type(box, "1");
    await user.click(dialog.getByRole("button", { name: "Complete Stay" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "stay-complete", id: "RDM-in", nightsStayed: 1 }]));
  });

  it("does not let staff accept the points stay they asked for, and asks a Super Administrator why", async () => {
    open(<RoomStaysPanel />, "dev-gsd");
    await openMenu("stay RDM-gsd");
    expect(await menuItems()).toEqual(["Decline Request", "Cancel Stay"]);
    cleanup();
    const user = userEvent.setup();
    const bodies = open(<RoomStaysPanel />);
    await openMenu("stay RDM-boss");
    await user.click(await screen.findByRole("menuitem", { name: "Accept Stay" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Accept Stay" }));
    await user.click(dialog.getByRole("button", { name: "Accept Stay" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Write why");
    await user.type(dialog.getByRole("textbox", { name: /Reason/ }), "Alone on duty");
    await user.click(dialog.getByRole("button", { name: "Accept Stay" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "stay-accept", id: "RDM-boss", reason: "Alone on duty" }]));
  });

  it("lets Finance record money that came after the arrival day", async () => {
    open(<RoomStaysPanel />, "dev-finance");
    await openMenu("stay RDM-late");
    expect(await menuItems()).toEqual(["Record Late Payment"]);
  });

  it("lists the members counter staff can book for", async () => {
    const user = userEvent.setup();
    open(<NewBookingDialog kind="table" onClose={() => undefined} />, "dev-gsd");
    const dialog = within(await screen.findByRole("dialog", { name: "New Table Booking" }));
    await user.click(await dialog.findByRole("combobox", { name: /Member/ }));
    expect(await screen.findByRole("option", { name: "Desk Member (V1)" })).toBeInTheDocument();
  });

  it("declines a table with a reason", async () => {
    const user = userEvent.setup();
    const bodies = open(<TableBookingsPanel />);
    await openMenu("table RSV");
    expect(await menuItems()).toEqual(["Confirm Table", "Decline Request", "Cancel Table"]);
    await user.click(screen.getByRole("menuitem", { name: "Decline Request" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Decline Request" }));
    await user.type(dialog.getByRole("textbox", { name: /Reason/ }), "Fully booked");
    await user.click(dialog.getByRole("button", { name: "Decline Request" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "table-decline", id: "RSV", reason: "Fully booked" }]));
  });

  it("offers a free room only to the first in line", async () => {
    open(<WaitingListPanel />);
    await openMenu("waiting entry of First");
    expect(await menuItems()).toEqual(["Keep Room For Member", "Remove From List"]);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menuitem")).not.toBeInTheDocument());
    await openMenu("waiting entry of Second");
    expect(await menuItems()).toEqual(["Remove From List"]);
  });

  it("opens a closed place from Booking Setup", async () => {
    const user = userEvent.setup();
    const bodies = open(<BookingSetupPanel />);
    await openMenu("AFhomes Hotspring & Ecofarm Resort");
    await user.click(await screen.findByRole("menuitem", { name: "Edit Place" }));
    const dialog = within(await screen.findByRole("dialog", { name: "AFhomes Hotspring & Ecofarm Resort" }));
    const box = dialog.getByRole("checkbox", { name: "Open For Booking" });
    expect(box).not.toBeChecked();
    await user.click(box);
    await user.click(dialog.getByRole("button", { name: "Save Place" }));
    await waitFor(() => expect(bodies).toMatchObject([{ action: "venue", key: "resort", version: 0, open: true, cutoffHours: 72 }]));
  });

  it("shows Booking Setup without edit controls to someone who may not change it", async () => {
    open(<BookingSetupPanel />, "dev-finance");
    expect(await screen.findByText("AFhomes Hotspring & Ecofarm Resort", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add Holiday|Actions for/ })).not.toBeInTheDocument();
  });
});
