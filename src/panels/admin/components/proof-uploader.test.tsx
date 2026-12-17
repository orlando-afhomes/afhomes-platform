import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProofUploader } from "./proof-uploader";

function Form() {
  const [file, setFile] = useState<File | null>(null);
  return <ProofUploader id="proof" label="Proof of payment" file={file} onSelect={setFile} onClear={() => setFile(null)} />;
}

beforeEach(() => {
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockRejectedValue({ name: "NotAllowedError" }) } });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:proof-preview") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (URL as unknown as { createObjectURL?: unknown }).createObjectURL;
  delete (URL as unknown as { revokeObjectURL?: unknown }).revokeObjectURL;
});

describe("ProofUploader", () => {
  it("shows the empty state, then the selected card with preview and actions", async () => {
    const user = userEvent.setup();
    render(<Form />);
    expect(screen.getByText("Choose a file")).toBeVisible();
    expect(screen.getByText("Image or PDF up to 10 MB.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Select File" })).toBeVisible();
    expect(screen.getByRole("button", { name: /take picture/i })).toBeVisible();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();

    await user.upload(screen.getByLabelText("Proof of payment", { selector: "input" }), new File(["image"], "wallpaper.png", { type: "image/png" }));

    expect(screen.getByText("wallpaper.png")).toBeVisible();
    expect(screen.getByRole("img", { name: "Proof of payment preview" })).toHaveAttribute("src", "blob:proof-preview");
    expect(screen.getByRole("button", { name: "Change Image" })).toBeVisible();
    expect(screen.getByRole("button", { name: /take picture/i })).toBeVisible();
    const remove = screen.getByRole("button", { name: "Remove" });
    expect(remove).toHaveAttribute("data-action-variant", "destructive");
    await user.click(remove);
    expect(screen.getByText("Choose a file")).toBeVisible();
    expect(screen.queryByRole("img", { name: "Proof of payment preview" })).toBeNull();
  });

  it("shows a PDF file name without an image preview", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.upload(screen.getByLabelText("Proof of payment", { selector: "input" }), new File(["%PDF-1.4"], "receipt.pdf", { type: "application/pdf" }));
    expect(screen.getByText("receipt.pdf")).toBeVisible();
    expect(screen.queryByRole("img", { name: "Proof of payment preview" })).toBeNull();
    expect(screen.getByRole("button", { name: "Change File" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Remove" })).toBeVisible();
  });

  it("opens the camera from Take Picture", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole("button", { name: /take picture/i }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Take a picture");
  });
});
