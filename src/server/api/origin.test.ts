import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { assertSameOrigin } from "@/server/api/origin";

const request = (headers: Record<string, string>) =>
  new NextRequest("http://service.internal:8080/api/v1/session", { method: "POST", headers });

describe("assertSameOrigin", () => {
  it("accepts an Origin that matches the server address", () => {
    expect(() => assertSameOrigin(request({ origin: "http://service.internal:8080" }))).not.toThrow();
  });

  it("accepts the public address a hosting proxy forwards", () => {
    const headers = { origin: "https://app.example.com", "x-forwarded-host": "app.example.com", "x-forwarded-proto": "https" };
    expect(() => assertSameOrigin(request(headers))).not.toThrow();
  });

  it("refuses a missing Origin and a different site, even with a forwarded host", () => {
    expect(() => assertSameOrigin(request({}))).toThrow();
    expect(() => assertSameOrigin(request({ origin: "https://evil.example", "x-forwarded-host": "app.example.com" }))).toThrow();
  });
});
