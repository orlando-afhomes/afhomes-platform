"use client";

import { useState } from "react";
import { ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { useAddPaymentSlip, usePaymentSlips } from "@/data/business-queries";
import { ReceiptUploader } from "@/shared/forms/modern/receipt-uploader";
import { ImagePreview } from "@/shared/components/modern/image-preview";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ToneBadge } from "@/shared/components/modern/status-badge";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";
import { InfoBox } from "./info-box";

/** Slips a seller sends for their own customer. Proof only: the Clerk still enters the receipt and the office approves it (doc 07 section 5.1). */
export function PaymentSlipsSection({ customerId }: { customerId: string }) {
  const slips = usePaymentSlips(customerId);
  const add = useAddPaymentSlip();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | undefined>();
  const items = slips.data?.items ?? [];
  const canAdd = slips.data?.canAdd ?? false;
  if (slips.isError && !slips.data) return <InfoNote title="Payment slips are not available">Payment slips could not be loaded. Reload the page to try again.</InfoNote>;
  if (!canAdd && items.length === 0) return null;

  const choose = (next: File) => {
    const tooLarge = next.size > MAX_UPLOAD_BYTES;
    setError(tooLarge ? `Choose a file up to ${MAX_UPLOAD_LABEL}.` : undefined);
    if (!tooLarge) setFile(next);
  };
  const send = async () => {
    if (!file || add.isPending) return;
    setError(undefined);
    try {
      await add.mutateAsync({ customerId, file });
      setFile(null);
      toast.success("Payment slip added. The Clerk can see it here.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The payment slip could not be added. Try again.");
    }
  };

  return (
    <InfoBox label="Payment Slips" icon={ReceiptText} badge={<ToneBadge tone="neutral">{items.length} {items.length === 1 ? "Slip" : "Slips"}</ToneBadge>}>
      <div className="tw:flex tw:flex-col tw:gap-4 tw:p-4">
        <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">A payment slip is proof only. The payment counts after the Clerk enters the receipt and the office approves it.</p>
        {items.length > 0 ? (
          <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-2.5 tw:p-0">
            {items.map((slip) => (
              <li key={slip.slipId} className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/20 tw:p-3">
                <ImagePreview src={slip.url} fileName={slip.fileName} contentType={slip.contentType} label="Payment slip" />
                <span className="tw:text-sm tw:text-muted-foreground">Added {formatDate(slip.uploadedAt)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {canAdd ? (
          <>
            <ReceiptUploader label="Payment slip" file={file} accept="image/jpeg,image/png,application/pdf" disabled={add.isPending} onSelect={choose} onClear={() => { setFile(null); setError(undefined); }} />
            {error ? <p role="alert" className="tw:m-0 tw:text-sm tw:text-destructive">{error}</p> : null}
            <Button type="button" className="tw:min-h-11 tw:self-end" disabled={!file || add.isPending} onClick={() => void send()}>{add.isPending ? "Adding..." : "Add Payment Slip"}</Button>
          </>
        ) : null}
      </div>
    </InfoBox>
  );
}
