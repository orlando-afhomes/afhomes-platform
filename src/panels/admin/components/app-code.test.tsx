import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMemberships } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { SessionIdentityProvider } from "@/shared/providers/session-provider";
import { ApiWrapper, json, renderWithApi, stubApi } from "@/test/api-harness";
import { appAccessText } from "./app-code";
import { MembershipTable } from "./membership-table";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const claimed: MembershipView = {
  id: "member-1", customerId: "customer-1", contractId: "contract-1", productCode: "B1",
  customerName: "Test Customer", productName: "Bronze", schemeLabel: "Spot Cash",
  status: "active", activationDate: "2026-12-01", fullSettlementDate: "2026-12-01", cardClaimDate: "2026-12-02",
  validityEndDate: null, cardId: "VIP-1", raNumber: "VIP-1", financialHold: false,
  createdAt: "2026-12-01", history: [], eligible: false, blockers: [],
  appAccess: { state: "none", codeExpiresAt: null, openedAt: null }, appCodeProblem: null,
};
const RESULT = { code: "04821937", expiresAt: "2026-12-30T07:00:00.000Z" };
const CODE_PATH = "/api/v1/memberships/member-1/app-code";

let item = claimed;
const issue = vi.fn<(init?: RequestInit) => Response | Promise<Response>>();
const api = (url: URL, init?: RequestInit) =>
  url.pathname === CODE_PATH ? issue(init) : url.pathname === "/api/v1/memberships" ? json({ items: [item] }) : undefined;
const table = () => <MembershipTable data={[item]} caption="Memberships" emptyText="No memberships" />;

