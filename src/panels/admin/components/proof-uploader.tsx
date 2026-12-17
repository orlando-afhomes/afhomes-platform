"use client";

import { useEffect, useMemo, useRef } from "react";
import { FileText, FileUp, Trash2, Upload } from "lucide-react";
import { MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { TakePictureButton } from "@/shared/forms/modern/camera-dialog";

/**
 * Reservation proof uploader (owner design reference: 2026-12-17). Empty state
 * asks for a file; a selected file shows a thumbnail, file name and the three
 * actions (Change Image, Take Picture, Remove) in one dashed card.
 */
export function ProofUploader({
  id,
  label,
  file,
  accept = "image/*,application/pdf",
  invalid,
  describedBy,
  disabled,
  onSelect,
  onClear,
}: {
  id: string;
  label: string;
  file: File | null;
  accept?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  onSelect: (file: File) => void;
  onClear: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const previewUrl = useMemo(() => {
    if (!file || !file.type.startsWith("image/") || typeof URL.createObjectURL !== "function") return null;
    return URL.createObjectURL(file);
  }, [file]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const isPdf = Boolean(file && (file.type === "application/pdf" || /\.pdf$/i.test(file.name)));

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "tw:rounded-2xl tw:border tw:border-dashed",
        invalid ? "tw:border-destructive" : "tw:border-border",
        file
          ? "tw:bg-card tw:p-4"
          : "tw:flex tw:flex-col tw:items-center tw:gap-3 tw:bg-muted/20 tw:px-4 tw:py-6 tw:text-center",
      )}
    >
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        className="tw:sr-only"
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (selected) onSelect(selected);
        }}
      />
      {file ? (
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-4">
          <div className="tw:flex tw:min-w-0 tw:flex-1 tw:basis-56 tw:items-center tw:gap-3">
            {previewUrl ? (
              <span className="tw:flex tw:h-16 tw:w-28 tw:shrink-0 tw:items-center tw:justify-center tw:overflow-hidden tw:rounded-xl tw:border tw:border-border tw:bg-muted/40 tw:p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview of the chosen proof image */}
                <img src={previewUrl} alt={`${label} preview`} className="tw:size-full tw:rounded-lg tw:object-cover" />
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="tw:flex tw:h-16 tw:w-28 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:border tw:border-border tw:bg-muted/40 tw:text-primary"
              >
                <FileText className="tw:size-6" />
              </span>
            )}
            <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5">
              <p role="status" className="tw:m-0 tw:wrap-anywhere tw:text-sm tw:font-semibold tw:text-foreground tw:sm:text-[15px]">
                {file.name}
              </p>
              <p className="tw:m-0 tw:text-xs tw:text-muted-foreground">Image or PDF up to {MAX_UPLOAD_LABEL}.</p>
            </div>
          </div>
          <div className="tw:flex tw:w-full tw:flex-wrap tw:items-center tw:gap-2 tw:sm:w-auto tw:sm:shrink-0">
            <Button
              ref={choose}
              type="button"
              variant="primary"
              disabled={disabled}
              className="tw:min-h-11 tw:flex-1 tw:rounded-xl tw:sm:min-h-10 tw:sm:flex-none"
              onClick={() => input.current?.click()}
            >
              <Upload aria-hidden="true" /> {isPdf ? "Change File" : "Change Image"}
            </Button>
            <TakePictureButton
              onCapture={onSelect}
              facingMode="environment"
              variant="outline"
              disabled={disabled}
              className="tw:min-h-11 tw:flex-1 tw:rounded-xl tw:sm:min-h-10 tw:sm:flex-none"
            />
            <Button
              type="button"
              variant="destructive"
              disabled={disabled}
              className="tw:min-h-11 tw:flex-1 tw:rounded-xl tw:sm:min-h-10 tw:sm:flex-none"
              onClick={() => {
                onClear();
                choose.current?.focus();
              }}
            >
              <Trash2 aria-hidden="true" /> Remove
            </Button>
          </div>
        </div>
      ) : (
        <>
          <span
            aria-hidden="true"
            className="tw:flex tw:size-12 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-primary/10 tw:text-primary"
          >
            <FileUp className="tw:size-5" />
          </span>
          <div className="tw:flex tw:flex-col tw:gap-0.5">
            <p className="tw:m-0 tw:text-sm tw:font-semibold tw:text-foreground">Choose a file</p>
            <p className="tw:m-0 tw:text-xs tw:text-muted-foreground">Image or PDF up to {MAX_UPLOAD_LABEL}.</p>
          </div>
          <div className="tw:flex tw:w-full tw:flex-wrap tw:items-center tw:justify-center tw:gap-2 tw:sm:w-auto">
            <Button
              ref={choose}
              type="button"
              variant="primary"
              disabled={disabled}
              className="tw:min-h-11 tw:flex-1 tw:rounded-xl tw:sm:min-h-9 tw:sm:flex-none"
              onClick={() => input.current?.click()}
            >
              <Upload aria-hidden="true" /> Select File
            </Button>
            <TakePictureButton
              onCapture={onSelect}
              facingMode="environment"
              variant="outline"
              disabled={disabled}
              className="tw:min-h-11 tw:flex-1 tw:rounded-xl tw:sm:min-h-9 tw:sm:flex-none"
            />
          </div>
        </>
      )}
    </div>
  );
}
