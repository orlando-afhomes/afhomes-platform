import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Swal from "sweetalert2";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StaffMember } from "@/modules/organization/types";
import { json, renderWithApi } from "@/test/api-harness";
import { StaffDialogs } from "./staff-dialogs";

afterEach(() => {
  cleanup();
  Swal.close();
  vi.unstubAllGlobals();
});

const staff: StaffMember = {
  id: "staff-1",
  displayName: "Ana Santos Reyes",
  position: "Clerk",
  departmentId: "dept-1",
  status: "active",
  email: "ana@afhomes.com.ph",
  createdAt: "2026-01-01",
  avatarUrl: null,
  accountId: "acct-1",
  firstName: "Ana",
  middleName: "Santos",
  lastName: "Reyes",
  mobileNumber: "09171234567",
  street: "123 Mabini Street",
  province: "Metro Manila",
  city: "Makati City",
  barangay: "Poblacion",
  postalCode: "1200",
  telephone: "0285501000",
  gender: "Male",
  civilStatus: "Single",
  dateOfBirth: "1990-01-01",
  governmentIdType: "Philippine National ID",
  governmentIdNumber: "123456789012",
};

function apiHandler(url: URL) {
  if (url.pathname === "/api/v1/departments") {
    return json({ items: [{ id: "dept-1", name: "Smart System Department", code: "SSD", description: "", headStaffId: null, status: "active" }] });
  }
  if (url.pathname === "/api/v1/roles/options") {
    return json({
      items: [{ id: "role-1", name: "Clerk", departmentId: "dept-1", moduleIds: [], status: "active", createdAt: "2026-01-01", isProtected: false, manageable: true, assignable: true }],
    });
  }
  if (url.pathname === "/api/v1/staff") {
    return json({ items: [] });
  }
  if (url.pathname === "/api/v1/staff/policies") {
    return json({
      policies: {
        [staff.id]: { canDelete: false, deleteRestriction: null, assignmentRestriction: null, identityRestriction: null, linkedAccount: null },
      },
    });
  }
  if (url.pathname === "/api/v1/accounts/policies") {
    return json({ policies: { creatableRoles: [], accounts: {} } });
  }
  return undefined;
}

function renderForm({
  editStaff = null,
  onCloseForm = vi.fn(),
}: {
  editStaff?: StaffMember | null;
  onCloseForm?: () => void;
} = {}) {
  renderWithApi(
    <StaffDialogs
      open
      editStaff={editStaff}
      profileStaff={null}
      onCloseForm={onCloseForm}
      onCloseProfile={() => undefined}
    />,
    "dev-super-admin",
    apiHandler,
  );
  return onCloseForm;
}

