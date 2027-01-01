import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Swal from "sweetalert2";
import type { LinkedAccountSummary } from "@/modules/accounts/types";
import type { StaffMember } from "@/modules/organization/types";
import { ApiWrapper, json, sessionBody, stubApi } from "@/test/api-harness";
import { useUpdateStaff } from "@/data/queries";
import { render } from "@testing-library/react";
import { MyAccountPage } from "./my-account";

afterEach(() => {
  Swal.close();
  cleanup();
});

const staff: StaffMember = {
  id: "staff-1",
  displayName: "Orlando Dela Cruz",
  position: "Super Administrator",
  departmentId: "dept-1",
  status: "active",
  email: "orlandodelacruz@afhomes.com.ph",
  createdAt: "2026-01-01",
  avatarUrl: null,
  accountId: "acct-1",
  firstName: "Orlando",
  middleName: "",
  lastName: "Dela Cruz",
  street: "123 Mabini Street",
  province: "Metro Manila",
  city: "Makati City",
  barangay: "Poblacion",
  postalCode: "1200",
  gender: "Male",
  civilStatus: "Single",
  governmentIdType: "Philippine National ID",
  governmentIdNumber: "123456789012",
  tin: "837538674",
  dateOfBirth: "1990-05-04",
};

const linkedAccount: LinkedAccountSummary = {
  id: "acct-1",
  email: staff.email,
  status: "active",
  isProtected: true,
  allowedStatuses: [],
};

function renderPage() {
  const fetchMock = stubApi("dev-super-admin", (url, init) => {
    if (url.pathname === "/api/v1/staff/self") return json({ profile: { staff, linkedAccount } });
    if (url.pathname === "/api/v1/departments") {
      return json({ items: [{ id: "dept-1", name: "Smart System Department", code: "SSD", description: "", headStaffId: null, status: "active" }] });
    }
    if (url.pathname === "/api/v1/roles/options") {
      return json({ items: [{ id: "role-1", name: "Super Admin", departmentId: "dept-1", moduleIds: ["dashboard"], status: "active", createdAt: "2026-01-01", isProtected: true, manageable: true, assignable: true }] });
    }
    if (url.pathname === `/api/v1/staff/${staff.id}` && init?.method === "POST") {
      return json({ staff: { ...staff, firstName: "Orly", displayName: "Orly Dela Cruz" } });
    }
    return undefined;
  });
  render(<ApiWrapper><MyAccountPage /></ApiWrapper>);
  return fetchMock;
}

/** My Account opens read-only; the Edit button is the only way into the form. */
async function openEdit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText("Personal Details");
}

/** The profile is saved from Review: press Next through Personal, Contact & Address and Employment. */
async function goToReview(user: ReturnType<typeof userEvent.setup>) {
  for (let index = 0; index < 3; index += 1) {
    await user.click(await screen.findByRole("button", { name: "Next" }));
  }
  await screen.findByText("Review and Confirmation");
}

async function goBackToPersonal(user: ReturnType<typeof userEvent.setup>) {
  for (let index = 0; index < 3; index += 1) {
    await user.click(await screen.findByRole("button", { name: "Back" }));
  }
}

/** Contact & Address is the second step, reached with one Next from Personal. */
async function openContactStep(user: ReturnType<typeof userEvent.setup>) {
  await openEdit(user);
  await user.click(await screen.findByRole("button", { name: "Next" }));
  await screen.findByText("Contact Information");
}

function UpdateHarness() {
  const update = useUpdateStaff();
  return (
    <button type="button" onClick={() => void update.mutateAsync({ id: staff.id, displayName: "Orly Dela Cruz", firstName: "Orly" })}>
      Do update
    </button>
  );
}

