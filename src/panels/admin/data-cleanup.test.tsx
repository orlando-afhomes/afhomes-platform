import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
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
  it("shows the delete notes with no Testing-mode switch and no records table", async () => {
    renderWithApi(<DataCleanupPanel />, "dev-super-admin", async (url) => {
      if (url.pathname === "/api/v1/data-cleanup/records") return json({ items: [note] });
      return undefined;
    });

    expect(await screen.findByText("Delete notes")).toBeInTheDocument();
    expect(await screen.findByText("Sample cleanup")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(/testing mode/i)).toBeNull();
    expect(screen.queryByText("Records")).toBeNull();
  }, 30_000);

  it("offers Clear all notes to the Super Administrator without any toggle", async () => {
    renderWithApi(<DataCleanupPanel />, "dev-super-admin", async (url) => {
      if (url.pathname === "/api/v1/data-cleanup/records") return json({ items: [note] });
      return undefined;
    });

    expect(await screen.findByRole("button", { name: /clear all notes/i })).toBeInTheDocument();
    expect(screen.queryByText("Records")).toBeNull();
  }, 30_000);
});
