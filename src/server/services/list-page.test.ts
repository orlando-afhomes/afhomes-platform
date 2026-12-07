import { describe, expect, it } from "vitest";
import { listPage, type ListConfig } from "./list-page";

type Row = { id: string; name: string; status: string; amount: number };
const rows: Row[] = [
  { id: "c", name: "Cora Reyes", status: "draft", amount: 30 },
  { id: "a", name: "Ana Cruz", status: "submitted", amount: 10 },
  { id: "d", name: "Dino Cruz", status: "draft", amount: 40 },
  { id: "b", name: "Ben Santos", status: "approved", amount: 20 },
];
const config: ListConfig<Row> = {
  id: (row) => row.id,
  text: (row) => [row.name],
  status: (row, status) => row.status === status,
  sorts: { name: (row) => row.name, amount: (row) => row.amount },
  counts: (matched) => matched.reduce<Record<string, number>>((out, row) => ({ ...out, [row.status]: (out[row.status] ?? 0) + 1 }), {}),
};

describe("listPage", () => {
  it("keeps the id-ordered cursor read when no page is asked for", () => {
    const first = listPage(rows, { limit: 2 }, config);
    expect(first.items.map((row) => row.id)).toEqual(["a", "b"]);
    expect(first.nextCursor).toBe("b");
    const second = listPage(rows, { limit: 2, afterId: first.nextCursor! }, config);
    expect(second.items.map((row) => row.id)).toEqual(["c", "d"]);
    expect(second.nextCursor).toBeNull();
    expect(first.total).toBe(4);
  });

  it("searches, filters by status and counts the matching rows", () => {
    const result = listPage(rows, { limit: 10, page: 1, q: "cruz" }, config);
    expect(result.items.map((row) => row.id)).toEqual(["a", "d"]);
    expect(result.counts).toEqual({ submitted: 1, draft: 1 });
    const drafts = listPage(rows, { limit: 10, page: 1, status: "draft" }, config);
    expect(drafts.items.map((row) => row.id)).toEqual(["c", "d"]);
    expect(drafts.total).toBe(2);
    expect(listPage(rows, { limit: 10, page: 1, status: "all" }, config).total).toBe(4);
  });

  it("sorts by a named key in either direction and pages by offset", () => {
    const newest = listPage(rows, { limit: 3, page: 1, sort: "amount", dir: "desc" }, config);
    expect(newest.items.map((row) => row.id)).toEqual(["d", "c", "b"]);
    expect(newest.nextCursor).toBe("2");
    const rest = listPage(rows, { limit: 3, page: 2, sort: "amount", dir: "desc" }, config);
    expect(rest.items.map((row) => row.id)).toEqual(["a"]);
    expect(rest.nextCursor).toBeNull();
    expect(listPage(rows, { limit: 10, page: 1, sort: "name" }, config).items.map((row) => row.name)).toEqual(["Ana Cruz", "Ben Santos", "Cora Reyes", "Dino Cruz"]);
  });

  it("ignores an unknown sort key and returns an empty page past the end", () => {
    expect(listPage(rows, { limit: 10, page: 1, sort: "nope" }, config).items.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
    expect(listPage(rows, { limit: 10, page: 5 }, config).items).toEqual([]);
  });
});
