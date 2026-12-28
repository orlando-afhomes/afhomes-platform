"use client";

import type { ReactNode } from "react";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { Button } from "@/shared/ui/button";
import type { AdminModuleId } from "@/modules/identity/permissions";
import { Breadcrumbs, type BreadcrumbItem } from "@/shared/components/modern/breadcrumbs";
import { DashboardHeader } from "@/shared/components/dashboard/dashboard-layout";
import { PageContainer } from "@/shared/components/modern/page-container";
import { StatusLink, StatusPage } from "@/shared/components/status/status-page";

/** Section landmarks every list page may link back to, so breadcrumbs never dead-end on a bare label. */
const SECTION_HREFS: Record<string, string> = {
  Dashboard: "/admin",
  Customers: "/admin/customers",
  Sales: "/admin/sales",
  Money: "/admin/finance",
  Finance: "/admin/finance",
  Commissions: "/admin/commissions",
  "Member Programs": "/admin/membership",
  Membership: "/admin/membership",
  "Stay Points": "/admin/stay-points",
  Promos: "/admin/promos",
  Redemption: "/admin/redemption",
  Management: "/admin/organization",
  Organization: "/admin/organization",
  Settings: "/admin/vip-products",
  Experiences: "/admin/experiences",
  "Sales Network": "/admin/sales-network",
  "Reports and Audit": "/admin/reports",
  Reports: "/admin/reports",
  "Audit Logs": "/admin/audit-logs",
};

const withSectionHrefs = (items: BreadcrumbItem[]): BreadcrumbItem[] =>
  items.map((item) => (item.href ? item : { ...item, href: SECTION_HREFS[item.label] }));

/**
 * Standard admin page shell: module gate, breadcrumbs, dashboard-scale
 * heading with the actions on the same line, and content column.
 * Presentation only; access and record scope stay with the repositories.
 * For an area with tabs use `AreaPage`.
 */
export function AdminPage({
  anyOf,
  title,
  hideTitle = false,
  description,
  crumbs,
  actions,
  back,
  backInline = false,
  allowed = true,
  embedded = false,
  children,
}: {
  anyOf: readonly AdminModuleId[];
  title: string;
  /** For a page that draws its own h1 inside its content. */
  hideTitle?: boolean;
  /** One short sentence at most; prefer none (owner ruling 2026-11-15: less text). */
  description?: ReactNode;
  crumbs: BreadcrumbItem[];
  actions?: ReactNode;
  /** A Back link shown above the title, outside the actions row (so it never folds into the "..." menu). */
  back?: ReactNode;
  backInline?: boolean;
  allowed?: boolean;
  embedded?: boolean;
  children: ReactNode;
}) {
  const access = useAccessSnapshot();
  const granted = access.modules;
  if (!access.ready) {
    return <PageContainer>
      <p role={access.isError ? "alert" : "status"}>{access.isError ? "Access could not be verified." : "Checking access…"}</p>
      {access.isError ? <Button onClick={() => void access.refetch()}>Try again</Button> : null}
    </PageContainer>;
  }
  if (!allowed || !anyOf.some((moduleId) => granted.has(moduleId))) {
    return (
      <PageContainer>
        <Breadcrumbs items={withSectionHrefs([{ label: "Dashboard", href: "/admin" }, ...crumbs])} />
        <StatusPage variant="403" embedded description={`This account does not have access to ${title}.`}>
          <StatusLink href="/admin" primary>
            Back to dashboard
          </StatusLink>
        </StatusPage>
      </PageContainer>
    );
  }
  if (embedded) {
    return <>{actions ? <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">{actions}</div> : null}{children}</>;
  }
  return (
    <PageContainer>
      <Breadcrumbs items={withSectionHrefs([{ label: "Dashboard", href: "/admin" }, ...crumbs])} />
      {hideTitle ? null : <DashboardHeader title={title} description={description} actions={actions} back={back} backInline={backInline} />}
      <div className="tw:mt-6 tw:flex tw:flex-col tw:gap-6">{children}</div>
    </PageContainer>
  );
}
