"use client";

import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { isImageDataUrl, isPdfDataUrl } from "@/shared/lib/file-data";
import { cn } from "@/shared/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/dialog";

/**
 * Clickable thumbnail for an uploaded image, with a full-size viewer (owner
 * instruction 2026-11-20). PDFs open in a new tab; records without the stored
 * file fall back to the file name so the row is never blank.
 */
export function ImagePreview({
  src,
  fileName,
  label,
  contentType,
  className,
}: {
  src?: string | null;
  fileName?: string | null;
  /** Name of the document, used in the viewer title and button label. */
  label: string;
  /** Media type of a private API address; data URLs carry their own type. */
  contentType?: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const href = src ?? null;
  // api mode serves a private same-origin address; mock mode keeps a data URL.
  const remote = href !== null && (href.startsWith("/api/") || /^https?:\/\//.test(href));
  const pdf = isPdfDataUrl(href) || (remote && (contentType === "application/pdf" || /\.pdf$/i.test(fileName ?? "")));
  const image = isImageDataUrl(href) || (remote && (Boolean(contentType?.startsWith("image/")) || /\.(png|jpe?g|gif|webp)$/i.test(fileName ?? "")));
  // Chrome blocks top-level data: links, so a stored PDF is opened through a blob URL instead.
  const [pdfBlob, setPdfBlob] = useState<{ source: string; url: string } | null>(null);
  useEffect(() => {
    if (!pdf || !href?.startsWith("data:")) return;
    let active = true;
    let objectUrl: string | null = null;
    fetch(href)
      .then((response) => response.blob())
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPdfBlob({ source: href, url: objectUrl });
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [pdf, href]);

  if (pdf && href) {
    const openHref = href.startsWith("data:") ? (pdfBlob?.source === href ? pdfBlob.url : null) : href;
    if (!openHref) return <span className="tw:text-sm">{fileName ?? "—"}</span>;
    return (
      <a
        href={openHref}
        target="_blank"
        rel="noreferrer"
        className="tw:inline-flex tw:items-center tw:gap-1.5 tw:text-sm tw:font-medium tw:text-primary tw:underline-offset-4 tw:hover:underline"
      >
        <FileText aria-hidden="true" className="tw:size-4" />
        {fileName ?? "Open PDF"}
      </a>
    );
  }
  if (!image || !href) {
    return <span className="tw:text-sm">{fileName ?? "—"}</span>;
  }
  return (
    <>
      <button
        type="button"
        aria-label={`View ${label} full size`}
        className={cn(
          "tw:group tw:inline-flex tw:max-w-full tw:self-start tw:cursor-zoom-in tw:overflow-hidden tw:rounded-md tw:border tw:border-border tw:bg-muted tw:focus-visible:ring-3 tw:focus-visible:ring-ring/40 tw:focus-visible:outline-none",
          className,
        )}
        onClick={() => setOpen(true)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- private API route or in-memory data URL, never a public asset */}
        <img
          src={href}
          alt={`${label} thumbnail`}
          className="tw:h-16 tw:w-24 tw:object-cover tw:transition-transform tw:group-hover:scale-[1.03]"
        />
      </button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setZoomed(false);
        }}
      >
        <DialogContent dimParentDialog className="tw:max-w-[min(64rem,calc(100%-2rem))] tw:sm:max-w-[min(64rem,calc(100%-2rem))] tw:gap-2 tw:p-2">
          <DialogTitle className="tw:px-2 tw:pt-1 tw:text-sm tw:wrap-anywhere">
            {label}{fileName ? ` (${fileName})` : ""}
          </DialogTitle>
          <div className="tw:flex tw:max-h-[78vh] tw:overflow-auto tw:rounded-md tw:bg-muted/60">
            {/* eslint-disable-next-line @next/next/no-img-element -- private API route or in-memory data URL, never a public asset */}
            <img
              src={href}
              alt={label}
              title={zoomed ? "Click to fit the window" : "Click to view at full size"}
              onClick={() => setZoomed((current) => !current)}
              // The automatic margin centres a small picture; centring on the box would put the top and left of a large one out of reach.
              className={
                zoomed
                  ? "tw:m-auto tw:max-w-none tw:cursor-zoom-out"
                  : "tw:m-auto tw:max-h-[76vh] tw:w-full tw:cursor-zoom-in tw:object-contain"
              }
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
