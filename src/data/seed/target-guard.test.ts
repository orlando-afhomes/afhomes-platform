import { describe, expect, it } from "vitest";
import { assertSeedTarget } from "@/data/seed/target-guard";

describe("seed target guard", () => {
  it("accepts a demo project on the local emulator", () => {
    expect(() => assertSeedTarget({ project: "demo-afhomes", host: "127.0.0.1:9399" })).not.toThrow();
    expect(() => assertSeedTarget({ project: "demo-afhomes", host: "localhost:9399" })).not.toThrow();
  });

  it("refuses a real project even on the local host", () => {
    expect(() => assertSeedTarget({ project: "afhomes-platform", host: "127.0.0.1:9399" })).toThrow(/demo-/);
  });

  it("refuses a non-local host", () => {
    expect(() => assertSeedTarget({ project: "demo-afhomes", host: "db.example.com:443" })).toThrow(/local emulator/);
  });
});
