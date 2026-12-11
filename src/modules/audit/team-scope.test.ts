import { describe, expect, it } from "vitest";
import { hasContinuousSupervision, type ReportingEdge } from "./team-scope";

const since = "2026-12-01T00:00:00Z";
const move = "2026-12-04T00:00:00Z";
const back = "2026-12-06T00:00:00Z";
const create = (parent: string | null): ReportingEdge => ({ previousParentId: null, newParentId: parent, changedAt: since, operation: "create" });
const tree = {
  svd: { parentId: null, history: [create(null)] },
  first: { parentId: "svd", history: [create("svd")] },
  second: { parentId: "svd", history: [create("svd")] },
  seller: { parentId: "first", history: [create("first"),
    { previousParentId: "first", newParentId: "second", changedAt: move, operation: "transfer" },
    { previousParentId: "second", newParentId: "first", changedAt: back, operation: "transfer" },
  ] },
};

describe("continuous sales supervision", () => {
  it("does not restore access after a seller leaves and returns", () => {
    expect(hasContinuousSupervision(tree, "first", "seller", since)).toBe(false);
    expect(hasContinuousSupervision(tree, "second", "seller", move)).toBe(false);
    expect(hasContinuousSupervision(tree, "first", "seller", back)).toBe(false);
    expect(hasContinuousSupervision(tree, "first", "seller", "2026-12-07T00:00:00Z")).toBe(true);
  });

  it("keeps a shared upline but never peers, self, or reverse access", () => {
    expect(hasContinuousSupervision(tree, "svd", "seller", since)).toBe(true);
    expect(hasContinuousSupervision(tree, "first", "second", since)).toBe(false);
    expect(hasContinuousSupervision(tree, "first", "first", since)).toBe(false);
    expect(hasContinuousSupervision(tree, "seller", "svd", since)).toBe(false);
  });

  it("does not reconstruct a path from incomplete or inconsistent history", () => {
    expect(hasContinuousSupervision({ ...tree, seller: { parentId: "first", history: [] } }, "first", "seller", since)).toBe(false);
    expect(hasContinuousSupervision({ ...tree, first: { ...tree.first, parentId: "second" } }, "svd", "seller", since)).toBe(false);
  });
});
