import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { sampleOverview } from "./sample.fixture";
import { HomeSkeleton, PageSkeleton } from "./skeletons";
import { portalTranslate } from "@/modules/customer-portal/text";
import { PurchaseRows } from "./record-rows";

// jsdom has no layout, so these read the rules themselves. Real heights are measured in a browser.
const css = readFileSync("src/panels/customer/customer.css", "utf8");
const tokens = readFileSync("src/theme/tokens.css", "utf8");
const phone = css.slice(0, css.indexOf("@media (min-width: 40rem)"));
const rule = (selector: string) => phone.split(`${selector} {`)[1]!.split("}")[0]!;
const rem = (text: string, before: string) => Number(new RegExp(`${before}\\s*(-?[\\d.]+)rem`).exec(text)![1]);

afterEach(cleanup);

const light = (color: number[]) => color.map((value) => value / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index]!, 0);

describe("the photograph at the top of Home on a phone", () => {
  const shade = rule(".member-hero__scene::after");
  const offset = rem(rule(".member-hero__scene"), "inset:");

  it("is clear at the top", () => {
    expect(rem(shade, "transparent") + offset).toBeGreaterThanOrEqual(4);
  });

  it("is dark enough behind the first words, even where the picture is white", () => {
    const [red, green, blue, alpha] = /--color-member-photo-shade: rgba\(([^)]+)\)/.exec(tokens)![1]!.split(",").map(Number) as [number, number, number, number];
    const behind = [red, green, blue].map((value) => value * alpha + 255 * (1 - alpha));
    expect(1.05 / (light(behind) + 0.05)).toBeGreaterThanOrEqual(4.5);
    // The full shade is reached before the words start.
    expect(rem(shade, "var\\(--color-member-photo-shade\\)") + offset).toBeLessThanOrEqual(rem(rule(".member-hero__inner"), "padding:"));
  });
});

describe("skeletons", () => {
  it("give every block a height from the real page", () => {
    const pages = [<HomeSkeleton key="home" />, ...(["points", "card", "profile", "years", "history", "purchases", "buy", "claim", "receipt", "bookings", "tour", "plan", "stay", "table"] as const).map((of) => <PageSkeleton key={of} of={of} />)];
    for (const page of pages) {
      const { container } = render(page);
      const blocks = [...container.querySelectorAll(".member-skeleton")];
      expect(blocks.length).toBeGreaterThan(2);
      for (const block of blocks) expect(rule(`.${[...block.classList].at(-1)}`)).toMatch(/height|aspect-ratio/);
      cleanup();
    }
  });

  it("hold the help band of Home too", () => {
    expect(render(<HomeSkeleton />).container.querySelector(".member-help .member-skeleton")).not.toBeNull();
  });
});

describe("the claim celebration", () => {
  it("has no falling sparks for a member who asked for less motion", () => {
    const calm = css.split("@media (prefers-reduced-motion: reduce) {")[1]!;
    expect(calm).toMatch(/^\s*\.member-party__sparks { display: none; }/);
  });
});

describe("naming and colors", () => {
  it("takes every named color from the tokens", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("writes class names in kebab-case, also when they come from a status", () => {
    expect(css).not.toMatch(/\.member-[\w-]*[a-z]_[a-z]/);
    const { container } = render(<PurchaseRows purchases={sampleOverview().purchases} stopped={false} t={portalTranslate("en")} language="en" />);
    expect(container.querySelector(".member-state--not-counted")).not.toBeNull();
  });
});