describe("StaffForm steps", () => {
  it("edits an employment position without choosing a department role", async () => {
    renderForm({ editStaff: staff });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("textbox", { name: "Position" })).toHaveValue(staff.position);
    expect(screen.queryByRole("combobox", { name: "Role" })).toBeNull();
  });
  it("blocks Next on Personal until its errors are fixed", async () => {
    renderForm();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Next" }));

    expect(await screen.findByText("First name is required.")).toBeTruthy();
    expect(screen.getByText("Personal Details")).toBeTruthy();
  });

  it("skips the Account step when editing", async () => {
    renderForm({ editStaff: staff });

    const progress = await screen.findByRole("list", { name: "Progress" });
    expect(within(progress).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.queryByText("Account")).toBeNull();
  });

  it("orders the name fields First, Middle, Last", async () => {
    renderForm();

    const first = await screen.findByLabelText(/first name/i);
    const middle = screen.getByLabelText(/middle name/i);
    const last = screen.getByLabelText(/last name/i);

    expect(first.compareDocumentPosition(middle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(middle.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the address before the additional information so the landline area code follows it", async () => {
    renderForm({ editStaff: staff });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Next" }));

    const street = await screen.findByLabelText(/No\.\/Street\/Subdivision/i);
    const extra = screen.getByText("Additional Information (Optional)");
    expect(street.compareDocumentPosition(extra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("collects Birth Date on the Personal step and requires it", async () => {
    renderForm();
    const user = userEvent.setup();

    expect(await screen.findByLabelText(/birth date/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Birth date must be valid.")).toBeTruthy();
  });

  it("keeps the contact fields on the Personal step with the names", async () => {
    renderForm();

    expect(await screen.findByLabelText("Mobile Number")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Email" })).toBeInTheDocument();
  });
});

describe("StaffForm review transition", () => {
  it("stops at Review and swaps Next for a separate submit button", async () => {
    const onClose = renderForm({ editStaff: staff });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    const lastNext = screen.getByRole("button", { name: "Next" });
    await user.click(lastNext);

    expect(await screen.findByText("Review and Confirmation")).toBeTruthy();
    expect(screen.getByText("0285501000")).toBeTruthy();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).not.toBe(lastNext);
    expect(save).toHaveAttribute("type", "submit");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("StaffForm landline", () => {
  async function openContact() {
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Next" }));
    return user;
  }

  it("shows the address area code next to a local number", async () => {
    renderForm({ editStaff: { ...staff, telephone: "85501000" } });
    await openContact();

    expect(await screen.findByLabelText("Landline")).toHaveValue("85501000");
    expect(screen.getByText("+63 (02)")).toBeTruthy();
  });

  it("hides the prefix when the stored number already contains the area code", async () => {
    renderForm({ editStaff: staff });
    await openContact();

    expect(await screen.findByLabelText("Landline")).toHaveValue("0285501000");
    expect(screen.queryByText("+63 (02)")).toBeNull();
  });

  it("shows a full number with a different area code as stored, without the address prefix", async () => {
    renderForm({ editStaff: { ...staff, telephone: "0325551234" } });
    await openContact();

    expect(await screen.findByLabelText("Landline")).toHaveValue("0325551234");
    expect(screen.queryByText("+63 (02)")).toBeNull();
  });

  it("allows an unchanged legacy local number while editing", async () => {
    renderForm({ editStaff: { ...staff, telephone: "8550100" } });
    const user = await openContact();

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("combobox", { name: "Department" })).toBeTruthy();
    expect(screen.queryByText("Landline must be 8 digits for Metro Manila (02).")).toBeNull();
  });

  it("rejects a changed local landline of the wrong length", async () => {
    renderForm({ editStaff: { ...staff, telephone: "8550100" } });
    const user = await openContact();
    const landline = screen.getByLabelText("Landline");
    await user.clear(landline);
    await user.type(landline, "855010");
    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Landline must be 8 digits for Metro Manila (02).")).toBeTruthy();
    expect(screen.getByText("Additional Information (Optional)")).toBeTruthy();
  });

  it("does not apply the loose rule to a typed number that only looks area-coded", async () => {
    renderForm({ editStaff: { ...staff, telephone: "8550100" } });
    const user = await openContact();
    const landline = screen.getByLabelText("Landline");
    await user.clear(landline);
    await user.type(landline, "021234567");

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Landline must be 8 digits for Metro Manila (02).")).toBeTruthy();
  });

  it("shows the area code in the Review summary for a local landline", async () => {
    renderForm({ editStaff: { ...staff, telephone: "85501000" } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Review and Confirmation")).toBeTruthy();
    expect(screen.getByText("(02) 85501000")).toBeTruthy();
  });
});

describe("StaffForm closing", () => {
  it("keeps the form open when the dim background is clicked", async () => {
    const onClose = renderForm();
    const user = userEvent.setup();
    const firstName = await screen.findByLabelText(/first name/i);
    await user.type(firstName, "Juan");

    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;
    await user.click(overlay);

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(firstName).toHaveValue("Juan");
  });

  it("asks before discarding a dirty form and keeps it when the user stays", async () => {
    const onClose = renderForm();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/first name/i), "Juan");

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    const alert = await screen.findByRole("alertdialog", { name: "Discard this form?" });
    expect(onClose).not.toHaveBeenCalled();
    await user.click(within(alert).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByLabelText(/first name/i)).toHaveValue("Juan");
  });
});
