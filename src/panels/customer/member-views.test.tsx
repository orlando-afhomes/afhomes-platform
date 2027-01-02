import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { portalTranslate, PORTAL_TEXT } from "@/modules/customer-portal/text";
import type { PortalCardNotice, PortalLanguage, PortalOverview } from "@/modules/customer-portal/types";
import type { ViewProps } from "./member-screen";
import { NoticeBand } from "./notice-band";
import { sampleOverview } from "./sample.fixture";
import { BuyView } from "./views/buy-view";
import { CardView } from "./views/card-view";
import { ClaimView } from "./views/claim-view";
import { greetingKey, HomeView } from "./views/home-view";
import { HistoryView, PurchasesView } from "./views/list-views";
import { PointsView } from "./views/points-view";
import { ProfileView } from "./views/profile-view";
import { ReceiptView } from "./views/receipt-view";
import { YearsView } from "./views/years-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), redirect: vi.fn() }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));

afterEach(cleanup);

type View = (props: ViewProps) => React.ReactNode;
const Receipt: View = (props) => <ReceiptView {...props} places={[{ id: "v1", name: "ALM Japanese Restaurant" }]} dates={{ from: "2026-03-15", to: "2027-06-01" }} />;
const VIEWS = { HomeView, PointsView, CardView, YearsView, HistoryView, PurchasesView, ProfileView, BuyView, ClaimView, ReceiptView: Receipt };

function show(View: View, given: PortalOverview = sampleOverview(), language: PortalLanguage = "en") {
  // The server sends no code for a card that cannot be used.
  const overview = given.notice ? { ...given, cardCode: null } : given;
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
  const cases: [Exclude<PortalCardNotice, null>, string, string][] = [["hold", "Your card is on hold", "On hold"], ["suspended", "Your card is suspended", "Suspended"], ["expired", "Your card has expired", "Expired"], ["stopped", "Your card is stopped", "Stopped"]];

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
    const words = notice === "expired" ? "Was valid until" : "Valid until";
    expect(page.querySelector(".member-vip")).toHaveTextContent(`${words} March 15, 2046`);
    expect(page.querySelector(".member-facts")).toHaveTextContent(`${words}March 15, 2046`);
    expect(page).not.toHaveTextContent(/Good until|this QR code|bank card/);
    expect(screen.queryByRole("img", { name: "Your QR code" })).toBeNull();
    expect(page).toHaveTextContent("Please call us before you use your card.");
  });
});

