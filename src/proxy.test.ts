import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";

const request = (path: string) => new NextRequest(new URL(path, "http://localhost"));

describe("public experience 404 routing", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/_not-found")) {
        return new Response("<html><body><h1>Page not found</h1></body></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      return new Response(JSON.stringify({ items: [{ slug: "smart-wellness-hotel" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("matches experience detail paths", () => {
    expect(config.matcher).toContain("/experiences/:path*");
  });

  it("returns a real 404 with the not-found page for an unknown experience address", async () => {
    const response = await proxy(request("/experiences/does-not-exist"));
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("Page not found");
  });

  it("lets a published experience render normally", async () => {
    const response = await proxy(request("/experiences/smart-wellness-hotel"));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
