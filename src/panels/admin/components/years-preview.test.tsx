import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { YearsPreview } from "./years-preview";

const row = (customerName: string, level: string, from: string) => ({ membershipId: customerName, vipNumber: customerName, customerName, level, from, to: from, skipped: null });

it("starts A to Z and sorts by level order and date, not by their text", async () => {
  render(<YearsPreview rows={[row("Cara", "Gold VIP", "2033-01-01"), row("Ana", "Silver VIP", "2048-01-01"), row("Ben", "Bronze VIP", "2038-01-01")]} levels={["Bronze VIP", "Silver VIP", "Gold VIP"]} emptyText="" />);
  const names = () => screen.getAllByRole("row").slice(1).map((item) => within(item).getAllByRole("cell")[0].textContent);
  expect(names()).toEqual(["Ana", "Ben", "Cara"]);
  await userEvent.click(screen.getByRole("button", { name: "Level" }));
  expect(names()).toEqual(["Ben", "Ana", "Cara"]);
  await userEvent.click(screen.getByRole("button", { name: "Current End" }));
  expect(names()).toEqual(["Cara", "Ben", "Ana"]);
  await userEvent.click(screen.getByRole("button", { name: "Current End" }));
  expect(names()).toEqual(["Ana", "Ben", "Cara"]);
});
