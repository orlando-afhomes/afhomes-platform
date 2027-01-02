"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useMemberships, useOperation } from "@/data/business-queries";
import { QueryState } from "@/shared/components/modern/query-state";
import { AdminStatGrid, AdminStatCard, AreaPage } from "@/shared/components/admin";
import { endsWithin } from "@/modules/membership/rules";
import { manilaToday } from "@/shared/lib/dates";
import { BadgeCheck, CalendarClock, CircleCheck, Clock, Hourglass } from "lucide-react";
import { MembershipTable } from "../components/membership-table";
import { ExtraYearsButton, VipRequestsPanel } from "../components/vip-changes";
import { useVipTabs, VipWorkPanel } from "../components/vip-work";
import { useAdminAreaTabAccess } from "../use-navigation";

/** Membership area, gated like the sidebar (ADMIN_AREA_TABS.membership). */
export function MembershipAreaPage() {
  const access = useAdminAreaTabAccess("membership");
  const canRequest = useOperation("vip.change.request");
  const canApprove = useOperation("vip.change.approve");
  const work = useVipTabs();
  return (
    <AreaPage
      anyOf={["membership"]}
      title="Membership"
      // POS Card List is hidden until the cashier system is known (owner, 2026-12-29); the button lives in ../components/pos-list.
      actions={() => <ExtraYearsButton />}
      tabs={[
        { value: "memberships", label: "Memberships", allowed: access.memberships, render: () => <MembershipsPanel /> },
        { value: "requests", label: "VIP Requests", allowed: access.requests && (canRequest || canApprove), render: () => <VipRequestsPanel /> },
        { value: "entrance", label: "Entrance", allowed: access.entrance && work.entrance, render: () => <VipWorkPanel area="entrance" /> },
        { value: "counter", label: "Counter", allowed: access.counter && work.counter, render: () => <VipWorkPanel area="counter" /> },
        { value: "cases", label: "Card Misuse", allowed: access.cases && work.cases, render: () => <VipWorkPanel area="cases" /> },
        { value: "messages", label: "Messages", allowed: access.messages && work.messages, render: () => <VipWorkPanel area="messages" /> },
        { value: "reports", label: "VIP Reports", allowed: access.reports && work.reports, render: () => <VipWorkPanel area="reports" /> },
        { value: "settings", label: "VIP Settings", allowed: access.settings && work.settings, render: () => <VipWorkPanel area="settings" /> },
      ]}
    />
  );
}

/** All memberships with their status counts. */
export function MembershipsPanel() {
  const memberships = useMemberships();
  const all = useMemo(() => memberships.data ?? [], [memberships.data]);
  const pending = useMemo(() => all.filter((item) => item.status === "pending"), [all]);
  const status = useSearchParams()?.get("status") ?? "all";

  return (
    <>
      <AdminStatGrid>
        <AdminStatCard label="Active" value={all.filter((item) => item.status === "active").length} icon={BadgeCheck} tone="success" />
        <AdminStatCard label="Pending Activation" value={pending.length} icon={Clock} tone="violet" />
        <AdminStatCard label="Ready" value={pending.filter((item) => item.eligible).length} icon={CircleCheck} tone="info" />
        <AdminStatCard label="Ending in 60 Days" value={all.filter((item) => endsWithin(item, manilaToday(), 60)).length} icon={CalendarClock} tone="accent" />
        <AdminStatCard label="Payment Holds" value={all.filter((item) => item.financialHold).length} icon={Hourglass} tone="warning" />
      </AdminStatGrid>
      <QueryState isLoading={memberships.isLoading} error={memberships.error}>
        <MembershipTable key={status} initialStatus={status} data={all} caption="Memberships" emptyText="No memberships are available." />
      </QueryState>
    </>
  );
}
