// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), scan: vi.fn() }));
vi.mock("@/server/auth/actor", () => ({ requireActor: mocks.actor }));
vi.mock("@/server/services/ocr", () => ({ scanIdPhoto: mocks.scan }));

const { POST } = await import("./route");

const ORIGIN = "http://localhost:3000";
const person = { userId: "user-1" };
const read = { fields: {}, verification: "not_performed", quality: [] };

function request(fields: Record<string, string | Blob>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return new NextRequest(`${ORIGIN}/api/v1/ocr/scan`, { method: "POST", headers: { origin: ORIGIN, cookie: "afhomes_session=test" }, body: form });
}
const photo = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });

beforeEach(() => {
  mocks.actor.mockReset().mockResolvedValue(person);
  mocks.scan.mockReset().mockResolvedValue(read);
});

describe("POST /api/v1/ocr/scan", () => {
  it("does a full read when no mode is sent", async () => {
    const response = await POST(request({ file: photo() }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(read);
    expect(mocks.scan).toHaveBeenCalledWith(person, new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg", { probe: false });
  });

  it("does the quick probe read for mode=probe", async () => {
    const response = await POST(request({ file: photo(), mode: "probe" }));
    expect(response.status).toBe(200);
    expect(mocks.scan).toHaveBeenCalledWith(person, expect.any(Uint8Array), "image/jpeg", { probe: true });
  });

  it.each([["fast"], [""], ["PROBE"], ["full"]])("refuses the unknown mode %j with a clear 422 and reads nothing", async (mode) => {
    const response = await POST(request({ file: photo(), mode }));
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("invalid_mode");
    expect(body.error.message).toMatch(/probe/);
    expect(mocks.scan).not.toHaveBeenCalled();
  });

  it("refuses a mode sent as a file", async () => {
    const response = await POST(request({ file: photo(), mode: new Blob(["probe"]) }));
    expect(response.status).toBe(422);
    expect(mocks.scan).not.toHaveBeenCalled();
  });

  it("still asks for the photo first, and needs a signed-in person before anything else", async () => {
    expect((await POST(request({ mode: "probe" }))).status).toBe(422);
    mocks.actor.mockRejectedValueOnce(new ApiError(401, "unauthenticated", "Sign in to continue."));
    expect((await POST(request({ file: photo(), mode: "nonsense" }))).status).toBe(401);
    expect(mocks.scan).not.toHaveBeenCalled();
  });

  it.each([
    ["a JSON body", "application/json", "{}"],
    ["a photo cut off on the way", "multipart/form-data; boundary=x", '--x\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\nabc'],
  ])("answers %s with a clear 400, not a server fault", async (_name, type, body) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await POST(new NextRequest(`${ORIGIN}/api/v1/ocr/scan`, { method: "POST", headers: { origin: ORIGIN, cookie: "afhomes_session=test", "content-type": type }, body }));
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_form");
    expect(logged).not.toHaveBeenCalled();
    expect(mocks.scan).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it("passes the service's own refusal through unchanged", async () => {
    mocks.scan.mockRejectedValueOnce(new ApiError(429, "scan_in_progress", "An ID photo is already being read. Wait for it to finish."));
    const response = await POST(request({ file: photo(), mode: "probe" }));
    expect(response.status).toBe(429);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("scan_in_progress");
  });
});
