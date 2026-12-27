"use client";

import type { RefObject } from "react";
import { ImageUp, Keyboard, ScanLine } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";
import { Spinner } from "@/shared/ui/spinner";

const OPTION = "id-choice__option tw:h-auto tw:w-full tw:min-w-0 tw:shrink tw:justify-start tw:gap-4 tw:rounded-xl tw:p-5 tw:text-left tw:normal-case tw:whitespace-normal";

/** Asks how the customer's details will be entered. Closing it means typing them. */
export function IdChoiceDialog({ onCamera, onUpload, onManual, returnFocus }: { onCamera: () => void; onUpload: () => void; onManual: () => void; returnFocus: () => HTMLElement | false }) {
  return (
    <Dialog open onOpenChange={(next) => (!next ? onManual() : undefined)}>
      <DialogContent finalFocus={returnFocus} className="id-choice tw:grid-cols-1 tw:max-h-[calc(100dvh-2rem)] tw:gap-5 tw:overflow-y-auto tw:p-6 tw:sm:max-w-2xl">
        <div className="tw:flex tw:flex-col tw:gap-1.5 tw:pr-8">
          <DialogTitle className="tw:text-xl tw:leading-snug tw:font-bold">How do you want to enter the customer&apos;s details?</DialogTitle>
          <DialogDescription>Scanning a government ID fills in the form for you.</DialogDescription>
        </div>
        <div className="tw:grid tw:grid-cols-1 tw:gap-3 tw:sm:grid-cols-2">
          <Button type="button" onClick={onCamera} className={`${OPTION} tw:flex-col tw:items-start tw:justify-between tw:sm:row-span-2`}>
            <ScanLine aria-hidden="true" className="tw:size-20 tw:self-center tw:text-[var(--color-accent-light)]" />
            <span className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1">
              <span className="tw:text-lg tw:font-semibold">Scan with camera</span>
              <span className="tw:font-normal tw:opacity-85">Hold the ID in front of the camera. The photo is taken by itself.</span>
              <span className="tw:text-xs tw:font-semibold tw:text-[var(--color-accent-soft)]">Recommended</span>
            </span>
          </Button>
          <Button type="button" variant="outline" onClick={onUpload} className={OPTION}>
            <ImageUp aria-hidden="true" className="tw:size-7 tw:shrink-0 tw:text-primary" />
            <span className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
              <span className="tw:text-base tw:font-semibold">Upload an ID photo</span>
              <span className="tw:font-normal tw:text-muted-foreground">Use a photo you already have. JPG or PNG.</span>
            </span>
          </Button>
          <Button type="button" variant="outline" onClick={onManual} className={OPTION}>
            <Keyboard aria-hidden="true" className="tw:size-7 tw:shrink-0 tw:text-primary" />
            <span className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
              <span className="tw:text-base tw:font-semibold">Type the details</span>
              <span className="tw:font-normal tw:text-muted-foreground">Fill in the form yourself.</span>
            </span>
          </Button>
        </div>
        <p className="tw:text-sm tw:text-muted-foreground">You can switch at any time. A scanned photo is saved as the Government ID image.</p>
      </DialogContent>
    </Dialog>
  );
}

/** Shown while a photo picked from the choices is read. */
export function IdReadingDialog({ onManual, returnFocus }: { onManual: () => void; returnFocus: RefObject<HTMLButtonElement | null> }) {
  return (
    <Dialog open onOpenChange={(next) => (!next ? onManual() : undefined)}>
      <DialogContent finalFocus={returnFocus} className="id-choice__reading tw:p-6">
        <DialogTitle className="tw:text-lg tw:font-bold">Reading the ID</DialogTitle>
        <DialogDescription>The form fills in when this finishes.</DialogDescription>
        <div className="tw:grid tw:place-items-center tw:py-4">
          <Spinner label="Reading the ID" />
        </div>
        <Button type="button" variant="outline" onClick={onManual}>Type the details instead</Button>
      </DialogContent>
    </Dialog>
  );
}
