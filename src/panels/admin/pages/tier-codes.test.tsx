import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { TierLevelsPanel } from "./tier-codes";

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

it.each([
  ['active', 'Deactivate', true], ['inactive', 'Activate', true], ['active', 'Deactivate', false], ['inactive', 'Activate', false],
] as const)("matches row and detail actions for a %s card level with permanent delete %s", async (status, transition, deleteOn) => {
  let settingsRequested = false;
  const user = userEvent.setup();
  renderWithApi(<TierLevelsPanel adding={false} onCloseAdd={() => undefined} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/data-cleanup/settings") { settingsRequested = true;
      return json({ testingMode: deleteOn, updatedAt: null });
    }
    if (url.pathname === "/api/v1/tier-levels") {
      return json({ items: [{ id: "tier-platinum", name: "Platinum", colorKey: "gold", sortOrder: 4, status, productCount: 0, inUse: false }] });
    }
  });

  fireEvent.click(await screen.findByRole("button", { name: "Actions for Platinum" }));
  await waitFor(() => expect(settingsRequested).toBe(true));
  if (deleteOn) await screen.findByRole("menuitem", { name: /^Delete Level/ });
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Edit Level", transition, ...(deleteOn ? ["Delete LevelErases linked records too"] : [])]);
  await user.keyboard("{Escape}");

  fireEvent.click(screen.getByRole("row", { name: "Open Platinum" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Platinum" }));
  expect(sheet.getByRole("button", { name: "Edit Level" })).toBeInTheDocument();
  expect(sheet.getByRole("button", { name: transition })).toBeInTheDocument();
  if (deleteOn) {
    fireEvent.click(sheet.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Delete Level" })).toBeInTheDocument();
  } else {
    expect(sheet.queryByRole("button", { name: "More actions" })).toBeNull();
  }
});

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
