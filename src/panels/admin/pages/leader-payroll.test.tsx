import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { json, renderWithApi, type ApiHandler } from "@/test/api-harness";
import type { LeaderPayrollView } from "@/data/contracts/leader-payroll";
import { LeaderPayrollPanel } from "./leader-payroll";

const path = "/api/v1/commissions/payroll";
const settingsPath = "/api/v1/commissions/payroll-settings";
const settings = { profiles: [] };
const withSettings = (handler?: ApiHandler): ApiHandler => (url, init) =>
  url.pathname === settingsPath ? json(settings)
  : url.pathname === "/api/v1/commissions/allowance-rates" ? json({ currentMonth: "2027-01", positions: [], overrides: [], leaders: [] }) : handler?.(url, init);
type Row = LeaderPayrollView["rows"][number];
const leader: Row = {
  memberId: "leader-1", memberName: "Rosa Cruz", position: "SM",
  status: "Released", override: null, netCentavos: 123450, confirmedCentavos: 0, balanceCentavos: 123450,
  deductionsCentavos: 0, adjustmentsCentavos: 0, carriedEarlyBaCentavos: 0, corrections: [], excessEarlyBaCentavos: 0, issues: [], advances: [], sources: [],
  result: { baCentavos: 123450, paCentavos: 0, pbCentavos: 0 },
  appliedTargets: null, rateEffectiveDate: null,
  qualifying: { days: 10, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 },
  extended: { days: 0, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 },
  payments: [{ id: "payment-1", amountCentavos: 123450, paidOn: "2026-12-01", method: "cash", reference: "REF-1", proofId: "proof-1", confirmed: false }],
};

