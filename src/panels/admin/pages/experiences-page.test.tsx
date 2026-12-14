import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Experience } from "@/modules/experiences/types";
import { json, renderWithApi } from "@/test/api-harness";
import { ExperiencesPanel } from "./experiences-page";

const experience: Experience = {
  id: "park", slug: "park", title: "Sample Park", category: "Resort", summary: "Sample summary",
  status: "Open", statusTone: "live", image: { src: "/park.webp", alt: "Park" }, overview: "Sample overview",
  highlights: [], standard: false, published: false, createdAt: "2026-01-01", updatedAt: "2026-01-01",
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([false, true])("matches experience actions when published is %s", async (published) => {
  renderWithApi(<ExperiencesPanel creating={false} onCloseCreate={() => undefined} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/experiences") return json({ items: [{ ...experience, published }] });
  });

  fireEvent.click(await screen.findByRole("button", { name: "Actions for Sample Park" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(published ? ["Edit", "Open Public Page", "Archive"] : ["Edit", "Publish"]);
  fireEvent.keyDown(document, { key: "Escape" });

  fireEvent.click(screen.getByRole("row", { name: "Open Sample Park" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Sample Park" }));
  expect(sheet.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  if (published) {
    expect(sheet.getByRole("button", { name: "Open Public Page" })).toBeInTheDocument();
    fireEvent.click(sheet.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Archive" })).toBeInTheDocument();
  } else {
    expect(sheet.getByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Open Public Page" })).not.toBeInTheDocument();
  }
});
