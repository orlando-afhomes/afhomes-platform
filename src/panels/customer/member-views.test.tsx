import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { portalTranslate, PORTAL_TEXT } from "@/modules/customer-portal/text";
import type { PortalLanguage, PortalNotice, PortalOverview } from "@/modules/customer-portal/types";
import type { ViewProps } from "./member-screen";
import { NoticeBand } from "./notice-band";
import { sampleOverview } from "./sample.fixture";
import { CardView } from "./views/card-view";
import { greetingKey, HomeView } from "./views/home-view";
import { HistoryView, PurchasesView } from "./views/list-views";
import { PointsView } from "./views/points-view";
import { ProfileView } from "./views/profile-view";
import { YearsView } from "./views/years-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), redirect: vi.fn() }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));

afterEach(cleanup);

const VIEWS = { HomeView, PointsView, CardView, YearsView, HistoryView, PurchasesView, ProfileView };
type View = (props: ViewProps) => React.ReactNode;

function show(View: View, overview: PortalOverview = sampleOverview(), language: PortalLanguage = "en") {
  const t = portalTranslate(language);
  return render(<><NoticeBand notice={overview.notice} t={t} /><View overview={overview} t={t} language={language} size="normal" now={new Date("2027-06-01T01:00:00Z")} /></>).container;
}

describe("member home", () => {
  it("greets by Manila time", () => {
    expect(greetingKey(new Date("2027-06-01T01:00:00Z"))).toBe("morning");
    expect(greetingKey(new Date("2027-06-01T04:00:00Z"))).toBe("afternoon");
    expect(greetingKey(new Date("2027-06-01T10:00:00Z"))).toBe("evening");
    expect(greetingKey(new Date("2027-06-01T17:00:00Z"))).toBe("evening");
  });

  it("shows the points, this year's progress, the card and the latest records", () => {
    const page = show(HomeView);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Good morning, Rosa");
    expect(page).toHaveTextContent("Gold VIP member since March 2026");
    expect(page).toHaveTextContent("25,000 points");
    expect(screen.getByRole("img", { name: "Counted ₱20,000 of ₱50,000. Being checked: ₱5,500.50." })).toBeInTheDocument();
    expect(page).toHaveTextContent("Spend ₱30,000 more by March 20, 2028 to get 25,000 points.");
    expect(screen.getByRole("link", { name: "Show my card" })).toHaveAttribute("href", "/customer/card");
    expect(screen.getByRole("link", { name: /Call AFhomes/ })).toHaveAttribute("href", "tel:+639604316867");
  });

  it("shows only the latest three of each record", () => {
    const one = sampleOverview();
    const purchases = Array.from({ length: 5 }, (_, index) => ({ ...one.purchases[0], id: `p${index}`, place: `Place ${index}` }));
    show(HomeView, sampleOverview({ purchases }));
    expect(screen.getByText("Place 2")).toBeInTheDocument();
    expect(screen.queryByText("Place 3")).toBeNull();
  });

  it("says the bills are being checked, or that the goal is reached, instead of asking for more", () => {
    const { gifts } = sampleOverview();
    const year2 = (change: Partial<(typeof gifts)[number]>) => sampleOverview({ gifts: gifts.map((gift) => (gift.year === 2 ? { ...gift, ...change } : gift)) });
    expect(show(HomeView, year2({ pendingCentavos: 3_000_000 }))).toHaveTextContent("You have spent enough. We are checking your bills.");
    cleanup();
    expect(show(HomeView, year2({ approvedCentavos: 5_000_000, pendingCentavos: 0 }))).toHaveTextContent("You reached this year's goal! 25,000 points come about March 20, 2029.");
  });
});

describe("a year that needs no more spending", () => {
  it.each([
    ["received", "You already received this year's 25,000 points."],
    ["current", "25,000 points come about March 20, 2029."],
  ] as const)("a granted exception (%s) never asks for more spending", (status, words) => {
    const base = sampleOverview();
    const page = show(HomeView, { ...base, gifts: base.gifts.map((gift) => (gift.year === 2 ? { ...gift, status, goalNeeded: false } : gift)) });
    expect(page).toHaveTextContent(words);
    expect(page).not.toHaveTextContent(/Spend ₱|You reached/);
  });

  it("an expired card with no points promises none", () => {
    const page = show(PointsView, sampleOverview({ notice: "expired", currentYear: null, events: [], points: { state: "waiting", weekday: 0, weekend: 0, total: 0, firstPointsOn: null, goalNeeded: false, estimated: false } }));
    expect(page).not.toHaveTextContent("not here yet");
    expect(page.querySelector(".member-head")).toHaveTextContent("No points recorded.");
  });
});

