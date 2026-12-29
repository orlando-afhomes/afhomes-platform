"use client";

import { useId, useRef } from "react";
import { FileText, Trash2, Upload } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

export function FilePicker({ label, fileName, hint, accept, disabled, onSelect, onClear, variant = "inline" }: {
  label: string;
  fileName?: string;
  hint?: string;
  accept?: string;
  disabled?: boolean;
  onSelect: (file: File) => void;
  onClear: () => void;
  /** field = a form field for narrow columns: label, one full-width control and the hint under it. */
  variant?: "inline" | "panel" | "row" | "field";
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const field = (
    <Input ref={input} type="file" hidden aria-label={label} accept={accept} disabled={disabled} onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (file) onSelect(file);
    }} />
  );
  const actions = (
    <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
      <Button ref={choose} type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>
        <Upload aria-hidden="true" /> {fileName ? "Change file" : "Choose file"}
      </Button>
      {fileName ? <Button type="button" variant="danger" disabled={disabled} onClick={() => {
        onClear();
        choose.current?.focus();
      }}><Trash2 aria-hidden="true" /> Remove file</Button> : null}
    </div>
  );

  if (variant === "field") {
    return (
      <div role="group" aria-labelledby={id} className="tw:flex tw:flex-col tw:gap-2">
        <span id={id} className="tw:text-sm tw:font-medium">{label}</span>
        {field}
        {fileName ? (
          <div className="tw:flex tw:min-h-11 tw:items-center tw:gap-2 tw:rounded-xl tw:border tw:border-border tw:pl-3">
            <FileText aria-hidden="true" className="tw:size-4 tw:shrink-0 tw:text-primary" />
            <p role="status" className="tw:m-0 tw:min-w-0 tw:flex-1 tw:truncate tw:text-sm tw:font-semibold">{fileName}</p>
            <Button type="button" variant="ghost" disabled={disabled} aria-label="Remove file" className="tw:size-11 tw:shrink-0 tw:text-destructive" onClick={onClear}><Trash2 aria-hidden="true" /></Button>
          </div>
        ) : (
          <Button ref={choose} type="button" variant="outline" disabled={disabled} className="tw:min-h-11 tw:w-full tw:border-dashed" onClick={() => input.current?.click()}>
            <Upload aria-hidden="true" /> Choose File
          </Button>
        )}
        {hint ? <p className="tw:m-0 tw:text-xs tw:text-muted-foreground">{hint}</p> : null}
      </div>
    );
  }

  if (variant === "row") {
    return (
      <div role="group" aria-labelledby={id} className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/20 tw:p-3">
        {field}
        <div className="tw:flex tw:min-w-0 tw:flex-1 tw:items-center tw:gap-2.5">
          <span aria-hidden="true" className="tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-primary/10 tw:text-primary">
            <FileText className="tw:size-4" />
          </span>
          <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5">
            <span id={id} className="tw:text-xs tw:font-medium tw:text-muted-foreground">{label}</span>
            <p role="status" className={fileName ? "tw:m-0 tw:wrap-anywhere tw:text-sm tw:font-semibold tw:text-foreground" : "tw:m-0 tw:text-sm tw:text-muted-foreground"}>
              {fileName ?? hint ?? "No File Selected"}
            </p>
          </div>
        </div>
        {actions}
      </div>
    );
  }

  if (variant === "panel") {
    return (
      <div
        role="group"
        aria-labelledby={id}
        className="tw:flex tw:flex-col tw:items-center tw:gap-4 tw:rounded-2xl tw:border tw:border-dashed tw:border-border tw:bg-card tw:px-4 tw:py-7 tw:text-center"
      >
        {field}
        <span
          aria-hidden="true"
          className="tw:flex tw:size-14 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-primary/10 tw:text-primary"
        >
          <FileText className="tw:size-6" />
        </span>
        <div className="tw:flex tw:max-w-full tw:flex-col tw:items-center tw:gap-1">
          <span id={id} className="tw:text-[15px] tw:font-semibold tw:text-foreground">{label}</span>
          <p
            role="status"
            className={
              fileName
                ? "tw:m-0 tw:max-w-full tw:wrap-anywhere tw:text-sm tw:font-semibold tw:text-foreground"
                : "tw:m-0 tw:text-sm tw:font-medium tw:text-(--color-text-secondary)"
            }
          >
            {fileName ?? "No File Selected"}
          </p>
          {hint ? <p className="tw:m-0 tw:max-w-sm tw:text-xs tw:leading-relaxed tw:text-muted-foreground">{hint}</p> : null}
        </div>
        <div className="tw:flex tw:w-full tw:flex-wrap tw:items-center tw:justify-center tw:gap-2 tw:sm:w-auto">
          <Button
            ref={choose}
            type="button"
            variant="primary"
            disabled={disabled}
            className="tw:min-h-11 tw:flex-1 tw:rounded-xl tw:sm:min-h-10 tw:sm:flex-none"
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden="true" /> {fileName ? "Change File" : "Select File"}
          </Button>
          {fileName ? (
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
              <Trash2 aria-hidden="true" /> Remove File
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div role="group" aria-labelledby={id} className="tw:grid tw:gap-2">
      <span id={id} className="tw:text-sm tw:font-medium">{label}</span>
      {field}
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        {actions}
        <p role="status" className="tw:min-w-0 tw:wrap-anywhere tw:text-sm tw:text-muted-foreground">{fileName ?? hint ?? "No file selected"}</p>
      </div>
    </div>
  );
}
