import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImagePreview } from "./image-preview";

const PNG = "data:image/png;base64,Zml4dHVyZQ==";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (URL as unknown as { createObjectURL?: unknown }).createObjectURL;
  delete (URL as unknown as { revokeObjectURL?: unknown }).revokeObjectURL;
});

describe("ImagePreview", () => {
  it("opens the full-size image from the thumbnail and closes the viewer", async () => {
    const user = userEvent.setup();
    render(<ImagePreview src={PNG} fileName="id.png" label="Government ID image" />);

    await user.click(screen.getByRole("button", { name: "View Government ID image full size" }));
    const dialog = await screen.findByRole("dialog", { name: "Government ID image (id.png)" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Government ID image" })).toHaveAttribute("src", PNG);

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("widens the viewer past the default small dialog and fills it with the image", async () => {
    const user = userEvent.setup();
    render(<ImagePreview src={PNG} fileName="id.png" label="Government ID image" />);
    await user.click(screen.getByRole("button", { name: "View Government ID image full size" }));
    const dialog = await screen.findByRole("dialog", { name: "Government ID image (id.png)" });
    expect(dialog.className).toContain("tw:sm:max-w-[min(64rem,calc(100%-2rem))]");
    expect(screen.getByRole("img", { name: "Government ID image" }).className).toContain("tw:w-full");
  });

  it("opens a stored PDF evidence file through a blob link", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["pdf"], { type: "application/pdf" }))));
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:receipt.pdf") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    render(<ImagePreview src="data:application/pdf;base64,Zml4dHVyZQ==" fileName="receipt.pdf" label="Receipt file" />);
    const link = await screen.findByRole("link", { name: "receipt.pdf" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("href", "blob:receipt.pdf");
  });

  it("shows a private API image address as a thumbnail", () => {
    const src = "/api/v1/payments/p1/evidence/f1";
    render(<ImagePreview src={src} fileName="receipt.png" contentType="image/png" label="Receipt file" />);
    expect(screen.getByRole("img", { name: "Receipt file thumbnail" })).toHaveAttribute("src", src);
  });

  it("links a private API PDF address", () => {
    const src = "/api/v1/payments/p1/evidence/f1";
    render(<ImagePreview src={src} fileName="receipt.pdf" contentType="application/pdf" label="Receipt file" />);
    expect(screen.getByRole("link", { name: "receipt.pdf" })).toHaveAttribute("href", src);
  });

  it("falls back to the stored file name when no file data is kept", () => {
    render(<ImagePreview src={null} fileName="seed-receipt.jpg" label="Receipt file" />);
    expect(screen.getByText("seed-receipt.jpg")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
