import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { NotConnectedError } from "@/data/http/client";
import { QueryProvider } from "./query-provider";

afterEach(cleanup);

it("does not retry a screen the backend does not serve yet", async () => {
  const run = vi.fn(async () => {
    throw new NotConnectedError("roles.list");
  });
  function View() {
    const query = useQuery({ queryKey: ["not-connected"], queryFn: run });
    return <p>{query.isError ? "error" : "loading"}</p>;
  }
  render(
    <QueryProvider>
      <View />
    </QueryProvider>,
  );
  expect(await screen.findByText("error")).toBeInTheDocument();
  expect(run).toHaveBeenCalledTimes(1);
});

it("keeps protected cached data after a mutation that says it cannot change access, and removes it after one that can", async () => {
  const wrapper = ({ children }: { children: ReactNode }) => <QueryProvider>{children}</QueryProvider>;
  const { result } = renderHook(
    () => ({
      client: useQueryClient(),
      keeps: useMutation({ meta: { affectsAccess: () => false }, mutationFn: async () => "ok" }),
      wipes: useMutation({ meta: { affectsAccess: (input: string) => input === "mine" }, mutationFn: async (input: string) => input }),
      plain: useMutation({ meta: { affectsAccess: true }, mutationFn: async () => "ok" }),
    }),
    { wrapper },
  );
  const seed = () => result.current.client.setQueryData(["members", "dev-admin"], ["private"]);
  const cached = () => result.current.client.getQueryData(["members", "dev-admin"]);
  seed();
  await act(() => result.current.keeps.mutateAsync(undefined));
  expect(cached()).toEqual(["private"]);
  await act(() => result.current.wipes.mutateAsync("someone else"));
  expect(cached()).toEqual(["private"]);
  await act(() => result.current.wipes.mutateAsync("mine"));
  expect(cached()).toBeUndefined();
  seed();
  await act(() => result.current.plain.mutateAsync(undefined));
  expect(cached()).toBeUndefined();
});
