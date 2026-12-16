import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Swal from "sweetalert2";
import { afterEach, describe, expect, it } from "vitest";
import { json, renderWithApi, type ApiHandler } from "@/test/api-harness";
import type { RoleApprovalView } from "@/modules/accounts/role-approval";
import { RoleApprovalQueue } from "./role-approvals";

const approval: RoleApprovalView = {
  id: "approval-1",
  userId: "account-1",
  userName: "Example Account",
  role: "hr",
  roleName: "HR",
  action: "assign",
  status: "pending",
  source: "manual",
  baseStatus: null,
  baseRoleVersion: null,
  requestedById: "admin-1",
  requestedByName: "Example Administrator",
  requestedAt: "2026-12-16T00:00:00.000Z",
  decidedById: null,
  decidedAt: null,
};

afterEach(() => {
  Swal.close();
});

describe("RoleApprovalQueue", () => {
  it("lets a Super Administrator approve a pending manual role request", async () => {
    const requests: Array<{ method: string; body: unknown }> = [];
    const api: ApiHandler = async (url, init) => {
      if (url.pathname === "/api/v1/role-approvals/approval-1" && init?.method === "POST") {
        requests.push({ method: init.method, body: JSON.parse(String(init.body)) });
        return json({ approval: { ...approval, status: "approved", decidedById: "super-1", decidedAt: "2026-12-16T01:00:00.000Z" } });
      }
      return undefined;
    };
    renderWithApi(<RoleApprovalQueue approvals={[approval]} canDecide showAccountName />, "dev-super-admin", api);
    const user = userEvent.setup();
    expect(screen.getByRole("heading", { name: "Example Account — HR" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const alert = await screen.findByRole("alertdialog", { name: "Approve this role change?" });
    await user.click(within(alert).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(requests).toEqual([{ method: "POST", body: { decision: "approve" } }]));
  });

  it("shows waiting status without approval controls for a non-Super requester", () => {
    const { container } = renderWithApi(<RoleApprovalQueue approvals={[approval]} canDecide={false} />, "dev-admin");
    const queue = within(container);
    expect(queue.getByText("Waiting for Super Administrator approval")).toBeVisible();
    expect(queue.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(queue.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  });
});
