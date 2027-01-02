import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IgpRegister, IgpSaleView } from "@/data/contracts/igp-repository";
import { IgpReceiptDialog, IgpRecordDetailDialog, IgpSaleDialog } from "./igp-dialogs";

const catalog = {
  projects: [{ id: "p1", name: "Test Project", status: "active" }],
  units: ["Lot 1", "Lot 2", "Lot 3"].map((unitOrLot, index) => ({ id: `u${index + 1}`, projectId: "p1", unitOrLot, propertyOwner: "Owner", status: "active" })),
};

vi.mock("@/data/igp-queries", () => ({ useIgpAction: () => ({ mutateAsync: vi.fn(), isPending: false }) }));
vi.mock("@/data/igp-catalog", () => ({ useIgpCatalog: () => ({ data: catalog, isLoading: false }) }));

afterEach(cleanup);

describe("IgpReceiptDialog", () => {
  it("shows the automatic cash placeholder and short helper text", () => {
    render(<IgpReceiptDialog sale={{ id: "igp-1" } as IgpSaleView} onClose={vi.fn()} />);
    const receipt = screen.getByLabelText(/Invoice \/ Receipt number/i);
    expect(receipt).toBeDisabled();
    expect(receipt).toHaveAttribute("placeholder", "Assigned Automatically");
    expect(screen.getByText("Payment reference is generated automatically.")).toBeInTheDocument();
  });
});

describe("IgpSaleDialog", () => {
  const register = {
    sellers: [{ value: "m1", label: "Lucia Seller", designation: "SM", branchId: "b" }], accreditations: [{ memberId: "m1" }], buyers: [],
    sales: [{ id: "s1", unitId: "u1", status: "pending", seriesNumber: "A1" }, { id: "s2", unitId: "u2", status: "cancelled", seriesNumber: "A2" }],
  } as unknown as IgpRegister;
  const choose = async (field: RegExp, option: RegExp) => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: field }));
    await user.click(await screen.findByRole("option", { name: option }));
  };

  it("marks a lot that is already in an active sale and still lets it be chosen", async () => {
    render(<IgpSaleDialog register={register} mode="record" onClose={vi.fn()} />);
    await choose(/^project/i, /Test Project/);
    await userEvent.setup().click(screen.getByRole("combobox", { name: /unit or lot/i }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Lot 1 (already in sale A1)", "Lot 2", "Lot 3"]);
    await userEvent.setup().click(screen.getByRole("option", { name: /Lot 1/ }));
    expect((screen.getByRole("combobox", { name: /unit or lot/i }) as HTMLInputElement).value).toBe("Lot 1 (already in sale A1)");
  });

  it("tells a Clerk to ask an Administrator when the closing seller is also the referrer", async () => {
    const { rerender } = render(<IgpSaleDialog register={register} mode="record" canManage={false} onClose={vi.fn()} />);
    await choose(/closing seller/i, /Lucia/);
    await choose(/referrer/i, /Lucia/);
    expect(screen.getByRole("alert")).toHaveTextContent("The closing seller is also the referrer. Ask an Administrator to save this sale.");
    expect(screen.queryByLabelText(/Referral form date/i)).toBeNull();
    rerender(<IgpSaleDialog register={register} mode="record" canManage onClose={vi.fn()} />);
    expect(screen.getByLabelText(/Referral form date/i)).toBeInTheDocument();
  });
});

describe("IgpRecordDetailDialog", () => {
  it("shows the approved payments as the most that can be refunded", () => {
    render(<IgpRecordDetailDialog sale={{ id: "s1", documents: [], collectedCentavos: 40_000_000 } as unknown as IgpSaleView} mode="cancel" onClose={vi.fn()} />);
    expect(screen.getByText("Approved payments on this sale: ₱400,000.00. The refund cannot be more.")).toBeInTheDocument();
  });
});
