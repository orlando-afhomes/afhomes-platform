import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerifyContactDialog, VerifyPrivacyDialog } from "./verify-dialogs";

vi.mock("@/shared/components/turnstile-widget", () => ({
  TurnstileWidget: ({ onToken }: { onToken: (token: string | null) => void }) => (
    <button type="button" onClick={() => onToken("test-token")}>Pass robot check</button>
  ),
}));

afterEach(cleanup);

it("links to the official Data Privacy Act and the company Privacy Policy without dismissing the notice", () => {
  render(<VerifyPrivacyDialog open onCancel={vi.fn()} onContinue={vi.fn()} />);

  const link = screen.getByRole("link", { name: /Data Privacy Act of 2012/ });
  expect(link).toHaveAttribute("href", "https://www.officialgazette.gov.ph/downloads/2012/08aug/20120815-RA-10173-BSA.pdf");
  expect(link).toHaveAttribute("target", "_blank");
  const policy = screen.getByRole("link", { name: /AFhomes Privacy Policy/i });
  expect(policy).toHaveAttribute("href", "/privacy");
});

it("requires acknowledgement before continuing", async () => {
  const user = userEvent.setup();
  const onContinue = vi.fn();
  render(<VerifyPrivacyDialog open onCancel={vi.fn()} onContinue={onContinue} />);

  const button = screen.getByRole("button", { name: "Continue" });
  expect(button).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: /privacy notice.*accreditation verification and security/i }));
  await user.click(button);
  expect(onContinue).toHaveBeenCalledOnce();
});

function renderDialog(onSubmit = vi.fn()) {
  render(<VerifyContactDialog open reuseContact={false} busy={false} onCancel={vi.fn()} onSubmit={onSubmit} />);
  return onSubmit;
}

async function passRobotCheck(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Pass robot check" }));
}

describe("VerifyContactDialog contact fields", () => {
  it("cleans and title-cases the name as it is typed", async () => {
    const user = userEvent.setup();
    renderDialog();

    const name = await screen.findByLabelText(/^name/i);
    await user.type(name, "juan 123dela-cruz");
    expect(name).toHaveValue("Juan Dela-Cruz");
  });

  it("caps the name at a reasonable length", async () => {
    const user = userEvent.setup();
    renderDialog();

    const name = await screen.findByLabelText(/^name/i);
    await user.type(name, "a".repeat(90));
    expect((name as HTMLInputElement).value).toHaveLength(80);
  });

  it("uses the customer mobile field with a fixed 09 prefix", async () => {
    const user = userEvent.setup();
    renderDialog();

    const mobile = (await screen.findByLabelText(/mobile/i)) as HTMLInputElement;
    expect(mobile).toHaveAttribute("placeholder", "171234567");
    expect(screen.getByText("Enter the nine digits after 09.")).toBeTruthy();

    await user.type(mobile, "171234567");
    expect(mobile).toHaveValue("171234567");
  });

  it("uses the customer email field with a domain picker", async () => {
    const user = userEvent.setup();
    renderDialog();

    const email = await screen.findByRole("textbox", { name: /email/i });
    await user.type(email, "juan.delacruz");

    const domain = await screen.findByRole("combobox", { name: "Email domain" });
    expect(domain).toBeInTheDocument();
    await user.click(domain);
    await user.click(await screen.findByRole("option", { name: "@yahoo.com" }));
    expect(email).toHaveValue("juan.delacruz");
  });

  it("submits once the details and the robot check are valid", async () => {
    const user = userEvent.setup();
    const onSubmit = renderDialog();

    await user.type(await screen.findByLabelText(/^name/i), "Juan Dela Cruz");
    await user.type(await screen.findByRole("textbox", { name: /email/i }), "juan.delacruz");
    await user.type(await screen.findByLabelText(/mobile/i), "171234567");
    await passRobotCheck(user);
    await user.click(screen.getByRole("button", { name: "Verify accreditation" }));

    expect(onSubmit).toHaveBeenCalledWith("test-token");
  });

  it("keeps the one generic error for an invalid mobile", async () => {
    const user = userEvent.setup();
    const onSubmit = renderDialog();

    await user.type(await screen.findByLabelText(/^name/i), "Juan Dela Cruz");
    await user.type(await screen.findByRole("textbox", { name: /email/i }), "juan.delacruz");
    await user.type(await screen.findByLabelText(/mobile/i), "12345");
    await passRobotCheck(user);
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Verify accreditation" }));

    expect(await screen.findByText("Enter a valid name, email and mobile number.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
