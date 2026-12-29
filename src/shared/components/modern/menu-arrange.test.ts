import { describe, expect, it } from "vitest";
import { arrangeMenu } from "./menu-arrange";

type Item = Parameters<typeof arrangeMenu>[0][number];
const item = (label: string, extra: Partial<Item> = {}): Item => ({ key: label.toLowerCase().replaceAll(" ", "-"), label, ...extra });

describe("arrangeMenu", () => {
  it("groups the actions, keeps deletes last and never repeats a color", () => {
    const menu = arrangeMenu([
      item("Delete Forever", { key: "purge", tone: "danger" }), item("Open Contract"), item("Edit Details", { tone: "warning" }), item("Change Card", { tone: "info" }),
      item("Approve Deal", { tone: "success" }), item("Record Agreement", { tone: "success" }), item("Request Fix", { tone: "warning" }), item("Cancel Contract", { tone: "danger" }), item("Reject", { tone: "danger" }),
    ]);
    expect([...new Set(menu.map(({ group }) => group))]).toEqual(["Review", "Manage", "View", "Remove"]);
    expect(new Set(menu.map(({ variant }) => variant)).size).toBe(menu.length);
    expect(menu.filter(({ variant }) => variant === "destructive").map(({ label }) => label)).toEqual(["Delete Forever"]);
    expect(menu.at(-1)).toMatchObject({ label: "Delete Forever", description: "Erases linked records too" });
  });

  it("leaves a menu that names its own groups as written", () => {
    const own = [item("Edit", { group: "Member", variant: "teal" })];
    expect(arrangeMenu(own)).toEqual(own);
  });
});
