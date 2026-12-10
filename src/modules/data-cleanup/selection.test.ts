import { describe, expect, it } from "vitest";
import { bulkPartialIds, cleanupKey, partialRemoval } from "./selection";

describe("data cleanup selection", () => {
  it("builds one stable key per record type and id", () => {
    expect(cleanupKey("customer", "abc")).toBe("customer:abc");
    expect(cleanupKey("receipt", "abc")).not.toBe(cleanupKey("sale", "abc"));
  });

  it("reads the committed and remaining ids from a partial bulk delete", () => {
    expect(bulkPartialIds({
      code: "bulk_partial",
      fields: { completedRecordIds: "a,b", remainingRecordIds: "c,d" },
    })).toEqual({ completed: ["a", "b"], remaining: ["c", "d"] });
  });

  it("leaves the selection untouched for any other error", () => {
    expect(bulkPartialIds({ code: "bulk_cap" })).toEqual({ completed: [], remaining: [] });
    expect(bulkPartialIds(null)).toEqual({ completed: [], remaining: [] });
  });

  it("drops only the records a partial delete already removed", () => {
    expect(partialRemoval("customer", {
      code: "bulk_partial",
      fields: { completedRecordIds: "a,b", remainingRecordIds: "c" },
    })).toEqual({ removedKeys: ["customer:a", "customer:b"], deleted: 2, remaining: 1 });
    expect(partialRemoval("customer", { code: "bulk_cap" })).toBeNull();
  });
});
