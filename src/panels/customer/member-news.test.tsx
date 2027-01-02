import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { PortalMessage } from "@/modules/customer-portal/messages";
import { portalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage, PortalOverview } from "@/modules/customer-portal/types";
import { PageLink } from "./page-link";
import { sampleOverview } from "./sample.fixture";
import { MessagesView } from "./views/messages-view";
import { PlacesView } from "./views/places-view";

const refresh = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ current: {} as { refresh: () => void } }));
router.current.refresh = refresh;
vi.mock("next/navigation", () => ({ useRouter: () => router.current, redirect: vi.fn() }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  refresh.mockReset();
  fetchMock.mockReset().mockResolvedValue(new Response('{"ok":true}'));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const props = (language: PortalLanguage, overview: PortalOverview = sampleOverview()) => ({ overview, t: portalTranslate(language), language, size: "normal" as const, now: new Date("2027-06-01T01:00:00Z") });
const messages: PortalMessage[] = [
  { id: "stay:confirmed:s", on: "2027-06-01", unread: true, fact: { kind: "stay", status: "confirmed", place: "AFhomes Smart Wellness Hotel", from: "2027-06-15", to: "2027-06-17" } },
  { id: "table:declined:t", on: "2027-05-31", unread: true, fact: { kind: "table", status: "declined", place: "ALM Japanese Restaurant", date: "2027-06-10", time: "18:00" } },
  { id: "offer:w", on: "2027-05-31", unread: false, fact: { kind: "offer", place: "AFhomes Smart Wellness Hotel", night: "2027-06-20", until: "2027-06-02T01:00:00Z" } },
  { id: "bill:p", on: "2027-05-30", unread: false, fact: { kind: "bill", grossCentavos: 2_000_050, place: null } },
  { id: "receipt:r", on: "2027-05-29", unread: false, fact: { kind: "receipt", number: "OR 5", reason: "duplicate" } },
  { id: "lapsed:x", on: "2027-05-28", unread: false, fact: { kind: "lapsed", place: "ALM Japanese Restaurant", date: "2027-05-27" } },
  { id: "points:e", on: "2027-05-28", unread: false, fact: { kind: "points", points: 10000 } },
  { id: "card_ends:2027-08-01", on: "2027-05-03", unread: false, fact: { kind: "card_ends", on: "2027-08-01" } },
];

describe("messages", () => {
  it("says each one in plain words and leads to its page", () => {
    render(<MessagesView {...props("en")} messages={messages} />);
    const links = screen.getAllByRole("link");
    const expected = [
      ["Your stay at AFhomes Smart Wellness Hotel from June 15, 2027 to June 17, 2027 is confirmed.", "/customer/bookings"],
      ["We are sorry. We have no table at ALM Japanese Restaurant on June 10, 2027, 6:00 PM.", "/customer/bookings"],
      ["A room is free at AFhomes Smart Wellness Hotel on June 20, 2027.", "/customer/bookings"],
      ["We approved your bill of ₱20,000.50 from AFhomes.", "/customer/purchases"],
      ["We could not add your receipt OR 5.This receipt is already recorded.", "/customer/purchases"],
      ["We did not answer your request at ALM Japanese Restaurant for May 27, 2027 in time.", "/customer/bookings"],
      ["10,000 points arrived on your card.", "/customer/points"],
      ["Your card is valid until August 1, 2027.", "/customer/card"],
    ];
    expect(links).toHaveLength(expected.length);
    expected.forEach(([words, href], index) => {
      expect(links[index]).toHaveTextContent(words);
      expect(links[index]).toHaveAttribute("href", href);
    });
  });

  it("marks only the new ones as seen, once, and keeps their sign while the page is open", async () => {
    const { rerender } = render(<MessagesView {...props("en")} messages={messages} />);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/portal/messages");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({ seen: ["stay:confirmed:s", "table:declined:t"] });
    rerender(<MessagesView {...props("en")} messages={messages.map((message) => ({ ...message, unread: false }))} />);
    expect(screen.getAllByText("New")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks nothing when all were seen, and does not loop when the server refuses", async () => {
    render(<MessagesView {...props("fil")} messages={messages.slice(2)} />);
    expect(screen.queryByText("Bago")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    cleanup();
    fetchMock.mockResolvedValue(new Response("{}", { status: 409 }));
    render(<MessagesView {...props("fil")} messages={messages} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getAllByText("Bago")).toHaveLength(2);
  });

  it("says so when there are none, and shows the number on the way in", () => {
    render(<MessagesView {...props("fil")} messages={[]} />);
    expect(screen.getByText(/Wala pa po kayong mensahe/)).toBeInTheDocument();
    render(<PageLink href="/customer/messages" badge="2 new">Messages</PageLink>);
    expect(screen.getByRole("link", { name: "Messages 2 new" })).toBeInTheDocument();
  });
});

describe("places and services", () => {
  const card = (name: string) => within(screen.getByRole("region", { name }));

  it("shows only the restaurant as open, and promises nothing at the others", () => {
    render(<PlacesView {...props("en")} bookable={[]} />);
    expect(card("AFhomes ALM Japanese Restaurant").getByText("Open now")).toBeInTheDocument();
    expect(screen.getAllByText("Architectural rendering")).toHaveLength(3);
    for (const [name, status] of [["AFhomes Smart Wellness Hotel", "Opening soon"], ["AFhomes Hotspring & Ecofarm Resort", "Being built"]]) {
      const place = card(name);
      for (const words of [status, "When it opens", "Architectural rendering"]) expect(place.getByText(words)).toBeInTheDocument();
      expect(place.queryByText("Open now")).not.toBeInTheDocument();
    }
    expect(screen.getByText("25% off food, rooms and services")).toBeInTheDocument();
    expect(screen.getByText("Items already on sale")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Rooms and tables" })).not.toBeInTheDocument();
  });

  it("offers a request only where an Administrator opened the place, and never to a stopped card", () => {
    render(<PlacesView {...props("en")} bookable={["hotel"]} />);
    const hotel = card("AFhomes Smart Wellness Hotel");
    expect(hotel.getByText("Open now")).toBeInTheDocument();
    expect(hotel.queryByText(/no opening date/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Rooms and tables" })).toHaveLength(1);
    cleanup();
    render(<PlacesView {...props("fil", sampleOverview({ notice: "hold", cardCode: null }))} bookable={["hotel", "alm"]} />);
    expect(screen.queryByRole("link", { name: "Kuwarto at mesa" })).not.toBeInTheDocument();
  });

  it("does not invent a discount the contract does not state", () => {
    render(<PlacesView {...props("en", sampleOverview({ member: { ...sampleOverview().member, discountPercent: null } }))} bookable={[]} />);
    expect(screen.queryByText(/% off/)).not.toBeInTheDocument();
    expect(screen.getByText("Please call us about your discount")).toBeInTheDocument();
  });
});
