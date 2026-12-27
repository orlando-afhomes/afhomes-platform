import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WrongAddress } from "@/panels/customer/wrong-address";
import * as home from "./(member)/page";
import * as unknown from "./(member)/[...rest]/page";
import * as card from "./(member)/card/page";
import * as history from "./(member)/history/page";
import * as points from "./(member)/points/page";
import * as profile from "./(member)/profile/page";
import * as purchases from "./(member)/purchases/page";
import * as years from "./(member)/years/page";
import * as activate from "./activate/page";
import * as signIn from "./sign-in/page";

const saved = vi.hoisted(() => ({ language: "fil" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: saved.language }) }), headers: async () => ({ get: () => null }) }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));

afterEach(cleanup);

describe("member page titles", () => {
  const pages = { home, card, points, years, history, purchases, profile, signIn, activate, unknown };
  const titles = {
    en: ["Home", "My card", "My points", "Points each year", "Points history", "My purchases", "My profile", "Sign in", "Open my app", "Page not found"],
    fil: ["Home", "Card ko", "Points ko", "Points bawat taon", "Kasaysayan ng points", "Mga nabili ko", "Profile ko", "Mag-sign in", "Buksan ang app ko", "Hindi makita ang page"],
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
