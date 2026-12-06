import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Pagination } from "./pagination";

afterEach(cleanup);

describe("Pagination", () => {
  it("announces the page and shows it in the dropdown", () => {
    render(<Pagination page={2} pageSize={10} total={48} onPageChange={() => {}} />);
    expect(document.querySelector('p[aria-live="polite"]')).toHaveTextContent("Showing page 2/5");
    expect(screen.getByRole("combobox", { name: "Go to page" })).toHaveTextContent("Page 2 of 5");
  });

  it("has only the previous and next buttons, and disables them at the ends", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    function ControlledPagination() {
      const [page, setPage] = useState(1);
      return <Pagination page={page} pageSize={10} total={48} onPageChange={(nextPage) => {
        onPageChange(nextPage);
        setPage(nextPage);
      }} />;
    }
    render(<ControlledPagination />);
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Previous page", "Next page"]);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    for (let step = 0; step < 4; step += 1) await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPageChange.mock.calls.map((call) => call[0])).toEqual([2, 3, 4, 5, 4]);
  });

  it("jumps to a page from the dropdown", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageSize={10} total={48} onPageChange={onPageChange} />);
    await user.click(screen.getByRole("combobox", { name: "Go to page" }));
    await user.click(await screen.findByRole("option", { name: "Page 4" }));
    expect(onPageChange).toHaveBeenCalledWith(4);
  });

  it("renders no page controls for a single page", () => {
    render(<Pagination page={1} pageSize={10} total={4} onPageChange={() => {}} />);
    expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.querySelector('p[aria-live="polite"]')).toHaveTextContent("Showing page 1/1");
  });
});
