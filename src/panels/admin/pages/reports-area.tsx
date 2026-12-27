"use client";

import { AreaPage, type AreaPageTab } from "@/shared/components/admin";
import { ADMIN_AREA_TABS, type AdminAreaTabValue } from "../navigation";
import { useAdminAreaTabAccess } from "../use-navigation";
import { ReportsSummaryPanel, type ReportKey } from "../components/reports-panel";
import { ReportRangeProvider } from "../components/report-shell";
import { CollectionsReportPanel } from "./collections-report";
import { CommissionReportPanel } from "./commission-report";
import { CustomerGrowthReportPanel } from "./customer-report";
import { LeaderAllowancesReportPanel } from "./allowances-report";
import { MembershipReportPanel } from "./membership-report";
import { PromoPointsReportPanel } from "./promo-report";
import { SalesReportPanel } from "./sales-report";
import { StayPointsReportPanel } from "./stay-report";
import { TeamsReportPanel } from "./teams-report";

type ReportsTab = AdminAreaTabValue<"reports">;

const PANELS: Record<ReportKey | "allowances" | "teams", () => React.ReactNode> = {
  sales: () => <SalesReportPanel />,
  customers: () => <CustomerGrowthReportPanel />,
  collections: () => <CollectionsReportPanel />,
  teams: () => <TeamsReportPanel />,
  commissions: () => <CommissionReportPanel />,
  allowances: () => <LeaderAllowancesReportPanel />,
  membership: () => <MembershipReportPanel />,
  "stay-points": () => <StayPointsReportPanel />,
  "promo-points": () => <PromoPointsReportPanel />,
};

/** Reports area at /admin/reports: a Summary tab that drills down into one tab per report. Tabs follow the sidebar rules. The range provider keeps one date range across every tab. */
export function ReportsAreaPage() {
  const access = useAdminAreaTabAccess("reports");
  const tabs: AreaPageTab[] = ADMIN_AREA_TABS.reports.map(({ value, label }) => ({
    value,
    label,
    allowed: access[value as ReportsTab],
    render: value === "summary" ? (select) => <ReportsSummaryPanel onOpen={select} /> : PANELS[value as ReportKey | "allowances" | "teams"],
  }));
  return (
    <ReportRangeProvider>
      <AreaPage anyOf={["reports"]} title="Reports" tabs={tabs} />
    </ReportRangeProvider>
  );
}
