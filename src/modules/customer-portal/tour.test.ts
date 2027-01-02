import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as site from "@/modules/public-site/content/experiences";
import { PLACES } from "./places";
import { PORTAL_TEXT } from "./text";
import { TOUR } from "./tour";

const stops = TOUR.flatMap((item) => item.stops);

describe("picture tour", () => {
  it("shows every place once, with all its pictures", () => {
    expect(TOUR.map((item) => item.place)).toEqual(PLACES.map((place) => place.key));
    expect(TOUR.map((item) => item.stops.length)).toEqual([1, 4, 10]);
    expect(new Set(stops.map((stop) => stop.image)).size).toBe(stops.length);
  });

  it("uses only files that exist, and none that a chat tool made", () => {
    for (const { image } of stops) {
      expect(existsSync(`public${image}`), image).toBe(true);
      expect(image).not.toContain("chatgpt-image");
    }
  });

  it("says in English what the public site says about the same picture", () => {
    const approved = JSON.stringify(site);
    for (const stop of stops) if ("text" in stop) expect(approved).toContain(JSON.stringify({ src: stop.image, alt: PORTAL_TEXT[stop.text].en }));
  });
});
