import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { familyView, secondHolder } from "@/modules/customer-portal/family";
import { portalTranslate } from "@/modules/customer-portal/text";
import type { FamilyOverview, PortalLanguage } from "@/modules/customer-portal/types";
import { sampleOverview } from "./sample.fixture";
import { FamilyView } from "./views/family-view";
import { PlacesView } from "./views/places-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), redirect: vi.fn() }));
vi.mock("@/server/auth/family-session", () => ({ currentFamilySession: vi.fn() }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));
vi.mock("@/server/services/family-view", () => ({ loadFamilyOverview: vi.fn() }));

afterEach(cleanup);

const CODE = "AFVIP-1234567890";
const show = (overview: FamilyOverview, language: PortalLanguage = "en") =>
  render(<FamilyView overview={overview} t={portalTranslate(language)} language={language} size="normal" now={new Date("2027-06-01T01:00:00Z")} />).container;

describe("the second cardholder's page", () => {
  it("copies only the allowed fields", () => {
    const seen = familyView(sampleOverview(), CODE);
    expect(Object.keys(seen).sort()).toEqual(["currentYear", "gifts", "member", "notice", "points", "qr"]);
    expect(Object.keys(seen.member).sort()).toEqual(["discountPercent", "displayName", "firstName", "tier", "tierName", "validUntil", "vipNumber"]);
    expect(Object.keys(seen.points).sort()).toEqual(["state", "total", "weekday", "weekend"]);
    const base = sampleOverview();
    const checked = familyView({ ...base, notice: "hold", gifts: base.gifts.map((gift) => ({ ...gift, status: "checking" as const })) }, CODE);
    expect(JSON.stringify(checked)).not.toMatch(/checking|"hold"/);
    expect(JSON.stringify(seen)).not.toMatch(/centavos|photo|purchase|receipt/i);
  });

  it.each(["en", "fil"] as const)("shows the card, QR code and points, and no money or link to the main cardholder's pages (%s)", (language) => {
    const page = show(familyView(sampleOverview(), CODE), language);
    expect(page).toHaveTextContent("25,000");
    expect(page).not.toHaveTextContent("₱");
    expect(page.querySelector(".member-qr__code")).not.toBeNull();
    for (const link of screen.getAllByRole("link")) expect(link.getAttribute("href")).toMatch(/^(tel:|\/customer\/family)/);
  });

  it("shows no QR code for a card that cannot be used, and says so when no code was made", () => {
    expect(show(familyView(sampleOverview({ notice: "hold" }), CODE)).querySelector(".member-qr__code")).toBeNull();
    expect(screen.getByText("Please call us before you use your card.")).toBeInTheDocument();
    cleanup();
    show(familyView(sampleOverview(), null));
    expect(screen.getByText("Your QR code is not ready. Please ask our staff.")).toBeInTheDocument();
  });

  it("shows the places without a booking link", () => {
    render(<PlacesView overview={familyView(sampleOverview(), CODE)} t={portalTranslate("en")} bookable={["alm"]} asks={false} />);
    for (const link of screen.queryAllByRole("link")) expect(link.getAttribute("href")).toMatch(/^tel:/);
  });
});

describe("who the second cardholder is", () => {
  const person = { firstName: "Ana", lastName: "Reyes", dateOfBirth: "1961-02-03" } as never;
  it("needs a card level that allows one and a complete name", () => {
    expect(secondHolder(person, 1)).toMatchObject({ firstName: "Ana", birthDate: "1961-02-03" });
    expect(secondHolder(person, 0)).toBeNull();
    expect(secondHolder(person, undefined)).toBeNull();
    expect(secondHolder(null, 1)).toBeNull();
    expect(secondHolder({ firstName: "Ana", lastName: " " } as never, 1)).toBeNull();
  });
});
