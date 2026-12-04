import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VerifyLimitPanel } from "./pages/verify-limit-panel";
import { json, renderWithApi } from "@/test/api-harness";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("verify limit panel", () => {
  it("refuses a decimal search count instead of turning it into a whole number", async () => {
    const user = userEvent.setup();
    renderWithApi(<VerifyLimitPanel />, "dev-super-admin", async (url, init) => {
      if (url.pathname === "/api/v1/settings/verify-limit") {
        if (init?.method === "POST") return json({ limit: { maxSearches: 20, resetHours: 24 } });
        return json({ limit: { maxSearches: 3, resetHours: 24 } });
      }
      return undefined;
    });

    const input = await screen.findByLabelText(/Searches allowed per device/);
    await user.clear(input);
    await user.type(input, "1.5");
    expect(input).toHaveValue("1.5");

    await user.click(screen.getByRole("button", { name: "Save limit" }));
    expect(await screen.findByText("Enter a number of tries from 1 to 20.")).toBeInTheDocument();
  }, 30_000);
});
