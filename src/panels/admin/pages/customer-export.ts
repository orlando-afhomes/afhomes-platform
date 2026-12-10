"use client";

import { toast } from "sonner";
import { useExportCustomers, usePaymentSchemes } from "@/data/business-queries";
import { notify } from "@/shared/components/modern/app-toaster";
import { CUSTOMER_IMPORT_COLUMNS, customerToExportRow, MAX_EXPORT_ROWS } from "@/modules/customers/import";
import type { Customer } from "@/modules/customers/types";
import { manilaToday } from "@/shared/lib/dates";
import { downloadCsv, downloadXlsx } from "@/shared/lib/spreadsheet";

/**
 * Downloads the full customer data as an Excel or CSV file in the import layout.
 * The report passes its current rows; the server re-checks the permission, logs
 * CUSTOMERS_EXPORTED and returns only the records this person may see.
 */
export function useFullCustomerExport() {
  const exportCustomers = useExportCustomers();
  const schemes = usePaymentSchemes();

  const runFullExport = async (rows: readonly Customer[], format: "xlsx" | "csv") => {
    try {
      const ids = rows.filter((customer) => !customer.restricted).map((customer) => customer.id).slice(0, MAX_EXPORT_ROWS);
      const allowed = new Set(ids);
      // The server picks these customers first, then caps, so rows beyond the first 5,000 are not lost.
      const records = (await exportCustomers.mutateAsync({ format, count: ids.length, ids })).filter((customer) => allowed.has(customer.id));
      const fileRows = [
        [...CUSTOMER_IMPORT_COLUMNS, "Status"],
        ...records.map((customer) => [...customerToExportRow(customer, schemes.data ?? []), customer.status]),
      ];
      const fileName = `customers-full-${manilaToday()}.${format}`;
      if (format === "xlsx") await downloadXlsx(fileName, [{ name: "Customers", rows: fileRows }]);
      else downloadCsv(fileName, fileRows);
      toast.success(`${records.length} customer(s) exported.`);
    } catch (error) {
      notify.actionError(error, "The export failed.");
    }
  };

  return { runFullExport, isExporting: exportCustomers.isPending };
}
