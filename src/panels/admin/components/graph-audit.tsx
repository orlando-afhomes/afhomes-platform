"use client";

import type { ReactNode } from "react";
import { useRecordReportExport } from "@/data/business-queries";
import { GraphImageContext } from "@/shared/components/dashboard/graph-image";

/** Graphs inside offer "Download image"; each download is recorded like other report exports. */
export function GraphImageAudit({ children }: { children: ReactNode }) {
  const record = useRecordReportExport();
  return (
    <GraphImageContext.Provider value={async ({ report, rowCount }) => { await record.mutateAsync({ report, format: "png", range: null, rowCount }); }}>
      {children}
    </GraphImageContext.Provider>
  );
}
