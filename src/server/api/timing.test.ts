// @vitest-environment node
import { describe, expect, it } from "vitest";
import { recordStage, serverTimingValue, stageDuration, timed, timedDb, withRequestTiming } from "./timing";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const durationOf = (header: string, name: string) => Number(new RegExp(`(?:^|, )${name};dur=([\\d.]+)`).exec(header)?.[1]);

describe("Server-Timing", () => {
  it("counts every database call but times parallel calls once", async () => {
    const header = await withRequestTiming(async () => {
      await Promise.all([timedDb(() => wait(40)), timedDb(() => wait(40)), timedDb(() => wait(40))]);
      await timedDb(() => wait(20));
      return serverTimingValue()!;
    });
    expect(header).toContain('db;dur=');
    expect(header).toContain('desc="calls=4"');
    const db = durationOf(header, "db");
    expect(db).toBeGreaterThanOrEqual(55);
    expect(db).toBeLessThan(110); // three parallel 40 ms calls plus one 20 ms call, not 140 ms
  });

  it("adds up repeated stages, keeps requests apart and reports only names and numbers", async () => {
    const [first, second] = await Promise.all([
      withRequestTiming(async () => {
        await timed("auth", () => wait(10));
        await timed("auth", () => wait(10));
        recordStage("idem", 5);
        expect(stageDuration("idem")).toBe(5);
        return serverTimingValue()!;
      }),
      withRequestTiming(async () => serverTimingValue()!),
    ]);
    expect(durationOf(first, "auth")).toBeGreaterThanOrEqual(18);
    expect(first).toMatch(/^auth;dur=[\d.]+, idem;dur=5, db;dur=0;desc="calls=0", total;dur=[\d.]+$/);
    expect(second).toMatch(/^db;dur=0;desc="calls=0", total;dur=[\d.]+$/);
  });

  it("does nothing outside a request and still returns the work's result or error", async () => {
    expect(serverTimingValue()).toBeNull();
    await expect(timed("app", async () => 7)).resolves.toBe(7);
    await expect(timedDb(async () => { throw new Error("db down"); })).rejects.toThrow("db down");
  });
});
