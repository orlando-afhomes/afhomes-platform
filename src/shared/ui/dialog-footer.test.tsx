import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "./button";
import { DialogFooter } from "./dialog";

afterEach(cleanup);

it("shows two footer buttons and moves the rest, red last, into the More actions menu", async () => {
  let deleted = 0;
  render(
    <DialogFooter>
      <Button>System Roles</Button>
      <Button>Change Status</Button>
      <Button>Edit</Button>
      <Button variant="outline" className="tw:text-destructive" onClick={() => { deleted += 1; }}>Delete permanently</Button>
    </DialogFooter>,
  );
  expect(screen.getByRole("button", { name: "Change Status" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Edit" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "System Roles" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  const items = await screen.findAllByRole("menuitem");
  expect(items.map((item) => item.textContent)).toEqual(["System Roles", "Delete permanently"]);
  // Menu items show every word with a capital first letter, like the buttons.
  expect(items[1]).toHaveClass("tw:capitalize");
  await userEvent.click(items[1]);
  expect(deleted).toBe(1);
});

it("shows exactly two footer buttons without a menu", () => {
  render(<DialogFooter><Button>Cancel</Button><Button variant="destructive">Delete</Button></DialogFooter>);
  expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Delete" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
});
