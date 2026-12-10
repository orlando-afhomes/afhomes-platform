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
  it("keeps the notes and shows no records table (records are deleted from their own lists)", async () => {
    renderWithApi(<DataCleanupPanel />, "dev-super-admin", async (url) => {
      if (url.pathname === "/api/v1/data-cleanup/settings") return json({ testingMode: false, updatedAt: null });
      if (url.pathname === "/api/v1/data-cleanup/records") return json({ items: [note] });
      return undefined;
    });

    expect(await screen.findByText("Delete notes")).toBeInTheDocument();
    expect(await screen.findByText("Sample cleanup")).toBeInTheDocument();
    expect(screen.queryByText("Records")).toBeNull();
    expect(screen.queryByText("Choose a record type, then tick the records to remove.")).toBeNull();
    expect(screen.queryByRole("button", { name: /clear all notes/i })).toBeNull();
  }, 30_000);

  it("offers Clear all notes while Testing mode is on", async () => {
    renderWithApi(<DataCleanupPanel />, "dev-super-admin", async (url) => {
      if (url.pathname === "/api/v1/data-cleanup/settings") return json({ testingMode: true, updatedAt: null });
      if (url.pathname === "/api/v1/data-cleanup/records") return json({ items: [note] });
      return undefined;
    });

    expect(await screen.findByRole("button", { name: /clear all notes/i })).toBeInTheDocument();
    expect(screen.queryByText("Records")).toBeNull();
  }, 30_000);
});
