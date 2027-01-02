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

  it("runs for pages and APIs but not for Next static files", () => {
    const pattern = new RegExp(`^${config.matcher[0]}$`);
    expect(pattern.test("/experiences/smart-wellness-hotel")).toBe(true);
    expect(pattern.test("/api/v1/public/referral")).toBe(true);
    expect(pattern.test("/_next/static/chunk.js")).toBe(false);
    expect(pattern.test("/logo.png")).toBe(false);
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

describe("restricted production mode", () => {
  const withCookie = (path: string, cookie?: string) =>
    new NextRequest(new URL(path, "http://localhost"), cookie ? { headers: { cookie } } : undefined);

  beforeEach(() => {
    vi.stubEnv("RESTRICTED_ACCESS", "1");
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const cookie = (init?.headers as Record<string, string> | undefined)?.cookie ?? "";
      return new Response("{}", { status: cookie.includes("afhomes_session=valid") ? 200 : 401 });
    }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends a signed-out page visit to sign-in", async () => {
    const response = await proxy(withCookie("/verify"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/login?next=%2Fverify");
  });

  it("refuses a signed-out API call, including the public ones", async () => {
    for (const path of ["/api/v1/public/referral", "/api/v1/customers"]) {
      expect((await proxy(withCookie(path))).status).toBe(401);
    }
  });

  it("refuses a forged session cookie", async () => {
    const response = await proxy(withCookie("/api/v1/public/experiences", "afhomes_session=forged"));
    expect(response.status).toBe(401);
  });

  it("lets a verified session through", async () => {
    const response = await proxy(withCookie("/verify", "afhomes_session=valid"));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("keeps sign-in and password reset reachable", async () => {
    for (const path of ["/login", "/login/sales", "/api/v1/session", "/api/v1/session/password"]) {
      expect((await proxy(withCookie(path))).headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("leaves public pages open when restricted mode is off", async () => {
    vi.stubEnv("RESTRICTED_ACCESS", "");
    expect((await proxy(withCookie("/verify"))).headers.get("x-middleware-next")).toBe("1");
  });
});

describe("restricted mode behind a hosting proxy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("verifies the session through the public address, not the private service address", async () => {
    vi.stubEnv("RESTRICTED_ACCESS", "1");
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      seen.push(String(input));
      return new Response("{}", { status: 200 });
    }));
    const forwarded = new NextRequest(new URL("/admin", "http://service.internal:8080"), {
      headers: { cookie: "afhomes_session=valid", "x-forwarded-host": "app.example.com", "x-forwarded-proto": "https" },
    });
    const response = await proxy(forwarded);
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(seen).toEqual(["https://app.example.com/api/v1/session"]);
  });
});

describe("member pages without a member session", () => {
  const visit = (path: string, cookie?: string) => proxy(new NextRequest(new URL(path, "http://localhost"), cookie ? { headers: { cookie } } : undefined));

  it("sends a visitor without the member cookie to the member sign-in", async () => {
    for (const path of ["/customer", "/customer/points", "/customer/sign-in-other"]) {
      expect((await visit(path)).headers.get("location")).toBe("http://localhost/customer/sign-in");
    }
    // A staff cookie does not open member pages.
    expect((await visit("/customer", "afhomes_session=x")).headers.get("location")).toBe("http://localhost/customer/sign-in");
  });

  it("opens the sign-in and activation pages, and every member page with the cookie", async () => {
    for (const path of ["/customer/sign-in", "/customer/activate", "/customers"]) expect((await visit(path)).headers.get("location")).toBeNull();
    expect((await visit("/customer/points", "afhomes_member=x")).headers.get("location")).toBeNull();
  });
});

describe("the two cardholders' own pages", () => {
  const open = (path: string, cookie?: string) => proxy(new NextRequest(new URL(path, "http://localhost"), cookie ? { headers: { cookie } } : undefined));
  const sentTo = (response: Response) => response.headers.get("location");

  it("never lets one person's cookie open the other's pages", async () => {
    for (const path of ["/customer/family", "/customer/family/places"]) {
      expect(sentTo(await open(path, "afhomes_member=main"))).toBe("http://localhost/customer/family/sign-in");
      expect(sentTo(await open(path, "afhomes_family=second"))).toBeNull();
    }
    for (const path of ["/customer", "/customer/purchases", "/customer/familyx"]) {
      expect(sentTo(await open(path, "afhomes_family=second"))).toBe("http://localhost/customer/sign-in");
    }
  });

  it("opens both sign-in pages without a cookie", async () => {
    expect(sentTo(await open("/customer/family/sign-in"))).toBeNull();
    expect(sentTo(await open("/customer/family/activate"))).toBeNull();
  });
});