function register(month: string, rows: Row[] = [leader], overrides: Partial<LeaderPayrollView> = {}): LeaderPayrollView {
  return {
    month, positionRates: null, rows, issues: [], lifecycle: "released", liveEnabled: false,
    canPrepare: true, canApprove: true, canWithhold: true, canRecordPayment: true,
    canConfirmPayment: true, canRequestEarly: true, canApproveEarly: true, canCorrect: true, canViewProof: true, ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("leader payroll register", () => {
  it("keeps approval distinct from payment and opens the leader's details", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!));
    }));

    const row = await screen.findByRole("row", { name: /rosa cruz/i });
    expect(within(row).getByText("Released")).toBeInTheDocument();
    expect(within(row).queryByText(/^paid$/i)).not.toBeInTheDocument();
    expect(within(row).getAllByText(/1,234\.50/)).toHaveLength(2);
    fireEvent.click(row);
    const details = await screen.findByRole("dialog", { name: "Rosa Cruz" });
    const exports = within(details).getAllByRole("button", { name: /^export (csv|xlsx)$/i });
    expect(exports).toHaveLength(2);
    fireEvent.click(within(details).getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Export PDF" })).toBeInTheDocument();
    expect(within(details).getByText("Awaiting confirmation")).toBeInTheDocument();
    expect(within(details).queryByRole("group", { name: "Payment receipt exports" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve payroll|confirm payment/i })).not.toBeInTheDocument();
  });

  it("lists the leader actions in detail order without opening the sheet when the row menu opens", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, [{ ...leader, payments: [] }], { liveEnabled: true }));
    }));

    fireEvent.click(await screen.findByRole("button", { name: "Actions for Rosa Cruz" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Export CSV", "Export XLSX", "Export PDF", "Print",
      "Payroll Settings", "Withhold BA", "Correct Payroll", "Request Early BA", "Record Payment",
    ]);
    expect(screen.queryByRole("dialog", { name: "Rosa Cruz" })).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Payroll Settings" }));
    expect(await screen.findByRole("dialog", { name: "Payroll settings · Rosa Cruz" })).toBeInTheDocument();
  });

  it("opens the leader details from the keyboard on a focused row", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, [leader]));
    }));

    const row = await screen.findByRole("row", { name: /rosa cruz/i });
    row.focus();
    expect(row).toHaveFocus();
    fireEvent.keyDown(row, { key: "Enter" });
    expect(await screen.findByRole("dialog", { name: "Rosa Cruz" })).toBeInTheDocument();
  });

  it("switches months without showing the previous month's rows or exporting them", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url) => {
      if (url.pathname !== path) return;
      const month = url.searchParams.get("month")!;
      return json(register(month, month === "2020-02" ? [] : [leader]));
    }));

    await screen.findByRole("row", { name: /rosa cruz/i });
    fireEvent.change(screen.getByLabelText("Payroll Month"), { target: { value: "2020-02" } });
    expect(screen.queryByRole("row", { name: /rosa cruz/i })).not.toBeInTheDocument();
    expect(await screen.findByText("No payroll rows for this month.")).toBeInTheDocument();
    const registerExports = screen.getByRole("group", { name: "Register exports" });
    fireEvent.click(within(registerExports).getByRole("button", { name: /export/i }));
    for (const format of ["CSV", "XLSX", "PDF", "Print"]) {
      expect(await screen.findByRole("menuitem", { name: format })).toHaveAttribute("href", `${path}/export?month=2020-02&format=${format.toLowerCase()}`);
    }
  });

  it("prepares a draft only after confirmation and refreshes the month status", async () => {
    let lifecycle: LeaderPayrollView["lifecycle"] = "draft";
    const commands: unknown[] = [];
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url, request) => {
      if (url.pathname !== path) return;
      if (request?.method === "POST") {
        commands.push(JSON.parse(String(request.body)));
        lifecycle = "closed";
        return json({});
      }
      return json(register(url.searchParams.get("month")!, [leader], { lifecycle, liveEnabled: true }));
    }));

    const prepare = await screen.findByRole("button", { name: "Prepare payroll" });
    const month = (screen.getByLabelText("Payroll Month") as HTMLInputElement).value;
    fireEvent.click(prepare);
    const confirmation = await screen.findByRole("alertdialog");
    expect(commands).toEqual([]);
    fireEvent.click(await within(confirmation).findByRole("button", { name: "Prepare payroll" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Prepare payroll" })).not.toBeInTheDocument());
    expect(commands).toEqual([{ action: "prepare", month }]);
  });

  it("shows a closed month with its settings, without treating closure as payment", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url) => {
      if (url.pathname !== path) return;
      return json(register(url.searchParams.get("month")!, [leader], { lifecycle: "closed", liveEnabled: true }));
    }));

    expect(await screen.findByRole("button", { name: "Approve payroll" })).toBeInTheDocument();
    expect(screen.queryByText("Paid")).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole("row", { name: /rosa cruz/i }));
    const details = await screen.findByRole("dialog", { name: "Rosa Cruz" });
    fireEvent.click(within(details).getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Payroll Settings" }));
    expect(await screen.findByRole("dialog", { name: "Payroll settings · Rosa Cruz" })).toBeInTheDocument();
  });

  it("records exact centavos and leaves the external payment awaiting confirmation", async () => {
    const commands: unknown[] = [];
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url, request) => {
      if (url.pathname !== path) return;
      if (request?.method === "POST") commands.push(JSON.parse(String(request.body)));
      const row = { ...leader, payments: commands.length ? leader.payments : [] };
      return json(register(url.searchParams.get("month") ?? (commands[0] as { month: string }).month, [row], { liveEnabled: true, canRecordPayment: true }));
    }));
    fireEvent.click(await screen.findByRole("row", { name: /rosa cruz/i }));
    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Record Payment" }));
    const form = await screen.findByRole("dialog", { name: "Record Payment" });
    fireEvent.change(within(form).getByLabelText(/amount/i), { target: { value: "1,234.50" } });
    fireEvent.change(within(form).getByLabelText(/^(payment reference)/i), { target: { value: "REF-1" } });
    fireEvent.change(within(form).getByLabelText(/payment proof reference/i), { target: { value: "proof-1" } });
    fireEvent.click(within(form).getByRole("button", { name: "Record Payment" }));
    expect(await screen.findByText("Awaiting confirmation")).toBeInTheDocument();
    expect(commands).toEqual([expect.objectContaining({ action: "record-payment", memberId: "leader-1", amountCentavos: 123450, reference: "REF-1", proof: "proof-1" })]);
  });

  it("records a closed-month correction as a signed adjustment, not a rewrite", async () => {
    const commands: unknown[] = [];
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url, request) => {
      if (url.pathname !== path) return;
      if (request?.method === "POST") commands.push(JSON.parse(String(request.body)));
      return json(register(url.searchParams.get("month")!, [leader], { lifecycle: "closed", liveEnabled: true, canCorrect: true }));
    }));
    fireEvent.click(await screen.findByRole("row", { name: /rosa cruz/i }));
    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Correct Payroll" }));
    const form = await screen.findByRole("dialog", { name: "Correct closed payroll" });
    fireEvent.change(within(form).getByLabelText(/ba adjustment/i), { target: { value: "1,234.50" } });
    fireEvent.change(within(form).getByLabelText(/correction reference/i), { target: { value: "ADJ-1" } });
    fireEvent.change(within(form).getByLabelText(/reason for correction/i), { target: { value: "Fix review" } });
    fireEvent.click(within(form).getByRole("button", { name: "Record correction" }));
    await waitFor(() => expect(commands).toEqual([expect.objectContaining({ action: "correct", memberId: "leader-1", baCentavos: -123450, paCentavos: 0, pbCentavos: 0, reference: "ADJ-1", reason: "Fix review" })]));
  });

  it("only shows a payment receipt after the payment has been confirmed", async () => {
    const confirmed: Row = { ...leader, status: "Paid", confirmedCentavos: 123450, balanceCentavos: 0, payments: [{ ...leader.payments[0], confirmed: true }] };
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, [confirmed], { liveEnabled: true, canConfirmPayment: true }));
    }));
    fireEvent.click(await screen.findByRole("row", { name: /rosa cruz/i }));
    const receipt = within(await screen.findByRole("dialog")).getByRole("group", { name: "Payment receipt exports" });
    fireEvent.click(within(receipt).getByRole("button", { name: /export/i }));
    expect(await screen.findByRole("menuitem", { name: "PDF" })).toHaveAttribute("href", expect.stringMatching(/&format=pdf&memberId=leader-1&paymentId=payment-1$/));
    expect(screen.queryByRole("button", { name: "Confirm payment" })).not.toBeInTheDocument();
  });

  it("hides payroll settings from a reader without the rates permission", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-finance", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!));
    });

    expect(await screen.findByRole("row", { name: /rosa cruz/i })).toBeInTheDocument();
    expect(screen.queryByText("Position terms")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("row", { name: /rosa cruz/i }));
    const details = await screen.findByRole("dialog", { name: "Rosa Cruz" });
    fireEvent.click(within(details).getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Correct Payroll" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Payroll Settings" })).not.toBeInTheDocument();
  });

  it("shows a loading state and allows retry after a failed read", async () => {
    let resolveRequest: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => { resolveRequest = resolve; });
    let failed = true;
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", withSettings((url) => {
      if (url.pathname !== path) return;
      return failed ? pending : json(register(url.searchParams.get("month")!));
    }));

    await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /export/i })).not.toBeInTheDocument();
    resolveRequest(json({ error: { message: "Payroll could not be loaded." } }, 503));
    expect(await screen.findByText("Payroll could not be loaded.")).toBeInTheDocument();
    failed = false;
    fireEvent.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByRole("row", { name: /rosa cruz/i })).toBeInTheDocument();
  });
});