describe("the card", () => {
  it("shows the name, number, dates, the QR code and the steps at the counter", () => {
    const page = show(CardView);
    expect(page.querySelector(".member-vip--gold")).toHaveTextContent("Rosa Maria Santos26031500012G1C01SValid until March 15, 2046");
    expect(screen.getByRole("img", { name: "Your QR code" })).toBeInTheDocument();
    expect(page.querySelector(".member-qr")).toHaveTextContent("Rosa Maria Santos26031500012G1C01S");
    expect([...page.querySelectorAll(".member-steps li")].map((step) => step.textContent)).toEqual([
      "Show your VIP card, this QR code and a valid photo ID to our staff before you pay.",
      "Our staff take 25% off your bill. Taxes, tips and sale items have no discount.",
      "Pay in cash, by bank card or by e-wallet, and keep your receipt.",
    ]);
    // The code comes before the details, so a phone shows it without a long scroll.
    expect(page.querySelector(".member-qr")!.compareDocumentPosition(page.querySelector(".member-facts")!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(page).toHaveTextContent("Card picked upMarch 20, 2026");
  });

  it("links to the bill being checked and to the price page", () => {
    show(CardView);
    expect(screen.getByRole("link", { name: "We are checking ₱5,500.50 from May 2, 2027" })).toHaveAttribute("href", "/customer/purchases");
    expect(screen.getByRole("link", { name: "What will I pay?" })).toHaveAttribute("href", "/customer/buy");
    cleanup();
    show(CardView, sampleOverview({ purchases: [] }));
    expect(screen.queryByRole("link", { name: /We are checking/ })).toBeNull();
  });

  it("names no discount when the contract does not state one", () => {
    const page = show(CardView, sampleOverview({ member: { ...sampleOverview().member, discountPercent: null } }));
    expect(page.querySelectorAll(".member-steps li")).toHaveLength(2);
    expect(page).not.toHaveTextContent(/%|discount/);
  });
});

it("words the last date of the card as the last valid day in Filipino too", () => {
  const page = show(CardView, sampleOverview(), "fil");
  expect(page.querySelector(".member-vip")).toHaveTextContent("May bisa hanggang Marso 15, 2046");
  expect(page.querySelector(".member-facts")).toHaveTextContent("May bisa hanggangMarso 15, 2046");
  expect(page).not.toHaveTextContent("Magagamit hanggang");
});

it("shows only the plain corner of the card art, in the size it is drawn", () => {
  const art = (View: View) => show(View).querySelector(".member-vip__art")!;
  expect(decodeURIComponent(art(CardView).getAttribute("src")!)).toContain("/images/cards/gold-foil.webp");
  expect(art(CardView)).toHaveAttribute("sizes", "(min-width: 62rem) 24rem, 16rem");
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

  it("says in words what happened to points that were used, returned or lost, and where", () => {
    const line = { date: "2026-12-20", weekend: 0, year: null, place: "Spa", reference: "VS-1" };
    const events = [{ ...line, id: "a", kind: "returned" as const, weekday: 500 }, { ...line, id: "b", kind: "used" as const, weekday: -500 }, { ...line, id: "c", kind: "lost" as const, weekday: -200 }];
    const rows = [...show(HistoryView, sampleOverview({ events })).querySelectorAll(".member-rows__item")].map((row) => row.textContent);
    expect(rows[0]).toMatch(/Points returned to you.*Spa · VS-1.*\+500/);
    expect(rows[1]).toMatch(/You used points.*−500/);
    expect(rows[2]).toMatch(/Points lost.*−200/);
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

describe("points that wait to be claimed", () => {
  const claim = { weekday: 8000, weekend: 2000, total: 10000, years: [1], auto: false };

  it.each([["home", HomeView], ["points", PointsView]])("the %s page shows the gold way to them beside the balance without them", (_name, View) => {
    const page = show(View, sampleOverview({ claim }));
    expect(page.querySelector(".member-figure__total")).toHaveTextContent("25,000 points");
    expect(screen.getByRole("link", { name: "10,000 points are ready to claim" })).toHaveAttribute("href", "/customer/claim");
    cleanup();
    show(View);
    expect(screen.queryByRole("link", { name: /ready to claim/ })).toBeNull();
  });

  it.each([["home", HomeView], ["points", PointsView]])("the %s page never shows zero when every point waits", (_name, View) => {
    const { points } = sampleOverview();
    const page = show(View, sampleOverview({ claim, points: { ...points, weekday: 0, weekend: 0, total: 0 } }));
    expect(page.querySelector(".member-figure")).toHaveTextContent("Your points have arrived10,000 points");
    expect(page).toHaveTextContent("8,000");
    expect([...page.querySelectorAll(".member-kinds__amount, .member-figure dd")].map((node) => node.textContent)).not.toContain("0");
  });
});

describe("purchases that open", () => {
  const bill = (page: HTMLElement, index: number) => page.querySelectorAll("details")[index] as HTMLElement;

  it("shows the parts of each bill, and only the parts there are", () => {
    const page = show(PurchasesView);
    expect(page.querySelectorAll("details > summary")).toHaveLength(3);
    expect(bill(page, 0)).toHaveTextContent("Receipt numberSPB-20270502-0001Whole bill₱6,000.50Part that does not count₱500Part that counts₱5,500.50");
    expect(bill(page, 1)).toHaveTextContent("Whole bill₱20,000Part that counts₱20,000Refund−₱1,000");
    expect(bill(page, 1)).not.toHaveTextContent("Part that does not count");
    expect(bill(page, 2)).toHaveTextContent("Receipt numberNot recorded yet");
    expect(bill(page, 2)).toHaveTextContent("Part that counts₱0This bill does not count toward your points.");
  });

  it("shows where the check is only for a bill being checked, and promises counting only inside a gift year", () => {
    const steps = (page: HTMLElement) => [...page.querySelectorAll(".member-rail li")].map((step) => step.textContent);
    const page = show(PurchasesView);
    expect(steps(page)).toEqual(["You paid", "2We check it", "3It counts"]);
    expect(page.querySelector(".member-rail [aria-current]")).toHaveTextContent("We check it");
    cleanup();
    expect(steps(show(PurchasesView, sampleOverview({ gifts: [] })))).toEqual(["You paid", "2We check it"]);
  });

  it.each([
    ["en", "not_found", "We could not find this receipt in our records."], ["en", "duplicate", "This receipt is already recorded."], ["en", "not_eligible", "This kind of purchase does not count"],
    ["fil", "not_found", "Hindi namin makita ang resibong ito"], ["fil", "duplicate", "Naitala na po ang resibong ito."], ["fil", "not_eligible", "Hindi bilang sa points ang ganitong uri"],
  ] as const)("lists sent receipts first, with the reason in words (%s, %s)", (language, reason, words) => {
    const receipt = { id: "r1", date: "2027-05-20", place: "Hotel Spa", number: "OR 20177", grossCentavos: 120_000, status: "sent" as const, reason: null };
    const page = show(PurchasesView, sampleOverview({ receipts: [receipt, { ...receipt, id: "r2", status: "declined", reason }] }), language);
    const rows = [...page.querySelectorAll(".member-rows__item")].map((row) => row.textContent);
    expect(rows[0]).toContain("Hotel Spa");
    expect(rows[0]).toContain("OR 20177");
    expect(rows[0]).toContain(PORTAL_TEXT.receiptChecking[language]);
    expect(rows[1]).toContain(PORTAL_TEXT.receiptDeclined[language]);
    expect(rows[1]).toContain(words);
    expect(rows[2]).toContain("ALM Japanese Restaurant");
  });

  it("offers to send a receipt, but not for a stopped card", () => {
    show(PurchasesView);
    expect(screen.getByRole("link", { name: "Send a receipt" })).toHaveAttribute("href", "/customer/receipt");
    cleanup();
    show(PurchasesView, sampleOverview({ notice: "hold" }));
    expect(screen.queryByRole("link", { name: "Send a receipt" })).toBeNull();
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
