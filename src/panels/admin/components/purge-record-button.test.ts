import { describe, expect, it } from "vitest";
import { ApiRequestError } from "@/data/http/client";
import { bulkRetryIds } from "./purge-record-button";

describe("bulkRetryIds", () => {
  it("uses the server's remaining ids for a partial bulk delete", () => {
    const error = new ApiRequestError(409, "bulk_partial", "Partial delete", {
      completedRecordIds: "a",
      remainingRecordIds: "b,c",
    });
    expect(bulkRetryIds(error)).toEqual(["b", "c"]);
  });

  it("ignores errors that are not a partial bulk delete", () => {
    expect(bulkRetryIds(new Error("failed"))).toEqual([]);
    expect(bulkRetryIds(new ApiRequestError(409, "other", "failed", { remainingRecordIds: "b" }))).toEqual([]);
  });
});
