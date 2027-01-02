import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickText, portalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import type { MemberBookings } from "@/modules/booking/types";
import { sampleBookings } from "./booking.fixture";
import { STAY_KEYS, TABLE_KEYS } from "./booking-text";
import { sampleOverview } from "./sample.fixture";
import { StayForm } from "./stay-form";
import { TableForm } from "./table-form";
import { StayRequestView, TableRequestView } from "./views/request-views";
import { BookingsView } from "./views/bookings-view";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh }), useSearchParams: () => new URLSearchParams(nav.query) }));

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refuse = (status: number, code: string) => answer(status, { error: { code, message: "The server's own words" } });
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1].body)) as Record<string, unknown>;

beforeEach(() => {
  nav.query = "";
  nav.refresh.mockClear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const stayForm = (bookings = sampleBookings()) => render(<StayForm bookings={bookings} language="en" text={pickText("en", STAY_KEYS)} />);
const tableForm = () => render(<TableForm bookings={sampleBookings()} language="en" text={pickText("en", TABLE_KEYS)} />);
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const view = (bookings: MemberBookings, language: PortalLanguage = "en", overview = sampleOverview()) =>
  render(<BookingsView overview={overview} t={portalTranslate(language)} language={language} size="normal" now={new Date()} bookings={bookings} />).container;

/** Friday and Saturday nights: one weekday and one weekend. The Saturday is also a holiday. */
function chooseStay() {
  set("Room", "hotel-standard");
  set("Day you arrive", "2027-06-11");
  set("Day you leave", "2027-06-13");
}

describe("a day that comes from the visit planner", () => {
  it("is already chosen for a room, with one night", () => {
    nav.query = "date=2027-06-11";
    stayForm();
    expect(screen.getByLabelText("Day you arrive")).toHaveValue("2027-06-11");
    expect(screen.getByLabelText("Day you leave")).toHaveValue("2027-06-12");
  });

  it("is already chosen for a table", () => {
    nav.query = "date=2027-07-01";
    tableForm();
    expect(screen.getByLabelText("Day")).toHaveValue("2027-07-01");
  });

  it.each(["2027-06-01", "2027-07-02", "x"])("is ignored when it cannot be booked (%s)", (date) => {
    nav.query = `date=${date}`;
    stayForm();
    expect(screen.getByLabelText("Day you arrive")).toHaveValue("");
    expect(screen.getByLabelText("Day you leave")).toHaveValue("");
    cleanup();
    tableForm();
    expect(screen.getByLabelText("Day")).toHaveValue("");
  });
});

describe("asking for a room", () => {
  it("shows the plan and sends exactly it, once, even after a double tap", async () => {
    let finish: (value: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const page = stayForm().container;
    chooseStay();
    set("Guests", "2");
    expect(page).toHaveTextContent("Points to use6,000");
    const send = screen.getByRole("button", { name: "Send my request" });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/portal/bookings/stays");
    expect(sent()).toEqual({
      roomKey: "hotel-standard", checkIn: "2027-06-11", checkOut: "2027-06-13", guests: 2, usePoints: true,
      expected: { weekdayPoints: 3000, weekendPoints: 3000, moneyNights: 0, moneyCentavos: 0 },
    });
    finish(answer(200, { id: "x", reference: "RDM-9" }));
    const title = await screen.findByRole("heading", { name: "We received your request" });
    // The focus moves just after the heading appears.
    await waitFor(() => expect(title).toHaveFocus());
    expect(document.body).toHaveTextContent("This is a request. It is not confirmed yet.");
    expect(document.body).toHaveTextContent("RDM-9");
  });

  it("can be paid with money instead, and says why in the member's words when the server refuses", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(refuse(409, "plan_changed"));
    const page = stayForm().container;
    chooseStay();
    await user.click(screen.getByRole("button", { name: "Pay with money" }));
    expect(page).toHaveTextContent("You pay₱6,000");
    await user.click(screen.getByRole("button", { name: "Send my request" }));
    expect(sent()).toMatchObject({ usePoints: false, expected: { weekdayPoints: 0, weekendPoints: 0, moneyNights: 2, moneyCentavos: 600_000 } });
    expect(await screen.findByRole("alert")).toHaveTextContent("The points or the price changed. Please check your stay again.");
    expect(page).not.toHaveTextContent("server's own words");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("lets points and money pay the same night when the points are short", () => {
    const page = stayForm(sampleBookings({ points: { weekday: 1000, weekend: 0, firstStay: false } })).container;
    chooseStay();
    expect(page).toHaveTextContent("1,000 points + ₱2,000");
    expect(page).toHaveTextContent("Points to use1,000");
    expect(page).toHaveTextContent("You pay₱5,000");
    expect(page).toHaveTextContent("money pays the rest");
  });

  it("leaves the price to staff, and offers no points, when no price is published", () => {
    const bookings = sampleBookings();
    const page = stayForm({ ...bookings, rooms: bookings.rooms.map((room) => ({ ...room, prices: [] })) }).container;
    chooseStay();
    expect(screen.queryByRole("button", { name: "Use my points" })).toBeNull();
    expect(page).toHaveTextContent(`You pay${portalTranslate("en")("bookPriceLater")}`);
  });

  it("takes the card discount only when the stay uses no points, and says so", async () => {
    const user = userEvent.setup();
    const page = stayForm(sampleBookings({ discountPercent: 25, points: { weekday: 1000, weekend: 0, firstStay: false } })).container;
    chooseStay();
    expect(page).toHaveTextContent("Points to use1,000");
    expect(page).toHaveTextContent("You pay₱5,000");
    expect(page).toHaveTextContent("The part you pay with money has no VIP discount, because this stay also uses points.");
    await user.click(screen.getByRole("button", { name: "Pay with money" }));
    expect(page).toHaveTextContent("₱2,250");
    expect(page).toHaveTextContent("You pay₱4,500");
    expect(page).not.toHaveTextContent("has no VIP discount");
  });

  it("offers the waiting list for a full night, and shows no plan", async () => {
    fetchMock.mockResolvedValue(answer(200, { id: "w2" }));
    const page = stayForm(sampleBookings({ waits: [] })).container;
    set("Room", "hotel-standard");
    set("Day you arrive", "2027-06-20");
    expect(screen.queryByRole("heading", { name: "Your stay" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Join the waiting list for June 20, 2027" }));
    await waitFor(() => expect(page).toHaveTextContent("You are on the waiting list for June 20, 2027."));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/portal/bookings/waits");
    expect(sent()).toEqual({ roomKey: "hotel-standard", date: "2027-06-20" });
  });

  it("asks for what is missing before sending anything", () => {
    stayForm();
    fireEvent.click(screen.getByRole("button", { name: "Send my request" }));
    expect(screen.getByLabelText("Room")).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("asking for a table", () => {
  it("sends the day, the time and the people", async () => {
    fetchMock.mockResolvedValue(answer(200, { id: "x", reference: "RSV-9" }));
    tableForm();
    set("Day", "2027-06-10");
    fireEvent.click(screen.getByRole("button", { name: "6:00 PM" }));
    set("People", "5");
    fireEvent.click(screen.getByRole("button", { name: "Send my request" }));
    expect(await screen.findByRole("heading", { name: "We received your request" })).toBeInTheDocument();
    expect(sent()).toEqual({ venueKey: "alm", date: "2027-06-10", time: "18:00", people: 5 });
  });

  it("does not send a day the restaurant is closed", () => {
    tableForm();
    set("Day", "2027-06-07");
    fireEvent.click(screen.getByRole("button", { name: "12:00 PM" }));
    fireEvent.click(screen.getByRole("button", { name: "Send my request" }));
    expect(screen.getByRole("alert")).toHaveTextContent("We are closed on that day.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("my bookings", () => {
  it("shows nothing bookable while every place is closed", () => {
    const sample = sampleBookings();
    const page = view(sampleBookings({ venues: sample.venues.map((venue) => ({ ...venue, open: false })), rooms: [], stays: [], tables: [], waits: [] }));
    expect(screen.getByRole("heading", { level: 2, name: "Nothing can be booked in the app yet" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Ask for/ })).toBeNull();
    expect(page).toHaveTextContent("You have no bookings yet.");
  });

  it("cancels only after a second tap, with what the screen showed", async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true }));
    view(sampleBookings());
    fireEvent.click(screen.getByRole("button", { name: "Cancel this stay" }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/portal/bookings/stays/s1/cancel");
    expect(sent()).toEqual({ expected: "free" });
  });

  it("warns clearly when cancelling loses points", () => {
    view(sampleBookings({ stays: [{ ...sampleBookings().stays[0], cancel: "late" }] }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel this stay" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Warning: if you cancel now, you will lose 1,000 points.");
    expect(screen.getByRole("button", { name: "Yes, cancel and lose the points" })).toBeInTheDocument();
  });

  it("says that money was already paid, in the question and after the stay ended", () => {
    const paid = { ...sampleBookings().stays[0], moneyNights: 1, moneyCentavos: 150_000, moneyPaid: true };
    const note = "You already paid ₱1,500. AFhomes staff will contact you about it.";
    const before = view(sampleBookings({ stays: [paid] }));
    expect(before).toHaveTextContent("You pay₱1,500");
    fireEvent.click(screen.getByRole("button", { name: "Cancel this stay" }));
    expect(screen.getByRole("alert")).toHaveTextContent(`Cancel this stay? You will not lose any points. ${note}`);
    cleanup();

    const after = view(sampleBookings({ stays: [{ ...paid, status: "cancelled", cancel: null }] }));
    expect(after).toHaveTextContent(note);
    expect(after).toHaveTextContent("You paid₱1,500");
    expect(after).not.toHaveTextContent("You pay₱1,500");
    cleanup();
    for (const change of [{ status: "completed" as const, cancel: null }, { moneyPaid: false, status: "cancelled" as const, cancel: null }]) {
      expect(view(sampleBookings({ stays: [{ ...paid, ...change }] }))).not.toHaveTextContent("will contact you");
      cleanup();
    }
  });

  it("can still cancel with a stopped card, but asks for nothing new", () => {
    view(sampleBookings({ blocked: "card" }), "en", sampleOverview({ notice: "hold" }));
    expect(screen.queryByRole("link", { name: /Ask for/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel this stay" })).toBeInTheDocument();
  });

  it.each(["en", "fil"] as const)("has one heading on each booking page (%s)", (language) => {
    const t = portalTranslate(language);
    const props = { overview: sampleOverview(), t, language, size: "normal" as const, now: new Date(), bookings: sampleBookings() };
    for (const page of [<BookingsView key="a" {...props} />, <StayRequestView key="b" {...props} />, <TableRequestView key="c" {...props} />]) {
      const { container } = render(page);
      expect(container.querySelectorAll("h1")).toHaveLength(1);
      if (language === "fil") expect(container).not.toHaveTextContent(/Cancel this|Ask for|Send my request|Coming up|Day you arrive/);
      cleanup();
    }
  });
});
