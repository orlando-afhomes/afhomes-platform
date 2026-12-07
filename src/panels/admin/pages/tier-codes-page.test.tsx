import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { TierLevelsPanel } from "./tier-codes-page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPanel() {
  const posted: string[] = [];
  renderWithApi(<TierLevelsPanel adding onCloseAdd={() => undefined} />, "dev-super-admin", (url, init) => {
    if (url.pathname === "/api/v1/tier-levels") {
      if (init?.method === "POST") {
        posted.push(String(init.body));
        return json({
          level: { id: "tier-platinum", name: "Platinum", colorKey: "#7c3aed", sortOrder: 4, status: "active", productCount: 0, inUse: false },
        }, 201);
      }
      return json({ items: [] });
    }
    if (url.pathname === "/api/v1/products") return json({ items: [] });
    return undefined;
  });
  return posted;
}

async function openCustomColor() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("combobox", { name: "Color" }));
  await user.click(await screen.findByRole("option", { name: "Custom" }));
  return user;
}

describe("card level custom color", () => {
  it("shows the picker and hex box in step when Custom is chosen", async () => {
    renderPanel();
    await openCustomColor();

    const picker = (await screen.findByLabelText("Color picker")) as HTMLInputElement;
    const hex = screen.getByLabelText(/^Hex/) as HTMLInputElement;
    expect(picker.value).toBe("#7c3aed");
    expect(hex.value).toBe("#7c3aed");

    fireEvent.change(hex, { target: { value: "#ff0000" } });
    expect(picker.value).toBe("#ff0000");
    expect(hex.value).toBe("#ff0000");

    fireEvent.change(picker, { target: { value: "#00ff00" } });
    expect(picker.value).toBe("#00ff00");
    expect(hex.value).toBe("#00ff00");
  });

  it("blocks Add for a short hex", async () => {
    const posted = renderPanel();
    const user = await openCustomColor();
    await user.type(screen.getByLabelText(/^Name/), "Platinum");
    fireEvent.change(screen.getByLabelText(/^Hex/), { target: { value: "#12" } });

    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("valid six-digit hex color");
    await waitFor(() => expect(posted).toHaveLength(0));
  });
});
