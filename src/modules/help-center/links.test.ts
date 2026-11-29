import { describe, expect, it } from "vitest";
import { parseGoogleFormsUrl } from "./links";

describe("parseGoogleFormsUrl", () => {
  it("keeps a published Google Form link", () => {
    const url = "https://docs.google.com/forms/d/e/1FAIpQLSexample/viewform?usp=sf_link";
    expect(parseGoogleFormsUrl(url)).toBe(url);
  });

  it("keeps a private responses link with its hash", () => {
    const url = "https://docs.google.com/forms/d/e/1FAIpQLSexample/edit#responses";
    expect(parseGoogleFormsUrl(url)).toBe(url);
  });

  it("keeps a forms.gle short link", () => {
    expect(parseGoogleFormsUrl("https://forms.gle/abc123")).toBe("https://forms.gle/abc123");
  });

  it("rejects a missing, blank or non-HTTPS link", () => {
    expect(parseGoogleFormsUrl(undefined)).toBeNull();
    expect(parseGoogleFormsUrl("   ")).toBeNull();
    expect(parseGoogleFormsUrl("http://docs.google.com/forms/d/e/example/viewform")).toBeNull();
    expect(parseGoogleFormsUrl("javascript:alert(1)")).toBeNull();
  });

  it("rejects a host that is not Google Forms", () => {
    expect(parseGoogleFormsUrl("https://example.com/forms/d/e/example/viewform")).toBeNull();
    expect(parseGoogleFormsUrl("https://docs.google.com.evil.example/forms/d/e/example/viewform")).toBeNull();
  });

  it("rejects a Google Docs link that is not a form", () => {
    expect(parseGoogleFormsUrl("https://docs.google.com/spreadsheets/d/example")).toBeNull();
  });
});
