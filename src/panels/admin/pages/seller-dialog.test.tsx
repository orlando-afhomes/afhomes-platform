import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Swal from "sweetalert2";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrgMember } from "@/modules/organization/types";
import { AppToaster } from "@/shared/components/modern/app-toaster";
import { json, renderWithApi } from "@/test/api-harness";
import { AccreditedSellerDialog } from "./seller-dialog";

afterEach(() => {
  cleanup();
  Swal.close();
  vi.unstubAllGlobals();
});

function renderDialog(onClose = vi.fn()) {
  renderWithApi(<AccreditedSellerDialog mode="IST" open onClose={onClose} />, "dev-super-admin");
  return onClose;
}

describe("AccreditedSellerDialog existing employee", () => {
  it("prefills shared details, locks account identity and sensitive fields, and clears missing details when switching employees", async () => {
    renderWithApi(<AccreditedSellerDialog mode="IST" open onClose={vi.fn()} />, "dev-super-admin", (url) => {
      if (url.pathname === "/api/v1/staff") {
        return json({ items: [
          { id: "staff-1", displayName: "Ana Maria Cruz Reyes Jr.", position: "Clerk", status: "active", accountId: "acct-1", firstName: "Ana Maria", middleName: "Cruz", lastName: "Reyes", suffix: "Jr.", dateOfBirth: "1990-01-02", gender: "Female", civilStatus: "Single", mobileNumber: "09171234567", governmentIdType: "Passport", governmentIdNumber: "P1234567A", facebook: "Ana Reyes", tin: "123456789", avatarUrl: "/api/v1/staff/staff-1/avatar/file-1", avatarFile: { fileName: "ana.png", contentType: "image/png" } },
          { id: "staff-2", displayName: "Ben Santos", position: "Clerk", status: "active", accountId: "acct-2" },
        ] });
      }
      if (url.pathname === "/api/v1/accounts") {
        return json({ items: [{ id: "acct-1", email: "ana@example.test" }, { id: "acct-2", email: "ben@example.test" }] });
      }
      if (url.pathname === "/api/v1/staff/staff-1/avatar/file-1") {
        return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
      }
      return undefined;
    });
    const user = userEvent.setup();
    expect(await screen.findByLabelText(/first name/i)).toBeEnabled();
    await user.click(await screen.findByRole("radio", { name: /existing employee/i }));
    await user.click(await screen.findByRole("combobox", { name: /existing employee/i }));
    await user.click(await screen.findByRole("option", { name: /Ana Maria Cruz Reyes/ }));

    expect(screen.getByLabelText(/first name/i)).toHaveValue("Ana Maria");
    expect(screen.getByLabelText(/middle name/i)).toHaveValue("Cruz");
    expect(screen.getByLabelText(/birth date/i)).toHaveValue("1990-01-02");
    expect(screen.getByRole("radio", { name: "Female" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Single" })).toBeChecked();
    expect(screen.getByLabelText(/mobile number/i)).toHaveValue("171234567");
    expect(screen.getByLabelText(/id number/i)).toHaveValue("P1234567A");
    expect(screen.getByRole("combobox", { name: "Government ID" })).toBeDisabled();
    expect(screen.getByLabelText(/id number/i)).toBeDisabled();
    expect(screen.getByLabelText(/first name/i)).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Email" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Email domain" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByLabelText(/facebook/i)).toHaveValue("Ana Reyes");
    expect(screen.getByLabelText(/facebook/i)).toBeDisabled();
    expect(screen.getByLabelText(/TIN/i)).toHaveValue("123-456-789");
    expect(screen.getByLabelText(/TIN/i)).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Back" }));

    await user.click(screen.getByRole("combobox", { name: /existing employee/i }));
    await user.click(await screen.findByRole("option", { name: /Ben Santos/ }));
    expect(screen.getByLabelText(/last name/i)).toHaveValue("Santos");
    expect(screen.getByLabelText(/birth date/i)).toHaveValue("");
    expect(screen.getByLabelText(/mobile number/i)).toHaveValue("");
    expect(screen.getByRole("radio", { name: "Female" })).not.toBeChecked();
    expect(screen.getByLabelText(/id number/i)).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Government ID" })).toBeEnabled();
    expect(screen.getByLabelText(/id number/i)).toBeEnabled();
    await user.type(screen.getByLabelText(/id number/i), "P7654321A");
    expect(screen.getByLabelText(/id number/i)).toHaveValue("P7654321A");
    expect(screen.queryByAltText("Selected profile photo preview")).toBeNull();
  });

  it("copies the employee's private photo into the seller form", async () => {
    const photoRequests: string[] = [];
    const createdFiles: File[] = [];
    const OriginalFile = globalThis.File;
    vi.stubGlobal("File", class extends OriginalFile {
      constructor(parts: BlobPart[], name: string, options?: FilePropertyBag) {
        super(parts, name, options);
        createdFiles.push(this);
      }
    });
    renderWithApi(<AccreditedSellerDialog mode="IST" open onClose={vi.fn()} />, "dev-super-admin", (url) => {
      if (url.pathname === "/api/v1/staff") {
        return json({ items: [{ id: "staff-1", displayName: "Ana Reyes", position: "Clerk", status: "active", accountId: "acct-1", avatarUrl: "/api/v1/staff/staff-1/avatar/file-1", avatarFile: { fileName: "ana.png", contentType: "image/png" } }] });
      }
      if (url.pathname === "/api/v1/accounts") {
        return json({ items: [{ id: "acct-1", email: "ana@example.test" }] });
      }
      if (url.pathname === "/api/v1/staff/staff-1/avatar/file-1") {
        photoRequests.push(url.pathname);
        return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
      }
      return undefined;
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: /existing employee/i }));
    await user.click(await screen.findByRole("combobox", { name: /existing employee/i }));
    await user.click(await screen.findByRole("option", { name: /Ana Reyes/ }));

    expect(await screen.findByAltText("Selected profile photo preview")).toHaveAttribute("src", "/api/v1/staff/staff-1/avatar/file-1");
    expect(screen.getByText("ana.png")).toBeInTheDocument();
    await waitFor(() => expect(photoRequests).toEqual(["/api/v1/staff/staff-1/avatar/file-1"]));
    await waitFor(() => expect(createdFiles).toHaveLength(1));
    expect(createdFiles[0]).toMatchObject({ name: "ana.png", type: "image/png", size: 3 });
  });

  it("does not offer a seller who has no staff record", async () => {
    renderWithApi(<AccreditedSellerDialog mode="IST" open onClose={vi.fn()} />, "dev-super-admin", (url) => {
      if (url.pathname === "/api/v1/staff") {
        return json({ items: [{ id: "staff-1", displayName: "Ana Reyes", position: "Clerk", departmentId: "d", status: "active", email: "ana@afhomes.com.ph", createdAt: "2026-01-01", avatarUrl: null, accountId: "acct-1" }] });
      }
      if (url.pathname === "/api/v1/accounts") {
        return json({ items: [{ id: "acct-1", displayName: "Ana Reyes", email: "ana@afhomes.com.ph", roleIds: ["clerk"], status: "active", departmentId: "d", createdAt: "2026-01-01" }] });
      }
      if (url.pathname === "/api/v1/members") {
        return json({ items: [{ id: "mem-seller", displayName: "Manny Seller", designation: "SM", accountId: "acct-seller" }] });
      }
      return undefined;
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: /existing employee/i }));
    await user.click(await screen.findByRole("combobox", { name: /existing employee/i }));

    expect(await screen.findByRole("option", { name: /Ana Reyes/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Manny Seller/ })).toBeNull();
  });
});

