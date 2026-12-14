import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CommissionPositionRateSettings } from "./commission-settings";

const { markRecordsRead } = vi.hoisted(() => ({ markRecordsRead: vi.fn() }));
vi.mock("@/shared/providers/notifications-provider", () => ({
  useNotifications: () => ({
    unreadRecords: new Map([
      ["commission-position-rate\u0000VIP-SM-DSC", ["rate-sm"]],
      ["commission-position-rate\u0000VIP-OST-DSC", ["rate-ost"]],
    ]),
    markRecordsRead,
    recordFeedReady: true,
  }),
}));
vi.mock("@/data/business-queries", () => ({
  useSaveVipPositionRate: () => ({ isPending: false }),
}));

afterEach(() => {
  cleanup();
  markRecordsRead.mockClear();
});

it("reads only the approved position rate whose details are opened", async () => {
  const user = userEvent.setup();
  render(<CommissionPositionRateSettings rates={[
    { designation: "SM", role: "DSC", rateBp: 400, approvalReference: "Approved SM rate" },
    { designation: "OST", role: "DSC", rateBp: 200, approvalReference: "Approved OST rate" },
  ]} />);

  await user.click(screen.getByRole("button", { name: "Set Standard" }));
  expect(screen.getByRole("dialog", { name: "Set Approved VIP Standard" })).toBeInTheDocument();
  expect(markRecordsRead).not.toHaveBeenCalled();
  await user.keyboard("{Escape}");

  const row = screen.getByText("Approved SM rate").closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: /^Actions for / }));
  expect(await screen.findByRole("menuitem", { name: "Edit Standard" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(row).toHaveAccessibleDescription("Unread");
  await user.click(row);
  expect(screen.getByRole("dialog", { name: "VIP Position Rate" })).toHaveTextContent("Approved SM rate");
  expect(markRecordsRead.mock.calls).toEqual([[["rate-sm"]]]);

  // Edit opens the form for that standard, with the position and type fixed and the rate filled in.
  await user.click(screen.getByRole("button", { name: "Edit Standard" }));
  const dialog = await screen.findByRole("dialog", { name: "Edit Approved VIP Standard" });
  expect(dialog).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: /Approved Standard/ })).toHaveValue("4");
  expect(screen.getByRole("textbox", { name: /Approval Reference/ })).toHaveValue("");
});
