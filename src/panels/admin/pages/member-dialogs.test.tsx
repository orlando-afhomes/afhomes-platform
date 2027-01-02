import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { OrgMember } from "@/modules/organization/types";
import { json, renderWithApi } from "@/test/api-harness";
import { SalesNetworkMemberDialogs } from "./member-dialogs";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const seller = (id: string) => ({
  id, displayName: "Jose Seller", designation: "SM", branchId: "branch-a", status: "active", accountId: "acct-seller", parentId: "mem-svd-a",
  sellerProfile: {
    firstName: "Jose", middleName: "", noMiddleName: true, lastName: "Seller", suffix: "", mobileNumber: "09170000000", dateOfBirth: "1990-01-01", email: "jose@gmail.com",
    profilePhotoName: null, address: { street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027" },
  },
}) as unknown as OrgMember;

it.each([
  ["locks a team member's sign-in email for a team leader", "dev-svd-a", "mem-sm-a", true],
  ["keeps a leader's own email open", "dev-svd-a", "mem-svd-a", false],
  ["keeps the email open for an Administrator", "dev-admin", "mem-sm-a", false],
])("%s", async (_name, identityId, memberId, locked) => {
  const member = seller(memberId);
  renderWithApi(<SalesNetworkMemberDialogs editMember={member} transferMember={null} onCloseEdit={vi.fn()} onCloseTransfer={vi.fn()} canChangeDesignation={false} />, identityId, (url) => (url.pathname === `/api/v1/members/${memberId}` ? json({ member }) : undefined));
  const email = await screen.findByRole("textbox", { name: /Email/ });
  if (locked) {
    await waitFor(() => expect(email).toBeDisabled());
    expect(screen.getByText("The seller signs in with this email. Ask an Administrator to change it.")).toBeInTheDocument();
  } else expect(email).toBeEnabled();
});
