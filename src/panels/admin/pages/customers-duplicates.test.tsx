import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { CustomersTab } from "./customers-page";

const query = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/admin/customers", useSearchParams: () => new URLSearchParams(query.value) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); query.value = ""; });

const customer = { id: "c1", displayName: "Ana Santos", firstName: "Ana", lastName: "Santos", status: "submitted", ownerMemberId: null };

async function approve(answer: () => Response) {
  const user = userEvent.setup();
  renderWithApi(<CustomersTab />, "dev-admin", (url) => {
    if (url.pathname === "/api/v1/customers/duplicate-check") return answer();
    if (url.pathname === "/api/v1/customers") return json({ items: [customer], total: 1, page: 1, counts: {}, contractLinks: {} });
  });
  await user.click(await screen.findByRole("button", { name: /Actions for/ }));
  await user.click(await screen.findByRole("menuitem", { name: /^Approve/ }));
  return within(await screen.findByRole("alertdialog", { name: "Approve This Registration?" }));
}

it("names the possible duplicate before the approval, and still lets the Administrator approve", async () => {
  const dialog = await approve(() => json({ items: [{ id: "c2", displayName: "Anna Santos", customerNumber: "C-2", status: "approved", reasons: ["same mobile number"] }], more: 0 }));
  expect(dialog.getByText(/Anna Santos \(C-2, Approved\): same mobile number/)).toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Approve Anyway" })).toBeEnabled();
});

it("approves as before when nothing matches or the check cannot run", async () => {
  for (const answer of [() => json({ items: [], more: 0 }), () => json({ error: { code: "x", message: "Down" } }, 500)]) {
    expect((await approve(answer)).getByRole("button", { name: "Approve" })).toBeEnabled();
    cleanup();
  }
});

it("opens the customers with a payment slip to enter from the to-do list", async () => {
  query.value = "status=payment-slips";
  const asked: string[] = [];
  renderWithApi(<CustomersTab />, "dev-clerk", (url) => {
    if (url.pathname === "/api/v1/customers") { asked.push(url.searchParams.get("status") ?? ""); return json({ items: [customer], total: 1, page: 1, counts: {}, contractLinks: {} }); }
  });
  expect(await screen.findByText("Ana Santos")).toBeInTheDocument();
  expect(new Set(asked)).toEqual(new Set(["payment-slips"]));
});
