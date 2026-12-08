import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GsdDashboard } from "./gsd-dashboard";

describe("GSD counter dashboard", () => {
  it("offers only the counter tools that work: Customer Search and Stay Points", () => {
    render(<GsdDashboard />);
    expect(screen.queryByText(/scan member qr/i)).toBeNull();
    expect(screen.getByRole("link", { name: /customer search/i }).getAttribute("href")).toBe("/admin/customer-lookup");
    expect(screen.getByRole("link", { name: /stay points/i }).getAttribute("href")).toBe("/admin/stay-points");
  });
});
