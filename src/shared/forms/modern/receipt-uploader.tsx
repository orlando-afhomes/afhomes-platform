"use client";

import { useEffect, useMemo, useRef } from "react";
import { FileText, FileUp, Files, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { TakePictureButton } from "./camera-dialog";

/** Modern dashed receipt upload card: camera/PDF preview, Select File, Take Picture and Remove. */
export function ReceiptUploader({
  label = "Receipt file",
  file,
  accept = "image/*,application/pdf",
  disabled,
  onSelect,
  onClear,
}: {
  label?: string;
  file: File | null;
  accept?: string;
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
      className="tw:flex tw:flex-col tw:items-center tw:gap-3 tw:rounded-2xl tw:border tw:border-dashed tw:border-border tw:bg-muted/20 tw:px-4 tw:py-6 tw:text-center"
    >
      <Input
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (selected) onSelect(selected);
        }}
      />
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL preview of the chosen receipt image
        <img
          src={previewUrl}
          alt={`${label} preview`}
          className="tw:h-28 tw:max-w-full tw:rounded-xl tw:border tw:border-border tw:bg-card tw:object-contain tw:shadow-xs"
        />
      ) : (
        <span
          aria-hidden="true"
          className="tw:flex tw:size-14 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-primary/10 tw:text-primary"
        >
          {isPdf ? <FileText className="tw:size-6" /> : <Files className="tw:size-6" />}
        </span>
      )}
      <div className="tw:flex tw:max-w-full tw:flex-col tw:gap-0.5">
        <p role="status" className="tw:m-0 tw:wrap-anywhere tw:text-sm tw:font-semibold tw:text-foreground">
          {file?.name ?? "No image selected"}
        </p>
        <p className="tw:m-0 tw:text-xs tw:text-muted-foreground">Image or PDF up to {MAX_UPLOAD_LABEL}.</p>
      </div>
      <div className="tw:flex tw:w-full tw:flex-wrap tw:items-center tw:justify-center tw:gap-2 tw:sm:w-auto">
        <Button
          ref={choose}
          type="button"
          variant="success"
          disabled={disabled}
          className="tw:min-h-11 tw:flex-1 tw:sm:min-h-9 tw:sm:flex-none"
          onClick={() => input.current?.click()}
        >
          <FileUp aria-hidden="true" /> Select File
        </Button>
        <TakePictureButton
          onCapture={onSelect}
          facingMode="environment"
          variant="outline"
          disabled={disabled}
          className="tw:min-h-11 tw:flex-1 tw:sm:min-h-9 tw:sm:flex-none"
        />
        {file ? (
          <Button
            type="button"
            variant="destructive"
            disabled={disabled}
            className="tw:min-h-11 tw:flex-1 tw:sm:min-h-9 tw:sm:flex-none"
            onClick={() => {
              onClear();
              choose.current?.focus();
            }}
          >
            <Trash2 aria-hidden="true" /> Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}
