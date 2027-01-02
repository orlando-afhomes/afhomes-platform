import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { portalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage, PortalOverview } from "@/modules/customer-portal/types";
import type { MemberBookings } from "@/modules/booking/types";
import { sampleBookings } from "./booking.fixture";
import { openPage } from "./portal-call";
import { sampleOverview } from "./sample.fixture";
import { SignOutButton } from "./sign-out";
import { HomeView } from "./views/home-view";
import { PlacesView } from "./views/places-view";
import { PlanView } from "./views/plan-view";
import { TourView } from "./views/tour-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), redirect: vi.fn() }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));
vi.mock("./portal-call", async (original) => ({ ...(await original<typeof import("./portal-call")>()), openPage: vi.fn() }));

const KEY = "afhomes_visit_plan";
const fetchMock = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset().mockImplementation(async () => new Response('{"ok":true}'));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const props = (language: PortalLanguage = "en", overview: PortalOverview = sampleOverview()) => ({ overview, t: portalTranslate(language), language, size: "normal" as const, now: new Date("2027-06-01T01:00:00Z") });
const planner = (change: Partial<MemberBookings> = {}, language: PortalLanguage = "en") => render(<PlanView {...props(language)} bookings={sampleBookings(change)} />);
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const place = (name: string) => within(screen.getByRole("region", { name }));

describe("the visit planner", () => {
  it("shows what is open on the day, with links that carry the day, and sends nothing", () => {
    planner();
    expect(screen.getByRole("status")).toHaveTextContent("Choose a day first.");
    set("Day", "2027-06-15");
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("June 15, 2027");
    expect(status).toHaveTextContent("You have 20,000 points for this kind of day.");
    expect(place("AFhomes ALM Japanese Restaurant").getByRole("link", { name: "Ask for a table" })).toHaveAttribute("href", "/customer/bookings/table?date=2027-06-15");
    expect(place("AFhomes Smart Wellness Hotel").getByRole("link", { name: "Ask for a room" })).toHaveAttribute("href", "/customer/bookings/room?date=2027-06-15");
    expect(place("AFhomes Hotspring & Ecofarm Resort").getByText("Being built")).toBeInTheDocument();
    expect(status).not.toHaveTextContent("Your guests may need to pay");
    set("People", "4");
    expect(status).toHaveTextContent("No single room fits 4 people");
    expect(status).toHaveTextContent("Your guests may need to pay at the entrance.");
    expect(place("AFhomes Smart Wellness Hotel").getByRole("link", { name: "Rooms and tables" })).toHaveAttribute("href", "/customer/bookings");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for a right number of people, and keeps the last good one", () => {
    planner();
    set("Day", "2027-06-15");
    for (const wrong of ["", "0", "21", "1.5"]) {
      set("People", wrong);
      expect(screen.getByRole("alert")).toHaveTextContent("Type how many people, from 1 to 20.");
      expect(screen.queryByRole("link", { name: "Ask for a room" })).not.toBeInTheDocument();
    }
    expect(JSON.parse(window.localStorage.getItem(KEY)!)).toMatchObject({ people: 1 });
    set("People", "2");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the plan on this phone until the member clears it", () => {
    planner();
    set("Day", "2027-06-15");
    set("People", "3");
    fireEvent.click(screen.getByRole("checkbox", { name: "My VIP card" }));
    cleanup();
    planner();
    expect(screen.getByLabelText("Day")).toHaveValue("2027-06-15");
    expect(screen.getByLabelText("People")).toHaveValue(3);
    expect(screen.getByRole("checkbox", { name: "My VIP card" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Clear my plan" }));
    expect(screen.getByLabelText("Day")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "My VIP card" })).not.toBeChecked();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("still works when the phone refuses to keep anything", () => {
    for (const method of ["getItem", "setItem", "removeItem"] as const) vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error("refused"); });
    planner({}, "fil");
    set("Araw", "2027-06-12");
    expect(screen.getByRole("status")).toHaveTextContent("Holiday po ito (Independence Day).");
    fireEvent.click(screen.getByRole("button", { name: "Burahin ang plano ko" }));
    expect(screen.getByRole("status")).toHaveTextContent("Pumili po muna ng araw.");
  });

  it("is removed from a shared phone at sign-out", async () => {
    window.localStorage.setItem(KEY, '{"day":"2027-06-15"}');
    render(<SignOutButton text={{ signOut: "Sign out", noInternet: "No internet", serverError: "Error" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(openPage).toHaveBeenCalledWith("/customer/sign-in"));
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("explains a full list of stays, a first stay and a missing discount", () => {
    render(<PlanView {...props("en", sampleOverview({ member: { ...sampleOverview().member, discountPercent: null } }))} bookings={sampleBookings({ blocked: "limit_stays", points: { weekday: 7000, weekend: 3000, firstStay: true } })} />);
    set("Day", "2027-06-15");
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("You already have 3 stays waiting or confirmed.");
    expect(status).toHaveTextContent("Your first points arrive when you check in.");
    expect(status).toHaveTextContent("Please call us about your discount");
    expect(screen.queryByRole("link", { name: "Ask for a room" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ask for a table" })).toBeInTheDocument();
  });

  it("plans nothing for a card that cannot be used", () => {
    render(<PlanView {...props("en", sampleOverview({ notice: "stopped", cardCode: null }))} bookings={null} />);
    expect(screen.getByText("Please call us before you use your card.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Day")).not.toBeInTheDocument();
    for (const change of [{ blocked: "card" as const }, { window: null }]) {
      cleanup();
      planner(change);
      expect(screen.queryByLabelText("Day")).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Call AFhomes/ })).toBeInTheDocument();
    }
  });
});

describe("the picture tour", () => {
  it("labels every picture as a drawing and gives each one a caption", () => {
    render(<TourView {...props()} bookable={["hotel"]} />);
    const figures = screen.getAllByRole("figure");
    expect(figures).toHaveLength(15);
    for (const figure of figures) {
      expect(within(figure).getByText("Architectural rendering")).toBeInTheDocument();
      expect(figure.querySelector("figcaption")?.textContent?.trim()).toBeTruthy();
      expect(figure.querySelector("img")).toHaveAttribute("loading", "lazy");
    }
    expect(place("AFhomes Smart Wellness Hotel").getByText("Open now")).toBeInTheDocument();
    expect(place("AFhomes Hotspring & Ecofarm Resort").getByText("Being built")).toBeInTheDocument();
  });

  it("jumps to each place and leads back to what it offers", () => {
    const { container } = render(<TourView {...props("fil")} bookable={[]} />);
    const jumps = within(screen.getByRole("navigation", { name: "Silipin ang mga lugar" })).getAllByRole("link").map((link) => link.getAttribute("href")!);
    expect(jumps).toEqual(["#tour-alm", "#tour-hotel", "#tour-resort"]);
    for (const jump of jumps) expect(container.querySelector(jump)).not.toBeNull();
    expect(screen.getByText("Palaruan ng mga bata")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tingnan ang mga puwedeng gawin" })).toHaveAttribute("href", "/customer/places");
  });
});

it("links to the planner from Home and to the tour from the places", () => {
  render(<HomeView {...props()} />);
  expect(screen.getByRole("link", { name: "Plan a visit" })).toHaveAttribute("href", "/customer/plan");
  cleanup();
  render(<PlacesView {...props()} bookable={[]} />);
  expect(screen.getByRole("link", { name: "Look around" })).toHaveAttribute("href", "/customer/tour");
});
