// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), document: vi.fn() }));
vi.mock("@/server/auth/actor", () => ({ requireActor: mocks.actor }));
vi.mock("@/server/services/vip-documents", () => ({ savedVipDocument: mocks.document }));

const id = "00000000-0000-4000-8000-000000000001";
const request = () => new NextRequest(`http://localhost/api/v1/vip-documents/${id}?kind=grant`);
const context = () => ({ params: Promise.resolve({ id }) });

async function get() {
  const { GET } = await import("./route");
  return GET(request(), context());
}

describe("VIP print access", () => {
  it("does not prepare a PDF when a session is missing", async () => {
    mocks.actor.mockRejectedValueOnce(new ApiError(401, "unauthenticated", "Sign in to continue."));
    const response = await get();
    expect(response.status).toBe(401);
    expect(mocks.document).not.toHaveBeenCalled();
  });

  it("does not cache official copies", async () => {
    mocks.actor.mockResolvedValueOnce({ userId: id });
    mocks.document.mockResolvedValueOnce({ bytes: new Uint8Array([37, 80, 68, 70]), revision: "Bronze · Grant", label: "grant-bronze" });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("%PDF");
  });
});
