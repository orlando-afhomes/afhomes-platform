import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiRequestError } from "@/data/http/client";
import { notify } from "@/shared/components/modern/app-toaster";
import { PurgeBulkButton, usePurgeSelection } from "./purge-button";

const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  run: vi.fn(),
  canPurge: true,
  // null models the settings query still loading.
  testingMode: true as boolean | null,
}));

vi.mock("@/data/queries", () => ({
  usePurgeSettings: () => ({ data: mocks.testingMode === null ? undefined : { testingMode: mocks.testingMode } }),
  usePurgePreview: () => ({ mutateAsync: mocks.preview, isPending: false }),
  useRunPurge: () => ({ mutateAsync: mocks.run, isPending: false }),
}));
vi.mock("@/data/business-queries", () => ({ useOperation: () => mocks.canPurge }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/shared/components/modern/app-toaster", () => ({ notify: { actionError: vi.fn(), warning: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mocks.canPurge = true;
  mocks.testingMode = true;
});

describe("bulk selection gate", () => {
  it("shows the tick column for the Super Administrator while Testing mode is on", () => {
    const { result } = renderHook(() => usePurgeSelection());
    expect(result.current).toBe(true);
  });

  it("hides it when Testing mode is off", () => {
    mocks.testingMode = false;
    const { result } = renderHook(() => usePurgeSelection());
    expect(result.current).toBe(false);
  });

  it("hides it for every other role even while Testing mode is on", () => {
    mocks.canPurge = false;
    const { result } = renderHook(() => usePurgeSelection());
    expect(result.current).toBe(false);
  });

  it("stays hidden while the settings are still loading", () => {
    mocks.testingMode = null;
    const { result } = renderHook(() => usePurgeSelection());
    expect(result.current).toBe(false);
  });
});

function renderButton(ids: string[], onDone = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <PurgeBulkButton type="customer" ids={ids} onDone={onDone} />
    </QueryClientProvider>,
  );
  return { ...view, onDone, client };
}

const preview = (ids: string[]) => ({
  type: "customer" as const,
  recordIds: ids,
  recordLabel: "A",
  counts: { customers: ids.length },
  files: 0,
  moneyCentavos: 0,
  vipNumbers: [],
  closedMonths: [],
  warnings: [],
});

describe("bulk purge retry selection", () => {
  it("does not reuse a partial batch after the dialog is closed", async () => {
    mocks.preview.mockResolvedValueOnce(preview(["a"]));
    mocks.run.mockRejectedValueOnce(new ApiRequestError(409, "bulk_partial", "Partial delete", { remainingRecordIds: "a" }));
    const user = userEvent.setup();
    const { rerender, onDone, client } = renderButton(["a"]);

    await user.click(await screen.findByRole("button", { name: /delete selected \(1\)/i }));
    await user.click(await screen.findByRole("button", { name: "Preview delete" }));
    await user.type(await screen.findByLabelText(/type delete to confirm/i), "DELETE");
    await user.type(screen.getByLabelText(/reason/i), "Test");
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    const popup = await waitFor(() => {
      const node = document.querySelector(".swal2-popup");
      if (!node) throw new Error("confirm popup not open");
      return node as HTMLElement;
    });
    await user.click(within(popup).getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(await screen.findByText(/remain selected/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    mocks.preview.mockResolvedValueOnce(preview(["b"]));
    rerender(
      <QueryClientProvider client={client}>
        <PurgeBulkButton type="customer" ids={["b"]} onDone={onDone} />
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("button", { name: /delete selected \(1\)/i }));
    await user.click(await screen.findByRole("button", { name: "Preview delete" }));
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(2));
    expect(mocks.preview.mock.calls[1][0]).toMatchObject({ type: "customer", ids: ["b"] });
  });

  it("starts a fresh preview after a cancel and a different selection", async () => {
    mocks.preview.mockResolvedValueOnce(preview(["a"]));
    const user = userEvent.setup();
    const { rerender, client } = renderButton(["a"]);

    await user.click(await screen.findByRole("button", { name: /delete selected \(1\)/i }));
    await user.click(await screen.findByRole("button", { name: "Preview delete" }));
    expect(await screen.findByRole("button", { name: "Delete permanently" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    rerender(
      <QueryClientProvider client={client}>
        <PurgeBulkButton type="customer" ids={["b"]} onDone={vi.fn()} />
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("button", { name: /delete selected \(1\)/i }));
    expect(await screen.findByRole("button", { name: "Preview delete" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull();
  });

  it("explains an all-stale selection instead of making the button disappear", async () => {
    mocks.preview.mockResolvedValueOnce({ ...preview([]), counts: {}, missingRecordIds: ["a"] });
    const user = userEvent.setup();
    const { onDone } = renderButton(["a"]);

    await user.click(await screen.findByRole("button", { name: /delete selected \(1\)/i }));
    await user.click(await screen.findByRole("button", { name: "Preview delete" }));
    await waitFor(() => expect(notify.warning).toHaveBeenCalledWith("Nothing left to delete.", expect.stringContaining("already removed")));
    expect(onDone).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Preview delete" })).toBeNull());
    expect(screen.getByRole("button", { name: /delete selected \(1\)/i })).toBeInTheDocument();
  });

  it("deletes ticked audit events through the same preview", async () => {
    mocks.preview.mockResolvedValueOnce({
      type: "audit",
      recordIds: ["e1"],
      recordLabel: "1 audit events",
      counts: { auditEvents: 1 },
      files: 0,
      moneyCentavos: 0,
      vipNumbers: [],
      closedMonths: [],
      warnings: [],
    });
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PurgeBulkButton type="audit" ids={["e1"]} />
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole("button", { name: /delete selected \(1\)/i }));
    await user.click(await screen.findByRole("button", { name: "Preview delete" }));
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledWith({ type: "audit", ids: ["e1"] }));
    expect(await screen.findByRole("button", { name: "Delete permanently" })).toBeInTheDocument();
  });
});
