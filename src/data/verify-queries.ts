"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/data/http/client";
import { queryKeys } from "@/data/query-keys";
import type { VerifyLimit } from "@/modules/verify-limit/rules";
import { useDevIdentity } from "@/shared/providers/identity-provider";

/** Public /verify search limit (Settings, Public Verify). Super Administrator only; the server enforces it. */

export function useVerifyLimit() {
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: queryKeys.business.list("verify-limit", identity.id),
    queryFn: async ({ signal }) => (await apiFetch<{ limit: VerifyLimit }>("/settings/verify-limit", { signal })).limit,
  });
}

export function useUpdateVerifyLimit() {
  const client = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    mutationFn: async (input: VerifyLimit & { reason: string }) => (await apiFetch<{ limit: VerifyLimit }>("/settings/verify-limit", { method: "POST", body: input })).limit,
    onSuccess: (limit) => client.setQueryData(queryKeys.business.list("verify-limit", identity.id), limit),
  });
}