describe("AccreditedSellerDialog alignment", () => {
  it("collects gender, civil status and government ID on the Personal step", async () => {
    renderDialog();

    expect(await screen.findByText("Personal Details")).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Gender" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Civil Status" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Government ID" })).toBeInTheDocument();
  });

  it("shows the identity choices as cards", async () => {
    renderDialog();

    expect(await screen.findByText("New Individual")).toBeInTheDocument();
    expect(screen.getByText("Existing Employee")).toBeInTheDocument();
    expect(document.querySelectorAll('[role=dialog] [data-slot="radio-card"]').length).toBeGreaterThanOrEqual(2);
  });

  it("hides each identity detail behind an info tooltip", async () => {
    renderDialog();
    const user = userEvent.setup();

    const newCard = (await screen.findByText("New Individual")).closest('[data-slot="radio-card"]') as HTMLElement;
    expect(within(newCard).queryByText("Create a new seller profile and login.")).toBeNull();

    await user.click(within(newCard).getByRole("button", { name: "Field guide" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Create a new seller profile and login.");
    expect(screen.getByRole("radio", { name: "New Individual" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("AccreditedSellerDialog closing", () => {
  it("closes at once when nothing was entered", async () => {
    const onClose = renderDialog();
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks before discarding typed details and keeps them when the user stays", async () => {
    const onClose = renderDialog();
    const user = userEvent.setup();
    const firstName = await screen.findByLabelText(/first name/i);
    await user.type(firstName, "Juan");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    const alert = await screen.findByRole("alertdialog", { name: "Discard this form?" });
    expect(onClose).not.toHaveBeenCalled();
    await user.click(within(alert).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/first name/i)).toHaveValue("Juan");
  });

  it("closes after the user confirms the discard", async () => {
    const onClose = renderDialog();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/first name/i), "Juan");
    await user.keyboard("{Escape}");
    const alert = await screen.findByRole("alertdialog", { name: "Discard this form?" });
    await user.click(within(alert).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("does not close when the dim background is clicked", async () => {
    const onClose = renderDialog();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/first name/i), "Juan");
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;
    await user.click(overlay);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByLabelText(/first name/i)).toHaveValue("Juan");
  });
});

describe("AccreditedSellerDialog returning seller without a login", () => {
  it("starts in new-login mode with the password fields", async () => {
    const returningMember = {
      id: "mem-old", displayName: "Old Seller", designation: "OST", branchId: "branch-a", status: "inactive",
      accountId: null, parentId: null, teamName: null,
      sellerProfile: {
        firstName: "Old", middleName: "", lastName: "Seller", suffix: "",
        mobileNumber: "09170000000", dateOfBirth: "1990-01-01", email: "old-seller@example.test",
        profilePhotoName: null,
        address: { street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027" },
        governmentIdType: "Passport", governmentIdNumber: "P1234567",
        cardApplicationDate: "2025-01-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
        gender: "Male", civilStatus: "Single",
      },
    } as unknown as OrgMember;
    renderWithApi(<AccreditedSellerDialog mode="OST" open onClose={vi.fn()} returningMember={returningMember} />, "dev-super-admin");
    expect(await screen.findByText(/without a login/i)).toBeInTheDocument();
    expect(await screen.findByText("Starting Password")).toBeInTheDocument();
    expect(document.getElementById("seller-password")).toBeInTheDocument();
  });

  it("says the seller waits for approval when the server saved it as pending", async () => {
    const sponsor = { id: "mem-sm-a", displayName: "Jose Sponsor", designation: "SM", branchId: "branch-a", status: "active", accountId: null, parentId: null, aaNumber: "AAI26010001" };
    const returningMember = {
      id: "mem-old", displayName: "Old Seller", designation: "OST", branchId: "branch-a", status: "inactive",
      accountId: null, parentId: sponsor.id, teamName: null,
      sellerProfile: {
        firstName: "Old", middleName: "", noMiddleName: true, lastName: "Seller", suffix: "",
        mobileNumber: "09170000000", dateOfBirth: "1990-01-01", email: "old-seller@example.test",
        profilePhotoName: null,
        address: { street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027" },
        governmentIdType: "Passport", governmentIdNumber: "P1234567",
        cardApplicationDate: "2025-01-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
        gender: "Male", civilStatus: "Single",
      },
    } as unknown as OrgMember;
    renderWithApi(<><AccreditedSellerDialog mode="OST" open onClose={vi.fn()} returningMember={returningMember} /><AppToaster /></>, "dev-super-admin", (url, init) => {
      if (init?.method === "POST") return json({ memberId: "mem-old", accountId: "acct-1", accreditationId: "acc-1", aaNumber: "AAO27010001", expiryDate: "2028-01-01", adminStatus: "pending" });
      if (url.pathname === "/api/v1/members/eligible-parents" || url.pathname === "/api/v1/members") return json({ items: [sponsor] });
      if (url.pathname.includes("reference")) return json({ items: [{ id: "ref-1", list: "program-category", value: "vip_privilege_card_holder", label: "VIP Privilege Card Holder", status: "active", sortOrder: 1 }] });
      return undefined;
    });
    const user = userEvent.setup();
    await screen.findByText("Starting Password");
    await user.type(document.getElementById("seller-password")!, "Test-only-12345");
    await user.type(document.getElementById("seller-confirm-password")!, "Test-only-12345");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("combobox", { name: /Sponsor/ }));
    await user.click(await screen.findByRole("option", { name: /Jose Sponsor/ }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("combobox", { name: /Accreditation Status/ }));
    await user.click(await screen.findByRole("option", { name: "Accredited" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Create & Accredit Seller" }));
    const alert = await screen.findByRole("alertdialog");
    await user.click(within(alert).getAllByRole("button").find((button) => button.textContent !== "Cancel")!);
    expect(await screen.findByText("Seller saved. Waiting for the Administrator's approval.")).toBeInTheDocument();
    expect(screen.getByText(/Reserved AAO27010001; accreditation stays Pending/)).toBeInTheDocument();
    expect(screen.queryByText(/successfully created and accredited/)).toBeNull();
  }, 30_000);
});

describe("AccreditedSellerDialog for a clerk", () => {
  it("does not offer Existing Employee without the employee list and says who can help", async () => {
    renderWithApi(<AccreditedSellerDialog mode="OST" open onClose={vi.fn()} />, "dev-clerk");
    expect(await screen.findByText("To add an existing employee as a seller, ask the Administrator.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /existing employee/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("radio", { name: "New Individual" })).toHaveAttribute("aria-checked", "true");
  });

  it("keeps the choice for a Super Administrator", async () => {
    renderDialog();
    expect(await screen.findByRole("radio", { name: /existing employee/i })).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByText(/ask the Administrator/)).toBeNull();
  });
});
