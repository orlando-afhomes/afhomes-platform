import { describe, expect, it } from "vitest";
import { fillText, pickText, portalDate, portalNumber, portalTranslate, PORTAL_TEXT } from "./text";

const places = (text: string) => [...text.matchAll(/\{(\d)\}/g)].map((match) => match[1]).sort();

describe("member portal text", () => {
  it.each(Object.entries(PORTAL_TEXT))("has %s in both languages with the same places", (_key, text) => {
    expect(Object.keys(text).sort()).toEqual(["en", "fil"]);
    expect(text.en.trim()).not.toBe("");
    expect(text.fil.trim()).not.toBe("");
    expect(places(text.fil)).toEqual(places(text.en));
  });

  it("never says that points are lost and never offers what stage 2 does not have", () => {
    for (const [key, { en, fil }] of Object.entries(PORTAL_TEXT)) {
      // Stage 3 has bookings, and a late cancellation does lose points (doc 10 section 10). Only "book..." keys may say so.
      const stage3 = key.startsWith("book");
      // "You will not lose them" is the promise itself.
      expect(en.replace("not lose", "")).not.toMatch(stage3 ? /\b(forfeit|redeem|free night|promo|sample|prototype)/i : /\b(lost|lose|forfeit|book|redeem|free night|promo|sample|prototype)/i);
      expect(fil.replace("Hindi mawawala", "")).not.toMatch(stage3 ? /(promo|prototype|halimbawa lang)/i : /(mawawala|nawala|i-book|promo|prototype|halimbawa lang)/i);
    }
  });

  it("puts values in their places and picks only the asked words", () => {
    expect(fillText("{1} then {0}", ["a", 2])).toBe("2 then a");
    expect(portalTranslate("fil")("morning", "Rosa")).toBe("Magandang umaga, Rosa");
    expect(pickText("fil", ["back", "card"])).toEqual({ back: "Balik", card: "Card" });
  });

  it("writes dates in words without moving the day, and groups numbers", () => {
    expect(portalDate("en", "2027-01-05")).toBe("January 5, 2027");
    expect(portalDate("fil", "2027-01-05")).toBe("Enero 5, 2027");
    expect(portalDate("fil", "2026-12-31", "month")).toBe("Disyembre 2026");
    expect(portalTranslate("fil")("expiresOn", portalDate("fil", "2027-01-05"))).toBe("May bisa hanggang Enero 5, 2027");
    expect(portalNumber(25000)).toBe("25,000");
  });
});
