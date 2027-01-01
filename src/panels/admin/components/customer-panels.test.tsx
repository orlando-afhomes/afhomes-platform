import { Crown } from "lucide-react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Customer } from "@/modules/customers/types";
import { LinkedRecordsCard, AuditTabPanel, ContractTabPanel, CustomerInfoCard, CustomerProgressCard, SalesTabPanel } from "./customer-panels";

afterEach(cleanup);

const customer = {
  id: "c-1",
  displayName: "Juan Dela Cruz",
  branchId: "branch-1",
  ownerMemberId: null,
  status: "draft",
  governmentIdType: "Philippine National ID",
  governmentIdNumber: "1234-5678-9012-3456",
} as Customer;

describe("Contract and Sales tabs", () => {
  it("names the contract plan as a heading with its status badge, not a run-on line", () => {
    render(<ContractTabPanel summary={{ title: "Gold VIP", status: "finalized" }} facts={[{ label: "Payment Plan", value: "Spot Cash" }]} contractHref="/admin/sales/contracts/c-1" />);
    expect(screen.getByRole("heading", { name: "Gold VIP" })).toBeVisible();
    expect(screen.getByText("Finalized")).toBeVisible();
    expect(screen.queryByText(/·/)).toBeNull();
    expect(screen.getByRole("link", { name: "Open Contract" })).toHaveAttribute("href", "/admin/sales/contracts/c-1");
  });

  it("shows the sale status and dates in readable form", () => {
    render(<SalesTabPanel summary={{ title: "Gold VIP Sale", status: "pending" }} facts={[{ label: "Recorded", value: "Dec 14, 2026" }]} saleValueCentavos={31_200_000} />);
    expect(screen.getByRole("heading", { name: "Gold VIP Sale" })).toBeVisible();
    expect(screen.getByText("Pending")).toBeVisible();
    expect(screen.getByText("Dec 14, 2026")).toBeVisible();
  });
});

describe("CustomerInfoCard", () => {
  it("shows the whole government ID number on the customer record", () => {
    render(<CustomerInfoCard customer={customer} vipPlanName={null} ownerName="—" recommenderName="—" />);
    expect(screen.getByText(/1234-5678-9012-3456/)).toBeInTheDocument();
  });

  it("splits the referral into its number and date", () => {
    render(<CustomerInfoCard customer={customer} vipPlanName="Gold" ownerName="—" recommenderName="—" referralReference="RF-2026-0001 · dated 2026-12-29" />);
    expect(screen.getByText("RF-2026-0001")).toBeInTheDocument();
    expect(screen.getByText("Dec 29, 2026")).toBeInTheDocument();
    expect(screen.getByText("VIP Gold")).toBeInTheDocument();
  });

  it("shows an optional heading action such as printing the application", () => {
    render(<CustomerInfoCard customer={customer} vipPlanName={null} ownerName="—" recommenderName="—" action={<button type="button">Print Application</button>} />);
    expect(screen.getByRole("button", { name: "Print Application" })).toBeInTheDocument();
  });
});

describe("LinkedRecordsCard", () => {
  it("labels every detail and opens the matching tab", () => {
    const onOpen = vi.fn();
    render(<LinkedRecordsCard contract={{ status: "finalized", details: [{ icon: Crown, label: "VIP Plan", value: "Gold" }] }} sale={null} membership={null} onOpen={onOpen} />);
    expect(screen.getByText("VIP Plan")).toBeInTheDocument();
    expect(screen.getAllByText("Not created yet.")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Open Sale" }));
    expect(onOpen).toHaveBeenCalledWith("sales");
  });
});

describe("CustomerProgressCard", () => {
  const steps = () => screen.getAllByRole("listitem").map((item) => item.textContent);

  it("marks the contract step done only once the contract is finalized", () => {
    const { rerender } = render(<CustomerProgressCard submittedAt="2027-01-01" contractStatus="submitted" membershipStatus="pending" />);
    expect(steps()[1]).toContain("Contract FinalizedPending");
    expect(steps()[2]).toContain("Membership ActivatedPending");
    rerender(<CustomerProgressCard submittedAt="2027-01-01" contractStatus="finalized" membershipStatus="active" />);
    expect(steps()[1]).toContain("Contract FinalizedDone");
    expect(steps()[2]).toContain("Membership ActivatedDone");
    // A later cancellation does not undo the steps that happened; one that never happened is not claimed.
    rerender(<CustomerProgressCard submittedAt="2027-01-01" contractStatus="cancelled" contractDate="2026-12-07" membershipStatus="cancelled" />);
    expect(steps()[1]).toContain("Contract FinalizedDone");
    expect(steps()[2]).toContain("Membership ActivatedPending");
  });
});

describe("AuditTabPanel", () => {
  const events = [{ id: "audit-1", label: "Customer approved", timestamp: "2026-12-01T04:00:00Z" }];

  it("shows the customer's events only when audit access is granted", () => {
    const { rerender } = render(<AuditTabPanel events={events} authorized={false} />);
    expect(screen.getByText("Audit history is restricted.")).toBeInTheDocument();
    expect(screen.queryByText("Customer approved")).not.toBeInTheDocument();

    rerender(<AuditTabPanel events={events} authorized />);
    expect(screen.getByText("Customer approved")).toBeInTheDocument();
  });

  it("lets an authorized user retry a failed audit request", () => {
    const onRetry = vi.fn();
    const failedRequest = { failed: true, onRetry };
    render(<AuditTabPanel events={[]} authorized {...failedRequest} />);

    expect(screen.getByRole("alert")).toHaveTextContent("We could not load audit history");
    expect(screen.queryByText("No audit events.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows an empty history only after loading completes", () => {
    const pendingRequest = { loading: true };
    const { rerender } = render(<AuditTabPanel events={[]} authorized {...pendingRequest} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading audit history");
    expect(screen.queryByText("No audit events.")).not.toBeInTheDocument();

    rerender(<AuditTabPanel events={[]} authorized />);
    expect(screen.getByText("No audit events.")).toBeInTheDocument();
  });
});
