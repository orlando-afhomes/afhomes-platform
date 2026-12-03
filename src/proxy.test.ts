import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";

const request = (path: string) => new NextRequest(new URL(path, "http://localhost"));

describe("public experience 404 routing", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ items: [{ slug: "smart-wellness-hotel" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("matches experience detail paths", () => {
    expect(config.matcher).toContain("/experiences/:path*");
  });

  it("rewrites an unknown experience address to the real not-found route before the page streams", async () => {
    const response = await proxy(request("/experiences/does-not-exist"));
    expect(response.headers.get("x-middleware-rewrite")).toContain("/_not-found");
  });

  it("lets a published experience render normally", async () => {
    const response = await proxy(request("/experiences/smart-wellness-hotel"));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
