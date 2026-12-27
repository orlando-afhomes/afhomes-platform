// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpRepositories } from "./repositories";

const read = { fields: {}, verification: "not_performed", quality: [] };
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(read), { status: 200 }));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("customers.scanIdPhoto", () => {
  const image = () => new Blob(["x"], { type: "image/jpeg" });
  const sent = () => {
    const [url, init] = fetchMock.mock.calls[0]!;
    return { url, method: init?.method, form: init?.body as FormData };
  };

  it("sends the photo for a full read without a mode", async () => {
    await expect(createHttpRepositories().customers.scanIdPhoto(image())).resolves.toEqual(read);
    const { url, method, form } = sent();
    expect(url).toBe("/api/v1/ocr/scan");
    expect(method).toBe("POST");
    expect(form.get("file")).toBeInstanceOf(Blob);
    expect(form.has("mode")).toBe(false);
  });

  it("asks for the quick probe read with the multipart field mode=probe", async () => {
    await createHttpRepositories().customers.scanIdPhoto(image(), { probe: true });
    const { form } = sent();
    expect(form.get("mode")).toBe("probe");
    expect(form.get("file")).toBeInstanceOf(Blob);
  });

  it("keeps the full read when probe is off", async () => {
    await createHttpRepositories().customers.scanIdPhoto(image(), { probe: false });
    expect(sent().form.has("mode")).toBe(false);
  });
});

it("memberships.issueAppCode posts the ID check and returns the code", async () => {
  const result = { code: "12345678", expiresAt: "2026-12-30T07:00:00.000Z" };
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 200 }));
  await expect(createHttpRepositories().memberships.issueAppCode("member-1", { idChecked: true })).resolves.toEqual(result);
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe("/api/v1/memberships/member-1/app-code");
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({ idChecked: true });
});
