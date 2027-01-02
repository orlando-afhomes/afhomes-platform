"use client";

import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useRoleAwareAdminNavigation } from "@/panels/admin/use-navigation";
import { DashboardHeader } from "@/shared/components/dashboard/dashboard-layout";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { QueryState } from "@/shared/components/modern/query-state";
import { tasksFor } from "./task-list";

type Item = { label: string; href: string; icon?: LucideIcon | React.ComponentType<{ className?: string }> };

function TaskLinks({ title, items }: { title: string; items: readonly Item[] }) {
  return items.length ? (
    <section aria-label={title} className="tw:mt-6">
      <h2 className="tw:m-0 tw:mb-3 tw:text-base tw:font-semibold">{title}</h2>
      <ul className="tw:m-0 tw:grid tw:list-none tw:gap-3 tw:p-0 tw:sm:grid-cols-2 tw:lg:grid-cols-3">
        {items.map(({ label, href, icon: Icon }) => (
          <li key={label}>
            <Link href={href} className="tw:flex tw:min-h-16 tw:items-center tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:px-4 tw:py-3 tw:font-semibold tw:text-foreground tw:transition-colors tw:hover:bg-muted/70 tw:focus-visible:ring-3 tw:focus-visible:ring-ring/50 tw:focus-visible:outline-none">
              {Icon ? <Icon aria-hidden="true" className="tw:size-5 tw:shrink-0 tw:text-primary" /> : null}
              <span className="tw:min-w-0 tw:flex-1">{label}</span>
              <ChevronRight aria-hidden="true" className="tw:size-4 tw:shrink-0 tw:text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  ) : null;
}

/** The first page of a custom role: the work it may do, then its other pages. */
export function TaskDashboard() {
  const access = useAccessSnapshot();
  const navigation = useRoleAwareAdminNavigation();
  const tasks = tasksFor(access.operations, (moduleId) => access.can(moduleId, "view"));
  const covered = new Set(tasks.map((task) => task.href.split("?")[0]));
  const pages = navigation.filter((item) => item.id !== "dashboard" && !item.hideFromNav && !covered.has(item.href));

  return (
    <>
      <DashboardHeader title="Your Tasks" description="Open a task to start." />
      <QueryState isLoading={!access.ready && !access.error} error={access.error}>
        {tasks.length || pages.length ? (
          <>
            <TaskLinks title="VIP Work" items={tasks} />
            <TaskLinks title={tasks.length ? "Other Pages" : "Your Pages"} items={pages} />
          </>
        ) : (
          <div className="tw:mt-5">
            <InfoNote title="No Dashboard Metrics">
              No operational dashboard metrics are available for this role. Authorized modules remain available in the navigation.
            </InfoNote>
          </div>
        )}
      </QueryState>
    </>
  );
}
