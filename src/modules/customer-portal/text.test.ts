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

  it("never says that points are lost and never offers what stage 1 does not have", () => {
    for (const { en, fil } of Object.values(PORTAL_TEXT)) {
      expect(en).not.toMatch(/\b(lost|lose|forfeit|book|redeem|claim|free night|QR|sample|prototype)/i);
      expect(fil).not.toMatch(/(mawawala|nawala|i-book|QR|prototype|halimbawa lang)/i);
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
    expect(portalTranslate("fil")("expiresOn", portalDate("fil", "2027-01-05"))).toBe("Mag-e-expire sa Enero 5, 2027");
    expect(portalNumber(25000)).toBe("25,000");
  });
});
