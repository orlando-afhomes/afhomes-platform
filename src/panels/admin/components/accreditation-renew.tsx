"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { isRenewalAllowed, manilaToday, parseManilaDateOnly } from "@/modules/accreditation/dates";
import { Button } from "@/shared/ui/button";
import { ACCREDITATION_ROW_BUTTON, AccreditationActionRow } from "./accreditation-row";
import { RenewDialog } from "./renew-dialog";

function openingMonth(expiryDate: string): string {
  const parts = parseManilaDateOnly(expiryDate);
  if (!parts) return "the expiry month";
  return new Date(Date.UTC(parts.year, parts.month - 1, 1)).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * Renewal for an approved seller (doc 03 section 5). Shown to the Administrator and the Super Administrator only.
 * Allowed from the expiry month onward; before that the papers are held, so the button says when it opens.
 * A renewal issues a new AA number; the current number moves into the AA Number History.
 */
export function AccreditationRenewAction({ record, memberName, canRenew }: { record: AccreditationRecord | null; memberName: string; canRenew: boolean }) {
  const [open, setOpen] = useState(false);

  // Leavers and unapproved records are never renewed. A rights suspension does
  // not block renewal; the suspension stays until it is lifted (2026-12-08).
  if (!canRenew || !record || (record.adminStatus !== "active" && record.adminStatus !== "suspended") || record.endDate || !record.aaNumber || !record.expiryDate) return null;

  const today = manilaToday();
  const allowed = isRenewalAllowed(record.expiryDate, today);

  return (
    <>
      <AccreditationActionRow title="Renewal" description={allowed ? "Open now" : `Opens ${openingMonth(record.expiryDate)}`}>
        <Button type="button" variant="outline" disabled={!allowed} className={ACCREDITATION_ROW_BUTTON} onClick={() => setOpen(true)}>
          <RefreshCw aria-hidden="true" />
          Renew
        </Button>
      </AccreditationActionRow>
      {open ? <RenewDialog record={record} memberName={memberName} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
