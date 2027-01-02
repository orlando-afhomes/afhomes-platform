"use client";

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from "react";
import { ImagePlus, Minus, Plus, Trash2 } from "lucide-react";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";
import { clampView, cropSide, dragView, firstView, MAX_ZOOM, touchSpan, type CropView } from "./crop";
import { openPicture, PICTURE_MAX_BYTES, PICTURE_TYPES } from "./open-picture";
import type { PhotoText } from "./photo-text";
import { portalCall, type PortalReply } from "./portal-call";
import { Problem } from "./text-field";

/** Long side kept in memory while editing; a phone photo is far larger than the circle needs. */
const WORK_SIZE = 1600;
/** Side of the saved square; the server stores the same size. */
const SAVE_SIZE = 512;

type Props = { hasPhoto: boolean; language: PortalLanguage; text: PhotoText; onClose: () => void; onSaved: (photoUrl: string | null) => void };

export function PhotoEditor({ hasPhoto, language, text, onClose, onSaved }: Props) {
  const [picture, setPicture] = useState<HTMLCanvasElement | null>(null);
  const [view, setView] = useState<CropView>({ x: 0, y: 0, zoom: 1 });
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Where each finger (or the mouse) is now. */
  const touches = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    if (picture && canvasRef.current) paint(canvasRef.current, picture, view);
  }, [picture, view]);

  const change = (next: (now: CropView) => CropView) => {
    if (picture) setView((now) => clampView(picture, next(now)));
  };
  /** Moves by a part of what the circle shows now. */
  const move = (right: number, down: number) => change((now) => ({ ...now, x: now.x + right * cropSide(picture!, now.zoom), y: now.y + down * cropSide(picture!, now.zoom) }));
  const zoomBy = (step: number) => change((now) => ({ ...now, zoom: now.zoom + step }));

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!PICTURE_TYPES.includes(file.type)) return setFailure(text.pictureType);
    if (file.size > PICTURE_MAX_BYTES) return setFailure(text.pictureBig);
    const opened = await openPicture(file, (width, height) => WORK_SIZE / Math.max(width, height));
    if (!opened) return setFailure(text.pictureBroken);
    setFailure(null);
    setPicture(opened);
    setView(firstView(opened));
  }

  function onKey(event: KeyboardEvent) {
    const step = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[event.key];
    if (step) move(step[0], step[1]);
    else if (event.key === "+" || event.key === "=") zoomBy(0.2);
    else if (event.key === "-") zoomBy(-0.2);
    else return;
    event.preventDefault();
  }

  function onDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (!touches.current.has(event.pointerId)) return;
    const circle = event.currentTarget.getBoundingClientRect();
    const before = touchSpan(touches.current);
    touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = touchSpan(touches.current);
    change((now) => dragView(picture!, now, circle, before, after));
  }

  function finish(reply: PortalReply<{ photoUrl: string | null }>) {
    if (reply.ok) return onSaved(reply.data.photoUrl);
    setBusy(null);
    setFailure({ offline: text.noInternet, refused: text.signedOut, busy: text.tooMany, weak: text.pictureBroken, robot: text.serverError, failed: text.serverError }[reply.reason]);
  }

  async function save() {
    if (!picture) return;
    setBusy("save");
    setFailure(null);
    const square = document.createElement("canvas");
    square.width = square.height = SAVE_SIZE;
    paint(square, picture, view);
    const file = await new Promise<Blob | null>((resolve) => square.toBlob(resolve, "image/jpeg", 0.86));
    if (!file) {
      setBusy(null);
      return setFailure(text.pictureBroken);
    }
    finish(await portalCall("photo", { file }));
  }

  async function remove() {
    setBusy("remove");
    setFailure(null);
    finish(await portalCall("photo", { method: "DELETE" }));
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      {/* The dialog sits outside the page wrapper that carries the language. */}
      <DialogContent lang={language} showCloseButton={false} className="member-dialog">
        <DialogTitle className="member-dialog__title">{picture ? text.movePicture : text.myPicture}</DialogTitle>
        <DialogDescription className="member-dialog__text">{picture ? text.movePictureText : text.pictureWhy}</DialogDescription>
        {failure ? <Problem>{failure}</Problem> : null}
        <input ref={fileRef} type="file" accept={PICTURE_TYPES.join(",")} className="tw:sr-only" tabIndex={-1} aria-label={text.choosePicture} onChange={choose} />
        {picture ? (
          <>
            <canvas
              ref={canvasRef}
              width={SAVE_SIZE}
              height={SAVE_SIZE}
              tabIndex={0}
              role="group"
              aria-label={text.cropLabel}
              className="member-crop"
              onKeyDown={onKey}
              onPointerDown={(event) => {
                touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
                event.currentTarget.setPointerCapture?.(event.pointerId);
              }}
              onPointerMove={onDrag}
              onPointerUp={(event) => { touches.current.delete(event.pointerId); }}
              onPointerCancel={(event) => { touches.current.delete(event.pointerId); }}
            />
            <div className="member-zoom">
              <Button type="button" variant="outline" className="member-zoom__button" aria-label={text.smaller} onClick={() => zoomBy(-0.25)}><Minus aria-hidden="true" /></Button>
              <input type="range" min={1} max={MAX_ZOOM} step={0.05} value={view.zoom} aria-label={text.pictureSize} onChange={(event) => { const zoom = Number(event.target.value); change((now) => ({ ...now, zoom })); }} />
              <Button type="button" variant="outline" className="member-zoom__button" aria-label={text.bigger} onClick={() => zoomBy(0.25)}><Plus aria-hidden="true" /></Button>
            </div>
            <Button type="button" loading={busy === "save"} className="member-button" onClick={save}><span>{text.usePicture}</span></Button>
          </>
        ) : null}
        <Button type="button" variant={picture ? "outline" : "primary"} disabled={busy !== null} className={picture ? "member-button member-button--quiet" : "member-button"} onClick={() => fileRef.current?.click()}>
          <ImagePlus aria-hidden="true" />
          <span>{picture || hasPhoto ? text.otherPicture : text.choosePicture}</span>
        </Button>
        {hasPhoto && !picture ? (
          <Button type="button" variant="outline" loading={busy === "remove"} className="member-button member-button--danger" onClick={remove}>
            <Trash2 aria-hidden="true" />
            <span>{text.removePicture}</span>
          </Button>
        ) : null}
        <Button type="button" variant="ghost" disabled={busy !== null} className="member-button member-button--plain" onClick={onClose}><span>{text.notNow}</span></Button>
      </DialogContent>
    </Dialog>
  );
}

function paint(target: HTMLCanvasElement, picture: HTMLCanvasElement, view: CropView) {
  const context = target.getContext("2d");
  if (!context) return;
  const side = cropSide(picture, view.zoom);
  // White first: a clear PNG would turn black in the saved JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, target.width, target.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, view.x - side / 2, view.y - side / 2, side, side, 0, 0, target.width, target.height);
}
