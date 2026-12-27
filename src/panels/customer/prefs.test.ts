import { afterEach, describe, expect, it } from "vitest";
import { LANGUAGE_COOKIE, pickLanguage, pickTextSize, savePreference } from "./prefs";

describe("member language and text size", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("uses the saved language, then the phone's, else English", () => {
    expect(pickLanguage("fil", "en-US")).toBe("fil");
    expect(pickLanguage("en", "fil-PH")).toBe("en");
    expect(pickLanguage(undefined, "fil-PH,fil;q=0.9,en;q=0.8")).toBe("fil");
    expect(pickLanguage(undefined, "tl")).toBe("fil");
    expect(pickLanguage("ceb", "ceb,en-PH;q=0.8,fil;q=0.5")).toBe("en");
    expect(pickLanguage(undefined, "ja")).toBe("en");
    expect(pickLanguage(undefined, null)).toBe("en");
  });

  it("falls back to the normal size for an unknown value", () => {
    expect(pickTextSize("extra")).toBe("extra");
    expect(pickTextSize("9999px")).toBe("normal");
    expect(pickTextSize(undefined)).toBe("normal");
  });

  it("saves the choice for the member pages only", () => {
    window.history.replaceState(null, "", "/customer/profile");
    savePreference(LANGUAGE_COOKIE, "fil");
    expect(document.cookie).toContain(`${LANGUAGE_COOKIE}=fil`);
    window.history.replaceState(null, "", "/login");
    expect(document.cookie).not.toContain(LANGUAGE_COOKIE);
  });
});
