import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WrongAddress } from "@/panels/customer/wrong-address";
import * as home from "./(member)/page";
import * as unknown from "./(member)/[...rest]/page";
import * as bookings from "./(member)/bookings/page";
import * as roomRequest from "./(member)/bookings/room/page";
import * as tableRequest from "./(member)/bookings/table/page";
import * as buy from "./(member)/buy/page";
import * as card from "./(member)/card/page";
import * as claim from "./(member)/claim/page";
import * as history from "./(member)/history/page";
import * as messages from "./(member)/messages/page";
import * as places from "./(member)/places/page";
import * as plan from "./(member)/plan/page";
import * as points from "./(member)/points/page";
import * as profile from "./(member)/profile/page";
import * as purchases from "./(member)/purchases/page";
import * as receipt from "./(member)/receipt/page";
import * as tour from "./(member)/tour/page";
import * as years from "./(member)/years/page";
import * as activate from "./activate/page";
import * as signIn from "./sign-in/page";
import * as family from "./family/(inside)/page";
import * as familyPlaces from "./family/(inside)/places/page";
import * as familyActivate from "./family/activate/page";
import * as familySignIn from "./family/sign-in/page";

const saved = vi.hoisted(() => ({ language: "fil" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: saved.language }) }), headers: async () => ({ get: () => null }) }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-receipts", () => ({ receiptPlaces: vi.fn() }));
vi.mock("@/server/services/booking-member", () => ({ loadMemberBookings: vi.fn(), bookablePlaces: vi.fn() }));
vi.mock("@/server/services/portal-messages", () => ({ loadMessages: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));
vi.mock("@/server/auth/family-session", () => ({ currentFamilySession: vi.fn(), familyAppOn: () => true }));
vi.mock("@/server/services/family-view", () => ({ loadFamilyOverview: vi.fn() }));

afterEach(cleanup);

describe("member page titles", () => {
  const pages = { home, card, points, years, history, purchases, profile, signIn, activate, unknown, buy, claim, receipt, bookings, roomRequest, tableRequest, messages, places, plan, tour, family, familyPlaces, familySignIn, familyActivate };
  const titles = {
    en: ["Home", "My card", "My points", "Points each year", "Points history", "My purchases", "My profile", "Sign in", "Open my app", "Page not found", "What will I pay?", "Claim my points", "Send a receipt", "My bookings", "Ask for a room", "Ask for a table", "Messages", "Places and services", "Plan a visit", "Look around", "Second cardholder", "Places and services", "Sign in", "Open my app"],
    fil: ["Home", "Card ko", "Points ko", "Points bawat taon", "Kasaysayan ng points", "Mga nabili ko", "Profile ko", "Mag-sign in", "Buksan ang app ko", "Hindi makita ang page", "Magkano ang babayaran ko?", "Kunin ang points ko", "Magpadala ng resibo", "Mga booking ko", "Humiling ng kuwarto", "Humiling ng mesa", "Mga mensahe", "Mga lugar at serbisyo", "Magplano ng punta", "Silipin ang mga lugar", "Pangalawang may-ari ng card", "Mga lugar at serbisyo", "Mag-sign in", "Buksan ang app ko"],
  };
  it.each(["en", "fil"] as const)("are in the member's language (%s)", async (language) => {
    saved.language = language;
    const found = await Promise.all(Object.values(pages).map((page) => page.generateMetadata()));
    expect(found.map(({ title }) => title)).toEqual(titles[language]);
  });
});

it("sends a member with a wrong address back to Home, never to the staff pages", async () => {
  saved.language = "fil";
  render(await WrongAddress());
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hindi makita ang page");
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/customer", "tel:+639604316867"]);
});
