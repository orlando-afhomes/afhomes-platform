import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DataCleanupPanel } from "./pages/data-cleanup";
import { json, renderWithApi } from "@/test/api-harness";

const note = {
  id: "note-1",
  occurredAt: "2026-12-10T10:00:00.000+08:00",
  recordType: "customer",
  recordIds: ["customer-1"],
  filter: null,
  reason: "Sample cleanup",
  rowsRemoved: { customers: 1 },
  filesRemoved: 0,
  failures: [],
  actorName: "Orlando Dela Cruz",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("data cleanup panel", () => {
  it("shows the delete notes while permanent delete is off", async () => {
    renderWithApi(<DataCleanupPanel />, "dev-super-admin", async (url) => {
      if (url.pathname === "/api/v1/data-cleanup/settings") return json({ testingMode: false, updatedAt: null });
      if (url.pathname === "/api/v1/data-cleanup/records") return json({ items: [note] });
      return undefined;
    });

    expect(await screen.findByText("Delete notes")).toBeInTheDocument();
    expect(await screen.findByText("Sample cleanup")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Permanent Delete" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: /clear all notes/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Records")).toBeNull();
  }, 30_000);

  it("enables note removal only after confirmation", async () => {
    let testingMode = false;
    renderWithApi(<DataCleanupPanel />, "dev-super-admin", async (url, init) => {
      if (url.pathname === "/api/v1/data-cleanup/settings") {
        if (init?.method === "POST") testingMode = JSON.parse(String(init.body)).testingMode;
        return json({ testingMode, updatedAt: null });
      }
      if (url.pathname === "/api/v1/data-cleanup/records") return json({ items: [note] });
      return undefined;
    });

    const user = userEvent.setup();
    await screen.findByText("Sample cleanup");
    await user.click(screen.getByRole("switch", { name: "Permanent Delete" }));
    expect(screen.queryByRole("button", { name: /clear all notes/i })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Enable" }));
    expect(await screen.findByRole("button", { name: /clear all notes/i })).toBeInTheDocument();
    expect(screen.queryByText("Records")).toBeNull();
  }, 30_000);
});
