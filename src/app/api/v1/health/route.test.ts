// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const dbRead = vi.hoisted(() => vi.fn());
vi.mock("@/server/db", () => ({ dbRead }));

const open = async () => {
  const { GET } = await import("./route");
  return () => GET(new NextRequest("http://localhost:3000/api/v1/health"), { params: Promise.resolve({}) });
};

beforeEach(() => {
  vi.resetModules();
  dbRead.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("says ok, and asks the database once for many calls", async () => {
  dbRead.mockResolvedValue({ userAccounts: [] });
  const get = await open();
  const [first, second] = await Promise.all([get(), get()]);
  expect([first.status, second.status]).toEqual([200, 200]);
  expect(await first.json()).toEqual({ status: "ok" });
  expect(first.headers.get("cache-control")).toBe("no-store");
  expect(dbRead).toHaveBeenCalledTimes(1);
});

it("says unavailable without telling why", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  dbRead.mockRejectedValue(new Error("password of the database"));
  const response = await (await open())();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status: "unavailable" });
  expect(JSON.stringify(log.mock.calls)).not.toContain("password");
});

it("does not wait longer than five seconds, and checks again later", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const get = await open();
  vi.useFakeTimers();
  dbRead.mockReturnValueOnce(new Promise(() => undefined)).mockResolvedValue({ userAccounts: [] });
  const waiting = get();
  await vi.advanceTimersByTimeAsync(5_000);
  expect((await waiting).status).toBe(503);
  await vi.advanceTimersByTimeAsync(10_001);
  expect((await get()).status).toBe(200);
});
