"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRepositories } from "@/data/queries";
import { queryKeys } from "@/data/query-keys";
import type { ReconciliationDecisionInput } from "@/modules/reconciliation/rules";
import { useDevIdentity } from "@/shared/providers/identity-provider";

/**
 * Hooks for reconciliation (F11.3). Keys sit under the business namespace and are partitioned by dev identity,
 * so one identity's records never show under another and a business mutation elsewhere refreshes them.
 */
export function useReconciliationTotals(period: string, enabled: boolean) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("reconciliation-totals", identity.id), period],
    queryFn: ({ signal }) => repositories.reconciliation.sourceTotals(period, { signal }),
    enabled,
  });
}

export function useReconciliationEntries(enabled: boolean) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: queryKeys.business.list("reconciliation-entries", identity.id),
    queryFn: ({ signal }) => (enabled ? repositories.reconciliation.listEntries({ signal }) : Promise.resolve([])),
  });
}

export function useRecordReconciliation() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ReconciliationDecisionInput) => repositories.reconciliation.record(input),
    onSuccess: () => {
      for (const key of [queryKeys.business.all, queryKeys.audit.all]) queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** Readiness for the parallel-run switch of one closed month (doc 08 section 16; F11.5). */
export function useMonthSwitchStatus(period: string, enabled: boolean) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: [...queryKeys.business.list("month-switch-status", identity.id), period],
    queryFn: ({ signal }) => repositories.reconciliation.monthSwitchStatus(period, { signal }),
    enabled: enabled && period.trim().length > 0,
  });
}

/** Super Administrator only: signs off the switch after a month closes with no unexplained differences. */
export function useRecordMonthSwitch() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (month: string) => repositories.reconciliation.recordMonthSwitch(month),
    onSuccess: () => {
      for (const key of [queryKeys.business.all, queryKeys.audit.all]) queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

