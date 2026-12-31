"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { openPicture, PICTURE_MAX_BYTES, PICTURE_TYPES } from "./open-picture";
import type { ReceiptText } from "./receipt-text";
import { Problem } from "./text-field";

/** The photo ready to send, and an address in this phone's memory to show it. */
export type Shot = { file: Blob; url: string };

/** The server takes at most 4 million pixels and 2 MB. A long receipt keeps its small print readable inside these. */
const MAX_PIXELS = 3_500_000;
const MAX_SIDE = 3000;
const MAX_FILE = 1_900_000;
export const receiptScale = (width: number, height: number): number => Math.min(MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));

const toJpeg = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** `onOpening`: true while a chosen photo is being made ready, so the receipt is never sent without it. */
async function shrink(file: File): Promise<Blob | null> {
  const canvas = await openPicture(file, receiptScale);
  const ready = canvas && (await toJpeg(canvas, 0.85));
  return canvas && ready && ready.size > MAX_FILE ? toJpeg(canvas, 0.6) : ready;
}

export function ReceiptPhoto({ shot, text, disabled, opening, onOpening, onChange }: { shot: Shot | null; text: ReceiptText; disabled: boolean; opening: boolean; onOpening: (opening: boolean) => void; onChange: (shot: Shot | null) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // Frees the memory of a photo that was replaced, removed or sent.
  useEffect(() => (shot ? () => URL.revokeObjectURL(shot.url) : undefined), [shot]);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!PICTURE_TYPES.includes(file.type)) return setFailure(text.pictureType);
    if (file.size > PICTURE_MAX_BYTES) return setFailure(text.pictureBig);
    onOpening(true);
    const ready = await shrink(file).catch(() => null);
    onOpening(false);
    if (!ready) return setFailure(text.pictureBroken);
    if (ready.size > MAX_FILE) return setFailure(text.pictureBig);
    setFailure(null);
    onChange({ file: ready, url: URL.createObjectURL(ready) });
  }

  return (
    <div role="group" aria-labelledby="receipt-photo" aria-describedby="receipt-photo-hint" className="member-field">
      <span id="receipt-photo" className="member-field__label">{text.receiptPhoto}</span>
      <span id="receipt-photo-hint" className="member-field__hint">{text.receiptPhotoHint}</span>
      <input ref={fileRef} type="file" accept={PICTURE_TYPES.join(",")} className="tw:sr-only" tabIndex={-1} aria-label={text.receiptPhotoAdd} onChange={choose} />
      <div className="member-shot">
        {/* eslint-disable-next-line @next/next/no-img-element -- a picture in this phone's memory, never a public file */}
        {shot ? <img src={shot.url} alt={text.receiptPhotoShown} /> : null}
        <div className="member-shot__buttons">
          <Button type="button" variant="outline" disabled={disabled} loading={opening} className="member-button member-button--quiet member-button--small" onClick={() => fileRef.current?.click()}>
            <Camera aria-hidden="true" />
            <span>{shot ? text.receiptPhotoOther : text.receiptPhotoAdd}</span>
          </Button>
          {shot ? (
            <Button type="button" variant="outline" disabled={disabled || opening} className="member-button member-button--danger member-button--small" onClick={() => onChange(null)}>
              <Trash2 aria-hidden="true" />
              <span>{text.receiptPhotoRemove}</span>
            </Button>
          ) : null}
        </div>
      </div>
      {failure ? <Problem>{failure}</Problem> : null}
    </div>
  );
}