describe("leader overrides on the register", () => {
  const rates = {
    currentMonth: "2027-01", positions: [], leaders: [],
    overrides: [
      { memberId: leader.memberId, memberName: leader.memberName, position: "SM", startMonth: "2026-10", version: 1, ba: 100, pa: null, pbRateBp: null, status: "expired", canEdit: false, canDelete: false },
      { memberId: leader.memberId, memberName: leader.memberName, position: "SM", startMonth: "2027-01", version: 2, ba: 200, pa: null, pbRateBp: null, status: "active", canEdit: true, canDelete: true },
    ],
  };
  const serve: ApiHandler = (url) => {
    if (url.pathname === "/api/v1/commissions/allowance-rates") return json(rates);
    if (url.pathname === settingsPath) return json(settings);
    if (url.pathname === path) return json(register(url.searchParams.get("month")!, [{ ...leader, override: { ba: 200, pa: null, pbRateBp: null } }]));
  };

  it("marks the row and lets a rate manager edit or delete current overrides only", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-admin", serve);
    const row = await screen.findByRole("row", { name: /rosa cruz/i });
    expect(within(row).getByText("Override")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Override" })).toBeEnabled());
    fireEvent.click(row);
    const details = await screen.findByRole("dialog", { name: "Rosa Cruz" });
    expect(within(details).getByText("Applied override")).toBeInTheDocument();
    expect(within(details).getAllByRole("button", { name: "Edit" })).toHaveLength(1);
    expect(within(details).getAllByRole("button", { name: "Delete" })).toHaveLength(1);
    expect(within(details).getByText("Expired")).toBeInTheDocument();
  });

  it("shows Finance the override without any way to change it", async () => {
    renderWithApi(<LeaderPayrollPanel />, "dev-finance", serve);
    const row = await screen.findByRole("row", { name: /rosa cruz/i });
    expect(within(row).getByText("Override")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Override" })).not.toBeInTheDocument();
    fireEvent.click(row);
    const details = await screen.findByRole("dialog", { name: "Rosa Cruz" });
    expect(within(details).getByText("Applied override")).toBeInTheDocument();
    expect(within(details).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });
});