describe("My Account profile", () => {
  it("shows split name fields and disables Save until changed", async () => {
    const user = userEvent.setup();
    renderPage();
    await openEdit(user);
    const firstName = document.getElementById("account-first-name") as HTMLInputElement;
    expect(document.getElementById("account-last-name")).toHaveValue("Dela Cruz");
    await waitFor(() => expect(firstName).not.toBeDisabled());

    await goToReview(user);
    expect(screen.getByRole("button", { name: "Save Changes" })).toBeDisabled();
    await goBackToPersonal(user);

    const edited = document.getElementById("account-first-name") as HTMLInputElement;
    await user.clear(edited);
    await user.type(edited, "Orly");
    await goToReview(user);
    expect(screen.getByRole("button", { name: "Save Changes" })).toBeEnabled();
    await goBackToPersonal(user);

    const again = document.getElementById("account-first-name") as HTMLInputElement;
    await user.clear(again);
    await user.type(again, "Orlando");
    await goToReview(user);
    expect(screen.getByRole("button", { name: "Save Changes" })).toBeDisabled();
  });

  it("opens read-only and only the Edit button opens the form", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText("Profile Information")).toBeTruthy();
    expect(document.getElementById("account-first-name")).toBeNull();
    expect(screen.queryByRole("list", { name: "Progress" })).toBeNull();

    await openEdit(user);
    expect(document.getElementById("account-first-name")).toBeTruthy();

    // Nothing was changed, so Cancel returns to the read-only view without a prompt.
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Profile Information")).toBeTruthy();
    expect(document.getElementById("account-first-name")).toBeNull();
  });

  it("asks before discarding edits made after Edit", async () => {
    const user = userEvent.setup();
    renderPage();
    await openEdit(user);
    const firstName = document.getElementById("account-first-name") as HTMLInputElement;
    await user.clear(firstName);
    await user.type(firstName, "Orly");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const alert = await screen.findByRole("alertdialog", { name: "Discard your changes?" });
    await user.click(within(alert).getByRole("button", { name: "Discard" }));

    expect(await screen.findByText("Profile Information")).toBeTruthy();
    expect(document.getElementById("account-first-name")).toBeNull();
  });

  it("shows the steps Personal, Contact & Address, Employment and Review", async () => {
    const user = userEvent.setup();
    renderPage();
    await openEdit(user);
    const progress = await screen.findByRole("list", { name: "Progress" });
    expect(within(progress).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Personal"),
      expect.stringContaining("Contact & Address"),
      expect.stringContaining("Employment"),
      expect.stringContaining("Review"),
    ]);
    const first = document.getElementById("account-first-name") as HTMLElement;
    const middle = document.getElementById("account-middle-name") as HTMLElement;
    const last = document.getElementById("account-last-name") as HTMLElement;
    expect(first.compareDocumentPosition(middle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(middle.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sends no id in the staff update body", async () => {
    const user = userEvent.setup();
    const fetchMock = stubApi("dev-super-admin", (url, init) => {
      if (url.pathname === `/api/v1/staff/${staff.id}` && init?.method === "POST") return json({ staff });
      return undefined;
    });
    render(<ApiWrapper><UpdateHarness /></ApiWrapper>);
    await user.click(await screen.findByRole("button", { name: "Do update" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input, init]) => String(input).includes(`/api/v1/staff/${staff.id}`) && init?.method === "POST");
      expect(call).toBeTruthy();
      const body = JSON.parse(String(call![1]?.body));
      expect(body).not.toHaveProperty("id");
      expect(body).toMatchObject({ displayName: "Orly Dela Cruz", firstName: "Orly" });
    });
  });

  it("uploads a selected photo before saving and never sends a data URL in the staff body", async () => {
    const user = userEvent.setup();
    const uploads: FormData[] = [];
    let savedBody: Record<string, unknown> | undefined;
    const avatarUrl = "/api/v1/staff/staff-1/avatar/file-1";
    const fetchMock = stubApi("dev-super-admin", (url, init) => {
      if (url.pathname === "/api/v1/staff/self") return json({ profile: { staff, linkedAccount } });
      if (url.pathname === "/api/v1/departments") return json({ items: [] });
      if (url.pathname === "/api/v1/roles/options") return json({ items: [] });
      if (url.pathname === `/api/v1/staff/${staff.id}/avatar` && init?.method === "POST") {
        uploads.push(init.body as FormData);
        return json({ avatarUrl });
      }
      if (url.pathname === `/api/v1/staff/${staff.id}` && init?.method === "POST") {
        savedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return json({ staff: { ...staff, avatarUrl } });
      }
      return undefined;
    });
    render(<ApiWrapper><MyAccountPage /></ApiWrapper>);
    await openEdit(user);
    await waitFor(() => expect(document.querySelector('input[type="file"]')).toBeTruthy());
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(["avatar"], "avatar.png", { type: "image/png" }));

    await goToReview(user);
    const save = screen.getByRole("button", { name: "Save Changes" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    const alert = await screen.findByRole("alertdialog", { name: "Save Changes to Your Account?" });
    await user.click(within(alert).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(savedBody).toBeTruthy());
    expect(uploads).toHaveLength(1);
    expect(uploads[0].get("file")).toBeTruthy();
    expect(savedBody?.avatarUrl).toBe(avatarUrl);
    expect(JSON.stringify(savedBody)).not.toContain("data:");
    expect(fetchMock).toHaveBeenCalled();
  });

  it("shows a pending spinner on the confirmation Save while the request waits", async () => {
    const user = userEvent.setup();
    let resolvePost: ((response: Response) => void) | undefined;
    const waiting = new Promise<Response>((resolve) => { resolvePost = resolve; });
    const fetchMock = stubApi("dev-super-admin", (url, init) => {
      if (url.pathname === "/api/v1/staff/self") return json({ profile: { staff, linkedAccount } });
      if (url.pathname === "/api/v1/departments") return json({ items: [] });
      if (url.pathname === "/api/v1/roles/options") return json({ items: [] });
      if (url.pathname === `/api/v1/staff/${staff.id}` && init?.method === "POST") return waiting;
      return undefined;
    });
    render(<ApiWrapper><MyAccountPage /></ApiWrapper>);
    await openEdit(user);
    const firstName = document.getElementById("account-first-name") as HTMLInputElement;
    await waitFor(() => expect(firstName).not.toBeDisabled());
    await user.clear(firstName);
    await user.type(firstName, "Orly");
    await goToReview(user);
    const save = screen.getByRole("button", { name: "Save Changes" });
    expect(save).toBeEnabled();
    await user.click(save);

    const alert = await screen.findByRole("alertdialog", { name: "Save Changes to Your Account?" });
    await user.click(within(alert).getByRole("button", { name: "Save" }));
    const confirm = await within(alert).findByRole("button", { name: /Save/, hidden: true });
    await waitFor(() => expect(confirm).toHaveAttribute("aria-busy", "true"));
    expect(confirm.querySelector('[data-slot="spinner"]')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalled();

    resolvePost?.(json({ staff: { ...staff, firstName: "Orly" } }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});

describe("My Account without a staff record", () => {
  it("shows a seller's name and lets the seller ask for a password reset", async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    const seller = sessionBody("dev-ost-a1").identity;
    stubApi("dev-ost-a1", (url, init) => {
      if (url.pathname === "/api/v1/staff/self") return json({ profile: null });
      if (init?.method === "POST") { asked.push(url.pathname); return json({ email: "seller@example.test", resetLink: "http://localhost/reset" }); }
      return undefined;
    });
    render(<ApiWrapper><MyAccountPage /></ApiWrapper>);
    expect(await screen.findByText(seller.displayName)).toBeInTheDocument();
    expect(screen.queryByText(/No linked staff/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Send password reset email" }));
    expect(await screen.findByText(/Password reset requested for seller@example\.test/)).toBeInTheDocument();
    expect(asked).toEqual([`/api/v1/accounts/${seller.id}/password-reset`]);
  });
});

describe("My Account contact fields match customer creation", () => {
  it("takes the nine digits after a fixed 09 mobile prefix", async () => {
    const user = userEvent.setup();
    renderPage();
    await openContactStep(user);

    const mobile = document.getElementById("account-mobile") as HTMLInputElement;
    expect(screen.getByText("Enter the nine digits after 09.")).toBeTruthy();
    expect(mobile).toHaveAttribute("placeholder", "171234567");

    await user.type(mobile, "171234567");
    expect(mobile).toHaveValue("171234567");

    for (let index = 0; index < 2; index += 1) {
      await user.click(await screen.findByRole("button", { name: "Next" }));
    }
    expect(await screen.findByText("09171234567")).toBeTruthy();
  });

  it("keeps only the local landline digits the address area code expects", async () => {
    const user = userEvent.setup();
    renderPage();
    await openContactStep(user);

    const landline = document.getElementById("account-telephone") as HTMLInputElement;
    await user.type(landline, "81234567");
    expect(landline).toHaveValue("81234567");

    await user.type(landline, "9");
    expect(landline).toHaveValue("81234567");
  });

  it("labels and groups the TIN the way customer creation does", async () => {
    const user = userEvent.setup();
    renderPage();
    await openContactStep(user);

    const tin = await screen.findByLabelText("TIN Number");
    await user.clear(tin);
    await user.type(tin, "123456789");
    expect(tin).toHaveValue("123-456-789");
  });

  it("shows the saved TIN with dashes before it is edited", async () => {
    const user = userEvent.setup();
    renderPage();
    await openContactStep(user);

    expect(document.getElementById("account-tin")).toHaveValue("837-538-674");
  });

  it("puts the address before the contact fields so the landline area code follows it", async () => {
    const user = userEvent.setup();
    renderPage();
    await openContactStep(user);

    const street = screen.getByLabelText(/No\.\/Street\/Subdivision/i);
    const contact = screen.getByText("Contact Information");
    expect(street.compareDocumentPosition(contact) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the saved Birth Date on the Personal step", async () => {
    const user = userEvent.setup();
    renderPage();
    await openEdit(user);

    expect(await screen.findByLabelText(/birth date/i)).toHaveValue("1990-05-04");
  });
});
