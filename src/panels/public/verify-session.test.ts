import { describe, expect, it } from "vitest";
import { createVerifySession } from "./verify-session";

describe("createVerifySession", () => {
  it("keeps the contact receipt for 24 hours", () => {
    let now = 1_000;
    const session = createVerifySession(() => now);
    expect(session.hasValidReceipt()).toBe(false);
    session.saveReceipt();
    now += 24 * 60 * 60 * 1000 - 1;
    expect(session.hasValidReceipt()).toBe(true);
    now += 1;
    expect(session.hasValidReceipt()).toBe(false);
  });
});
