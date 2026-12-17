import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IgpSaleView } from "@/data/contracts/igp-repository";
import { IgpReceiptDialog } from "./igp-dialogs";

vi.mock("@/data/igp-queries", () => ({ useIgpAction: () => ({ mutateAsync: vi.fn(), isPending: false }) }));
vi.mock("@/data/igp-catalog", () => ({ useIgpCatalog: () => ({ data: undefined, isLoading: false }) }));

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
