import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { MembershipPoints } from "@/data/contracts/stay-points";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { json, renderWithApi } from "@/test/api-harness";
import { ResortBillsPanel, StayPointsAreaPage, StayPointsMembershipPicker, StayPointsMembershipProvider, WaiversPanel } from "./stay-points";

const nav = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/stay-points", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(nav.query),
}));

const member: MembershipPoints = {
  membershipId: "member", customerName: "Sample Member", productCode: "B1", cardId: "SAMPLE", status: "active",
  financialHold: false, refunds: [], ledger: null,
  spends: [
    { id: "pending", membershipId: "member", date: "2026-01-01", amountCentavos: 25_000, description: "Bill", status: "submitted", verificationRef: "OR-1" },
    { id: "verified", membershipId: "member", date: "2026-01-02", amountCentavos: 25_000, description: "Bill", status: "verified", verificationRef: "OR-2" },
    { id: "declined", membershipId: "member", date: "2026-01-03", amountCentavos: 25_000, description: "Bill", status: "voided", verificationRef: "OR-3" },
  ],
  waivers: [{ id: "request", membershipId: "member", tranche: 1, date: "2026-01-03", ground: "Other extraordinary circumstances", supportingReference: "Reference", requestedBy: "staff" }],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const sent: unknown[] = [];
async function openMember() {
  sent.length = 0;
  const user = userEvent.setup();
  renderWithApi(<StayPointsMembershipProvider><StayPointsMembershipPicker /><ResortBillsPanel /><WaiversPanel /></StayPointsMembershipProvider>, "dev-super-admin", (url, init) => {
    if (url.pathname === "/api/v1/stay-points/act") { sent.push(JSON.parse(String(init?.body))); return json({ item: member }); }
    if (url.pathname === "/api/v1/stay-points") return json({ items: [member] });
  });
  await user.click(await screen.findByRole("combobox", { name: /Find a cardholder/i }));
  await user.click(await screen.findByRole("option", { name: /Sample Member/ }));
  return user;
}

it.each([["OR-1", ["Approve Bill", "Decline Bill"]], ["OR-2", ["Record Refund"]]])("shows matching actions for %s", async (receipt, labels) => {
  const user = await openMember();
  fireEvent.click(await screen.findByRole("button", { name: `Actions for resort bill ${receipt}` }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(labels);
  await user.keyboard("{Escape}");

  fireEvent.click(screen.getByRole("row", { name: `Open resort bill ${receipt}` }));
  const sheet = within(await screen.findByRole("dialog", { name: receipt }));
  for (const label of labels) expect(sheet.getByRole("button", { name: label })).toBeInTheDocument();
});

it("keeps both pending exception decisions available and in order", async () => {
  const user = await openMember();
  fireEvent.click(await screen.findByRole("button", { name: "Actions for exception request for year 1" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Approve Exception", "Decline Exception"]);
  await user.keyboard("{Escape}");

  fireEvent.click(screen.getByRole("row", { name: "Open exception request for year 1" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Exception Request · Year 1" }));
  const approve = sheet.getByRole("button", { name: "Approve Exception" });
  const decline = sheet.getByRole("button", { name: "Decline Exception" });
  expect(approve.compareDocumentPosition(decline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("declines a waiting bill with a written reason and shows declined bills as Declined", async () => {
  const user = await openMember();
  expect(within(await screen.findByRole("row", { name: "Open resort bill OR-3" })).getByText("Declined")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Actions for resort bill OR-3" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Actions for resort bill OR-1" }));
  await user.click(await screen.findByRole("menuitem", { name: "Decline Bill" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Decline This Bill?" }));
  await user.click(dialog.getByRole("button", { name: "Decline Bill" }));
  expect(await dialog.findByText("Reason is required.")).toBeInTheDocument();
  await user.type(dialog.getByLabelText(/Reason/), "Wrong amount");
  await user.click(dialog.getByRole("button", { name: "Decline Bill" }));
  await waitFor(() => expect(sent).toEqual([{ action: "decline", spendId: "pending", reason: "Wrong amount" }]));
});

/** The whole page, as one role sees it. */
function openPage(identity: string, tab: string, items: MembershipPoints[]) {
  nav.query = `tab=${tab}`;
  const SignedIn = () => (useDevIdentity().identity.id === identity ? <StayPointsAreaPage /> : null);
  renderWithApi(<SignedIn />, identity, (url) => (url.pathname === "/api/v1/stay-points" ? json({ items }) : undefined));
}

it("lists every bill and exception that waits before a cardholder is picked, and opens one", async () => {
  const user = userEvent.setup();
  const other = { ...member, membershipId: "other", customerName: "Other Member", waivers: [], spends: [{ ...member.spends[0], id: "older", membershipId: "other", date: "2025-12-01", verificationRef: "OR-9" }] };
  renderWithApi(<StayPointsMembershipProvider><StayPointsMembershipPicker /><ResortBillsPanel /><WaiversPanel /></StayPointsMembershipProvider>, "dev-super-admin", (url) => (url.pathname === "/api/v1/stay-points" ? json({ items: [member, other] }) : undefined));
  const bills = within(await screen.findByRole("region", { name: "Bills waiting for approval" }));
  expect(bills.getAllByRole("row").slice(1).map((row) => row.textContent)).toEqual([expect.stringMatching(/Other Member.*OR-9/), expect.stringMatching(/Sample Member.*OR-1/)]);
  expect(within(screen.getByRole("region", { name: "Exception requests waiting for a decision" })).getByText("Sample Member")).toBeInTheDocument();
  await user.click(bills.getByText("OR-9"));
  expect(within(await screen.findByRole("dialog", { name: "OR-9" })).getByRole("button", { name: "Approve Bill" })).toBeInTheDocument();
});

it("shows a Clerk the card claim date and every use of points, without the memberships list", async () => {
  const user = userEvent.setup();
  const uses = [{ id: "returned-1", date: "2026-12-20", kind: "returned" as const, weekday: 300, weekend: 0, reference: "VS-1", place: "Spa" }, { id: "used-1", date: "2026-12-20", kind: "used" as const, weekday: -300, weekend: 0, reference: "VS-1", place: "Spa" }];
  openPage("dev-clerk", "welcome-gift", [{ ...member, cardClaimDate: "2024-06-28", uses }]);
  await user.click(await screen.findByRole("combobox", { name: /Find a cardholder/i }));
  await user.click(await screen.findByRole("option", { name: /Sample Member/ }));
  expect(within(await screen.findByLabelText("Cardholder summary")).getByText("Jun 28, 2024")).toBeInTheDocument();
  const rows = within(screen.getByRole("region", { name: "Stays and counter slips" })).getAllByRole("row").slice(1).map((row) => row.textContent);
  expect(rows).toEqual([expect.stringMatching(/VS-1Spa.*Returned\+300 weekday/), expect.stringMatching(/VS-1Spa.*Used−300 weekday/)]);
});

it("shows the Member Receipts tab only to a role the server gives the list to", async () => {
  openPage("dev-clerk", "welcome-gift", []);
  expect(await screen.findByRole("tab", { name: /Member Receipts/ })).toBeInTheDocument();
  cleanup();
  openPage("dev-gsd", "welcome-gift", []);
  expect(await screen.findByRole("tab", { name: /Pending Bills/ })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: /Member Receipts/ })).toBeNull();
});