describe("points states", () => {
  const none = { weekday: 0, weekend: 0, total: 0 };

  it("waiting: says when the first points come, as an estimate, and what it depends on", () => {
    const page = show(PointsView, sampleOverview({ events: [], points: { ...none, state: "waiting", firstPointsOn: "2028-03-20", goalNeeded: true, estimated: true } }));
    expect(page).toHaveTextContent("Your first points are not here yet");
    expect(page).toHaveTextContent("They come about March 20, 2028, once your counted spending for that gift year");
  });

  it.each([[true, "They come about March 20, 2028."], [false, "They come on March 20, 2028."]])("waiting for a gift that needs no more spending: names only the date (estimated %s)", (estimated, words) => {
    const page = show(PointsView, sampleOverview({ events: [], points: { ...none, state: "waiting", firstPointsOn: "2028-03-20", goalNeeded: false, estimated } }));
    expect(page).toHaveTextContent(words);
    expect(page.querySelector(".member-head")).not.toHaveTextContent(/spending|goal/);
  });

  it("unavailable: asks the member to call and shows no zero as if it were their balance", () => {
    const page = show(PointsView, sampleOverview({ events: [], gifts: [], currentYear: null, points: { ...none, state: "unavailable", firstPointsOn: null, goalNeeded: false, estimated: false } }));
    expect(page).toHaveTextContent("Please call us about your points");
    expect(page.querySelector(".member-kinds")).toBeNull();
    expect(screen.getByRole("link", { name: /Call AFhomes/ })).toBeInTheDocument();
  });
});

