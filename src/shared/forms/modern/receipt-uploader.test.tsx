import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReceiptUploader } from "./receipt-uploader";

function Form() {
  const [file, setFile] = useState<File | null>(null);
  return <ReceiptUploader file={file} onSelect={setFile} onClear={() => setFile(null)} />;
}

beforeEach(() => {
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockRejectedValue({ name: "NotAllowedError" }) } });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:receipt-preview") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (URL as unknown as { createObjectURL?: unknown }).createObjectURL;
  delete (URL as unknown as { revokeObjectURL?: unknown }).revokeObjectURL;
});

describe("ReceiptUploader", () => {
  it("shows the empty card with its two actions, then previews an image and removes it", async () => {
    const user = userEvent.setup();
    render(<Form />);
    expect(screen.getByText("No image selected")).toBeVisible();
    expect(screen.getByText("Image or PDF up to 10 MB.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Select File" })).toBeVisible();
    expect(screen.getByRole("button", { name: /take picture/i })).toBeVisible();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();

    const input = screen.getByLabelText("Receipt file", { selector: "input" });
    expect(input).toHaveAttribute("accept", "image/*,application/pdf");
    await user.upload(input, new File(["image"], "receipt.png", { type: "image/png" }));

    expect(screen.getByText("receipt.png")).toBeVisible();
    expect(screen.getByRole("img", { name: "Receipt file preview" })).toHaveAttribute("src", "blob:receipt-preview");
    const remove = screen.getByRole("button", { name: /remove/i });
    expect(remove).toHaveAttribute("data-action-variant", "destructive");
    await user.click(remove);
    expect(screen.getByText("No image selected")).toBeVisible();
    expect(screen.queryByRole("img", { name: "Receipt file preview" })).toBeNull();
  });

  it("accepts a PDF and shows its file name without an image preview", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.upload(
      screen.getByLabelText("Receipt file", { selector: "input" }),
      new File(["%PDF-1.4"], "receipt.pdf", { type: "application/pdf" }),
    );
    expect(screen.getByText("receipt.pdf")).toBeVisible();
    expect(screen.queryByRole("img", { name: "Receipt file preview" })).toBeNull();
    expect(screen.getByRole("button", { name: /remove/i })).toBeVisible();
  });

  it("opens the camera from Take Picture", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole("button", { name: /take picture/i }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Take a picture");
  });
});