beforeEach(() => {
  item = claimed;
  issue.mockReset().mockImplementation(() => json(RESULT));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
  const trigger = await screen.findByRole("button", { name: "Actions for membership of Test Customer" });
  await user.click(trigger);
  await screen.findByRole("menuitem", { name: "Open Contract" });
};
const openForm = async (user: ReturnType<typeof userEvent.setup>) => {
  await openMenu(user);
  await user.click(await screen.findByRole("menuitem", { name: "Give App Code" }));
  return within(await screen.findByRole("dialog", { name: "Give App Code" }));
};

describe("who sees Give App Code", () => {
  it.each(["dev-finance", "dev-admin", "dev-super-admin"])("shows it to %s", async (identity) => {
    const user = userEvent.setup();
    renderWithApi(table(), identity, api);
    await openMenu(user);
    expect(await screen.findByRole("menuitem", { name: "Give App Code" })).toBeVisible();
  });

  it.each(["dev-clerk", "dev-ost-a1"])("hides it from %s, even with the operation ticked", async (identity) => {
    const user = userEvent.setup();
    const server = stubApi(identity, api);
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await server(input, init);
      if (!String(input).endsWith("/session")) return response;
      const body = await response.json() as { operations: string[] };
      return json({ ...body, operations: [...body.operations, "membership.app-code"] });
    });
    render(<ApiWrapper>{table()}</ApiWrapper>);
    // Both session reads are answered, so the permissions are known.
    await waitFor(() => expect(server.mock.calls.filter(([input]) => String(input).endsWith("/session")).length).toBeGreaterThan(1));
    await openMenu(user);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("row", { name: "Open membership of Test Customer" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Test Customer" }));
    expect(screen.queryByText("Give App Code")).not.toBeInTheDocument();
    expect(sheet.queryByText("App access")).not.toBeInTheDocument();
  });

  it("hides it until the card is claimed", async () => {
    item = { ...claimed, cardClaimDate: null };
    const user = userEvent.setup();
    renderWithApi(table(), "dev-finance", api);
    await openMenu(user);
    expect(await screen.findByRole("menuitem", { name: "Card Picked Up" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Give App Code" })).not.toBeInTheDocument();
  });
});

it("explains the problem instead of opening the form", async () => {
  item = { ...claimed, appCodeProblem: "This card has a payment hold." };
  const user = userEvent.setup();
  renderWithApi(table(), "dev-finance", api);
  await openMenu(user);
  await user.click(await screen.findByRole("menuitem", { name: "Give App Code" }));
  const notice = await screen.findByRole("alertdialog");
  expect(notice).toHaveTextContent("This card has a payment hold.");
  expect(screen.queryByRole("dialog", { name: "Give App Code" })).not.toBeInTheDocument();
  await user.click(within(notice).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(issue).not.toHaveBeenCalled();
});

it("shows the app access line in the details", async () => {
  const user = userEvent.setup();
  renderWithApi(table(), "dev-finance", api);
  await screen.findByRole("button", { name: "Actions for membership of Test Customer" });
  await user.click(screen.getByRole("row", { name: "Open membership of Test Customer" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Test Customer" }));
  expect(await sheet.findByText("App access")).toBeVisible();
  expect(sheet.getByText("Not opened yet")).toBeVisible();
  expect(sheet.getByRole("button", { name: "Give App Code" })).toBeVisible();
});

it("names every app access state, with times in Manila", () => {
  const none = { codeExpiresAt: null, openedAt: null };
  expect(appAccessText({ ...none, state: "none" })).toBe("Not opened yet");
  expect(appAccessText({ ...none, state: "code_given", codeExpiresAt: RESULT.expiresAt })).toMatch(/^Code given \(valid until Dec 30, 2026, 3:00\sPM\)$/);
  expect(appAccessText({ ...none, state: "code_expired", codeExpiresAt: RESULT.expiresAt })).toBe("Code expired");
  // 17:00 UTC is already the next day in Manila.
  expect(appAccessText({ ...none, state: "open", openedAt: "2026-12-27T17:00:00.000Z" })).toBe("App opened on Dec 28, 2026");
  expect(appAccessText({ ...none, state: "locked" })).toBe("Locked");
});

describe("the dialog", () => {
  it("asks for the ID check before making a code", async () => {
    const user = userEvent.setup();
    renderWithApi(table(), "dev-finance", api);
    const form = await openForm(user);
    await user.click(form.getByRole("button", { name: "Make Code" }));
    expect(form.getByRole("alert")).toHaveTextContent("Check the member's valid ID in person first.");
    expect(issue).not.toHaveBeenCalled();
  });

  it("reads the membership list again only when a code was made or the server refused", async () => {
    const user = userEvent.setup();
    const server = stubApi("dev-finance", api);
    const lists = () => server.mock.calls.filter(([input]) => String(input).includes("/api/v1/memberships?") || String(input).endsWith("/api/v1/memberships")).length;
    function List() {
      useMemberships();
      return table();
    }
    render(<ApiWrapper><List /></ApiWrapper>);
    let form = await openForm(user);
    const before = lists();
    expect(before).toBeGreaterThan(0);
    await user.click(form.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lists()).toBe(before);

    issue.mockImplementationOnce(() => json({ error: { code: "conflict", message: "This card has a payment hold." } }, 409));
    form = await openForm(user);
    await user.click(form.getByRole("checkbox"));
    await user.click(form.getByRole("button", { name: "Make Code" }));
    await form.findByRole("alert");
    await user.click(form.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(lists()).toBe(before + 1));

    form = await openForm(user);
    await user.click(form.getByRole("checkbox"));
    await user.click(form.getByRole("button", { name: "Make Code" }));
    await user.click(await screen.findByRole("button", { name: "Done" }));
    await waitFor(() => expect(lists()).toBe(before + 2));
  });

  it("shows the code once, then keeps it nowhere after Done", async () => {
    const user = userEvent.setup();
    stubApi("dev-finance", api);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={client}><SessionIdentityProvider>{table()}</SessionIdentityProvider></QueryClientProvider>);
    const form = await openForm(user);
    await user.click(form.getByRole("checkbox"));
    await user.click(form.getByRole("button", { name: "Make Code" }));

    const shown = within(await screen.findByRole("dialog", { name: "App Code" }));
    const code = shown.getByRole("status");
    expect(shown.getByText("0482 1937")).toBeVisible();
    expect(code).toHaveTextContent("0 4 8 2, 1 9 3 7");
    await waitFor(() => expect(code).toHaveFocus());
    expect(shown.getByText(/Dec 30, 2026, 3:00\sPM/)).toBeVisible();
    expect(shown.getByText("Hand this to the member in person. It is shown only once.")).toBeVisible();
    expect(shown.queryByRole("button", { name: /copy/i })).not.toBeInTheDocument();
    expect(JSON.parse(String(issue.mock.calls[0]![0]?.body))).toEqual({ idChecked: true });
    const cached = () => JSON.stringify([client.getMutationCache().getAll().map((entry) => entry.state), client.getQueryCache().getAll().map((entry) => entry.state)]);
    await waitFor(() => expect(cached()).not.toContain(RESULT.code));

    await user.click(shown.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.body).not.toHaveTextContent("0482 1937");
    expect(cached()).not.toContain(RESULT.code);
    // Focus goes back to the row the action was started from.
    await waitFor(() => expect(screen.getByRole("button", { name: "Actions for membership of Test Customer" })).toHaveFocus());

    // Opening it again starts from the ID check, not from the old code.
    const again = await openForm(user);
    expect(again.getByRole("checkbox")).not.toBeChecked();
  });

  it("makes one code on a double click", async () => {
    let answer: (response: Response) => void = () => undefined;
    issue.mockImplementation(() => new Promise<Response>((resolve) => { answer = resolve; }));
    const user = userEvent.setup();
    renderWithApi(table(), "dev-finance", api);
    const form = await openForm(user);
    await user.click(form.getByRole("checkbox"));
    const button = form.getByRole("button", { name: "Make Code" });
    // Both clicks land before React renders the busy button.
    act(() => { button.click(); button.click(); });
    await waitFor(() => expect(issue).toHaveBeenCalled());
    answer(json(RESULT));
    await screen.findByText("0482 1937");
    expect(issue).toHaveBeenCalledTimes(1);
  });

  it("shows the server's reason and lets staff try again", async () => {
    issue.mockImplementationOnce(() => json({ error: { code: "conflict", message: "This card has a payment hold." } }, 409));
    const user = userEvent.setup();
    renderWithApi(table(), "dev-finance", api);
    const form = await openForm(user);
    await user.click(form.getByRole("checkbox"));
    await user.click(form.getByRole("button", { name: "Make Code" }));
    expect(await form.findByRole("alert")).toHaveTextContent("This card has a payment hold.");
    await user.click(form.getByRole("button", { name: "Make Code" }));
    expect(await screen.findByText("0482 1937")).toBeVisible();
  });
});