describe("a card that cannot be used", () => {
  const cases: [Exclude<PortalNotice, null>, string, string][] = [["hold", "Your card is on hold", "On hold"], ["suspended", "Your card is suspended", "Suspended"], ["expired", "Your card has expired", "Expired"]];

  it.each(cases)("%s: every page says so and offers the phone number", (notice, title) => {
    for (const View of Object.values(VIEWS)) {
      show(View, sampleOverview({ notice }));
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: /Call AFhomes/ }).length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it.each(cases)("%s: makes no promise about spending or dates", (notice) => {
    for (const View of [HomeView, PointsView, YearsView]) {
      const page = show(View, sampleOverview({ notice, points: { state: "waiting", weekday: 0, weekend: 0, total: 0, firstPointsOn: "2028-03-20", goalNeeded: true, estimated: true } }));
      expect(page).not.toHaveTextContent(/Spend ₱|Expected|come about|come on|You have\b/);
      cleanup();
    }
  });

  it.each(cases)("%s: the card page shows the state and no counter steps", (notice, _title, state) => {
    const page = show(CardView, sampleOverview({ notice }));
    expect(within(page.querySelector(".member-facts") as HTMLElement).getByText(state)).toBeInTheDocument();
    // On the card and in the list below it.
    const words = notice === "expired" ? "Expired on" : "Expires on";
    expect(page.querySelector(".member-vip")).toHaveTextContent(`${words} March 15, 2046`);
    expect(page.querySelector(".member-facts")).toHaveTextContent(`${words}March 15, 2046`);
    expect(page).not.toHaveTextContent(/Good until|Show both to our staff/);
  });
});

describe("the card", () => {
  it("shows the name, number, dates and the counter steps, and does not replace the real card", () => {
    const page = show(CardView);
    expect(page.querySelector(".member-vip--gold")).toHaveTextContent("Rosa Maria Santos26031500012G1C01SExpires on March 15, 2046");
    expect(page).toHaveTextContent("Bring your real VIP card and a valid ID.");
    expect(page).toHaveTextContent("It does not replace your card.");
    expect(page).toHaveTextContent("Card picked upMarch 20, 2026");
  });
});

it("words the last date of the card as an expiry date in Filipino too", () => {
  const page = show(CardView, sampleOverview(), "fil");
  expect(page.querySelector(".member-vip")).toHaveTextContent("Mag-e-expire sa Marso 15, 2046");
  expect(page.querySelector(".member-facts")).toHaveTextContent("Mag-e-expire saMarso 15, 2046");
  expect(page).not.toHaveTextContent("Magagamit hanggang");
});

it("shows only the plain corner of the card art, in the size it is drawn", () => {
  const art = (View: View) => show(View).querySelector(".member-vip__art")!;
  expect(decodeURIComponent(art(CardView).getAttribute("src")!)).toContain("/images/cards/gold-foil.webp");
  expect(art(CardView)).toHaveAttribute("sizes", "27rem");
  // The main picture of the card page is not lazy; the small one on Home is.
  expect(art(CardView)).not.toHaveAttribute("loading", "lazy");
  expect(art(HomeView)).toHaveAttribute("loading", "lazy");
});

describe("yearly gifts, history and purchases", () => {
  it("gives an expected date only to a year that can still bring points", () => {
    const { gifts } = sampleOverview();
    show(YearsView, sampleOverview({ gifts: [...gifts, { ...gifts[2], year: 4, status: "not_received" }, { ...gifts[2], year: 5, status: "on_hold" }] }));
    const year = (number: number) => screen.getByRole("heading", { name: `Year ${number}` }).closest("li")!;
    expect(year(1)).toHaveTextContent("Arrived on March 20, 2028");
    expect(year(2)).toHaveTextContent("ExpectedAbout March 20, 2029");
    expect(year(4)).toHaveTextContent("If a bill is missing, please call us.");
    expect(year(4)).not.toHaveTextContent("Expected");
    expect(year(5)).toHaveTextContent("Waiting, card on hold");
    expect(year(5)).not.toHaveTextContent("Expected");
  });

  it("names the right reason when a gift waits for a suspended card", () => {
    const gift = sampleOverview().gifts[2];
    expect(show(YearsView, sampleOverview({ notice: "suspended", gifts: [{ ...gift, status: "on_hold" }] }))).toHaveTextContent("Waiting, card suspended");
  });

  it("folds the far years away but keeps them on the page", () => {
    const gift = sampleOverview().gifts[2];
    const page = show(YearsView, sampleOverview({ gifts: Array.from({ length: 20 }, (_, index) => ({ ...gift, year: index + 1 })) }));
    expect(page.querySelectorAll(".member-years__item")).toHaveLength(20);
    expect(page.querySelectorAll("details .member-years__item")).toHaveLength(14);
  });

  it("marks points in and out with a sign", () => {
    const event = sampleOverview().events[0];
    const page = show(HistoryView, sampleOverview({ events: [{ ...event, id: "x", kind: "expired", weekday: -20000, weekend: -5000, year: null }, event] }));
    const rows = [...page.querySelectorAll(".member-rows__item")].map((row) => row.textContent);
    expect(rows[0]).toContain("Card expired");
    expect(rows[0]).toContain("−25,000");
    expect(rows[1]).toContain("You received points for year 1");
    expect(rows[1]).toContain("+25,000");
  });

  it("shows each purchase with its state in words, and any refund", () => {
    const rows = [...show(PurchasesView).querySelectorAll(".member-rows__item")].map((row) => row.textContent);
    expect(rows[0]).toContain("ALM Japanese Restaurant");
    expect(rows[0]).toContain("Being checked");
    expect(rows[1]).toContain("AFhomes");
    expect(rows[1]).toContain("Refunded: ₱1,000");
    expect(rows[2]).toContain("Not counted");
  });

  it("promises no first points when the card is stopped or the points are unavailable", () => {
    const { points } = sampleOverview();
    for (const View of [HomeView, PointsView, HistoryView]) {
      for (const change of [{ notice: "expired" as const }, { points: { ...points, state: "unavailable" as const } }]) {
        const page = show(View, sampleOverview({ events: [], ...change }));
        expect(page).toHaveTextContent("No points recorded.");
        expect(page).not.toHaveTextContent("Your first points will show here.");
        cleanup();
      }
    }
  });

  it("explains empty lists", () => {
    expect(show(HistoryView, sampleOverview({ events: [] }))).toHaveTextContent("Your first points will show here.");
    cleanup();
    expect(show(PurchasesView, sampleOverview({ purchases: [] }))).toHaveTextContent("Show your card each time you pay.");
  });
});

describe("both languages", () => {
  // Words that are the same in both languages or are data.
  const shared = new Set<string>(Object.values(PORTAL_TEXT).filter((text) => text.en === text.fil).map((text) => text.en));
  const english = Object.values(PORTAL_TEXT).map((text) => text.en).filter((text) => !shared.has(text) && !text.includes("{"));

  it.each(Object.entries(VIEWS))("%s shows no English sentence in Filipino", (_name, View) => {
    for (const notice of [null, "hold", "expired"] as const) {
      const page = show(View, sampleOverview({ notice }), "fil");
      const words = [...page.querySelectorAll("*")].flatMap((node) => [...node.childNodes].filter((child) => child.nodeType === 3).map((child) => child.textContent!.trim()).concat(node.getAttribute("aria-label") ?? []));
      expect(words.filter((word) => english.includes(word))).toEqual([]);
      expect(page.querySelectorAll("h1")).toHaveLength(1);
      cleanup();
    }
  });

  it("writes dates and greetings in Filipino", () => {
    const page = show(HomeView, sampleOverview(), "fil");
    expect(page).toHaveTextContent("Magandang umaga, Rosa");
    expect(page).toHaveTextContent("Gumastos pa ng ₱30,000 hanggang Marso 20, 2028 para makuha ang 25,000 points.");
  });
});
