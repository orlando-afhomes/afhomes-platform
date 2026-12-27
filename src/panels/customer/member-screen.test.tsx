// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToReadableStream } from "react-dom/server.edge";
import type { ReactNode } from "react";
import ReceiptPage from "@/app/customer/(member)/receipt/page";
import { currentPortalSession, type PortalSession } from "@/server/auth/portal-session";
import { receiptPlaces } from "@/server/services/portal-receipts";
import { loadPortalOverview } from "@/server/services/portal-view";
import { Door } from "./door";
import { MemberScreen } from "./member-screen";
import { MemberFrame, MemberShell } from "./member-shell";
import { LANGUAGE_COOKIE, SIZE_COOKIE } from "./prefs";
import { sampleOverview } from "./sample.fixture";
import { SignInView } from "./views/door-views";
import { HomeView } from "./views/home-view";

const request = vi.hoisted(() => ({ cookies: {} as Record<string, string>, language: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in request.cookies ? { value: request.cookies[name] } : undefined) }),
  headers: async () => ({ get: () => request.language }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  usePathname: () => "/customer",
  useRouter: () => ({ back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));
vi.mock("@/server/services/portal-receipts", () => ({ receiptPlaces: vi.fn() }));

const session = { id: "session-1" } as PortalSession;

async function html(node: ReactNode) {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}
const home = <MemberShell><MemberFrame><MemberScreen view={HomeView} /></MemberFrame></MemberShell>;

beforeEach(() => {
  request.cookies = {};
  request.language = null;
  vi.mocked(currentPortalSession).mockReset().mockResolvedValue(session);
  vi.mocked(receiptPlaces).mockReset().mockResolvedValue([{ id: "v1", name: "Hotel Spa" }]);
  vi.mocked(loadPortalOverview).mockReset().mockResolvedValue(sampleOverview());
});

describe("member pages on the server", () => {
  it("reads the record once, with the session and nothing from the browser", async () => {
    const page = await html(home);
    expect(page).toContain("Rosa Maria Santos");
    expect(loadPortalOverview).toHaveBeenCalledTimes(1);
    expect(loadPortalOverview).toHaveBeenCalledWith(session);
  });

  it("renders the saved language and text size at once", async () => {
    request.cookies = { [LANGUAGE_COOKIE]: "fil", [SIZE_COOKIE]: "large" };
    const page = await html(home);
    expect(page).toContain('lang="fil" data-size="large"');
    expect(page).toContain("Pinakabagong points");
    expect(page).toContain("Tawagan ang AFhomes");
  });

  it("follows the phone's language on the first visit", async () => {
    request.language = "fil-PH,en;q=0.8";
    vi.mocked(currentPortalSession).mockResolvedValue(null);
    expect(await html(<MemberShell><Door view={SignInView} /></MemberShell>)).toContain("Maligayang pagbabalik");
  });

  it("sends a signed-out visitor to the sign-in page before any record is read", async () => {
    vi.mocked(currentPortalSession).mockResolvedValue(null);
    await expect(MemberScreen({ view: HomeView })).rejects.toThrow("redirect:/customer/sign-in");
    expect(loadPortalOverview).not.toHaveBeenCalled();
  });
});

describe("the receipt page on the server", () => {
  const card = { id: "session-1", membership: { activationDate: "2026-03-15", transferDate: "2026-05-01" } } as PortalSession;

  it("offers the places, and dates only from the day after a transfer", async () => {
    vi.mocked(currentPortalSession).mockResolvedValue(card);
    const page = await html(<ReceiptPage />);
    expect(page).toContain("Hotel Spa");
    expect(page).toContain('min="2026-05-02"');
  });

  it("reads no places for a stopped card", async () => {
    vi.mocked(currentPortalSession).mockResolvedValue(card);
    vi.mocked(loadPortalOverview).mockResolvedValue(sampleOverview({ notice: "hold", cardCode: null }));
    expect(await html(<ReceiptPage />)).not.toContain("<form");
    expect(receiptPlaces).not.toHaveBeenCalled();
  });
});
