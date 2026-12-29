"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { QrCode, Smartphone, X } from "lucide-react";
import type { IScannerControls } from "@zxing/browser";
import { parseCardCode } from "@/modules/customer-portal/card-code";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Spinner } from "@/shared/ui/spinner";
import "@/shared/forms/modern/card-scan.css";

function cameraProblem(error: unknown): string {
  const name = (error as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "PermissionDeniedError") return "The camera is not allowed. Allow the camera for this site in the browser, then try again.";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera was found on this device.";
  if (name === "NotReadableError" || name === "TrackStartError") return "Another app is using the camera. Close that app, then try again.";
  return "The camera could not start.";
}

/**
 * Reads the QR code on the member's card with the camera. Mount it only while it is open: the reader is loaded and the camera
 * starts with it, and the camera stops as soon as it closes. It only reads the code; the server decides what the code opens.
 */
export function CardScanDialog({ onClose, onScan, accepts = parseCardCode, hint = "Ask the member to open the card in the app, then hold the QR code in front of the camera." }: {
  onClose: () => void; onScan: (code: string) => void; accepts?: (code: string) => unknown; hint?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"starting" | "ready" | "error">("starting");
  const [problem, setProblem] = useState("");
  const [otherCode, setOtherCode] = useState(false);
  const [fileProblem, setFileProblem] = useState("");
  const [picture, setPicture] = useState("");
  const [mirrored, setMirrored] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const known = useEffectEvent((code: string) => Boolean(accepts(code)));
  const found = useEffectEvent((code: string) => {
    onScan(code);
    onClose();
  });

  /** Reads the code from a saved picture of the QR, for when the camera cannot. */
  const readPicture = async (file: File) => {
    setFileProblem("");
    setPicture(file.name);
    const url = URL.createObjectURL(file);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const code = (await new BrowserQRCodeReader().decodeFromImageUrl(url)).getText();
      if (!accepts(code)) return setFileProblem("That picture is not an AFhomes card QR code.");
      onScan(code);
      onClose();
    } catch {
      setFileProblem("No QR code was found. Use a clear, straight picture.");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  useEffect(() => {
    let ended = false;
    let stream: MediaStream | null = null;
    let controls: IScannerControls | null = null;
    // The reader and the tracks are stopped one by one, because the camera may start before the reader does.
    const stop = () => {
      ended = true;
      controls?.stop();
      stream?.getTracks().forEach((track) => track.stop());
    };
    const fail = (error: unknown) => {
      if (ended) return;
      stop();
      setProblem(cameraProblem(error));
      setStatus("error");
    };
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("No camera"), { name: "NotFoundError" });
        const [{ BrowserQRCodeReader }, opened] = await Promise.all([
          import("@zxing/browser"),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
            .then((next) => {
              stream = next;
              // Closed, or the reader failed to load, while the permission question was still open.
              if (ended) stop();
              return next;
            }),
        ]);
        const video = videoRef.current;
        if (ended || !video) return stop();
        setMirrored(opened.getVideoTracks()[0]?.getSettings?.().facingMode === "user");
        const reading = await new BrowserQRCodeReader().decodeFromStream(opened, video, (result) => {
          if (ended || !result) return;
          const code = result.getText();
          if (!known(code)) return setOtherCode(true);
          stop();
          found(code);
        });
        controls = reading;
        if (ended) return stop();
        setStatus("ready");
      } catch (error) {
        fail(error);
      }
    };
    void start();
    return stop;
  }, [attempt]);

  return (
    <Dialog open onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent dimParentDialog overlayClassName="tw:bg-black/50" className="card-scan tw:max-h-[calc(100dvh-2rem)] tw:gap-0 tw:overflow-y-auto tw:rounded-3xl tw:p-0 tw:sm:max-w-lg">
        <DialogHeader className="card-scan__header">
          <span aria-hidden="true" className="card-scan__badge"><QrCode /></span>
          <div>
            <DialogTitle className="card-scan__title">Scan Card QR</DialogTitle>
            <p className="card-scan__subtitle">VIP member card</p>
          </div>
        </DialogHeader>
        <div className="card-scan__body">
          <div className="card-scan__hint">
            <Smartphone aria-hidden="true" />
            <DialogDescription>{hint}</DialogDescription>
          </div>
          {status === "error" ? (
            <>
              <p role="alert" className="tw:m-0 tw:rounded-lg tw:border tw:border-destructive/30 tw:bg-destructive/5 tw:p-3 tw:text-destructive">{problem}</p>
              <InfoNote title="You can still find the member">Close this and search by name, or use a hand scanner in the search box.</InfoNote>
            </>
          ) : (
            <>
              <div className="card-scan__stage">
                <video ref={videoRef} muted playsInline autoPlay aria-label="Camera preview" className={cn("tw:absolute tw:inset-0 tw:size-full tw:object-cover", mirrored && "tw:-scale-x-100")} />
                {status === "ready" ? (
                  <div aria-hidden="true" className="card-scan__frame"><i /><i /><i /><i /><span className="card-scan__line" /></div>
                ) : (
                  <div className="tw:absolute tw:inset-0 tw:grid tw:place-items-center tw:bg-black/40"><Spinner label="Starting camera" /></div>
                )}
              </div>
              <p role="status" aria-live="polite" className="card-scan__status" data-tone={otherCode ? "warning" : undefined}>
                {otherCode ? "This is not an AFhomes card QR code. Ask for the QR code on the Card page of the member's app." : status === "ready" ? "Looking for the QR code. It opens by itself." : null}
              </p>
            </>
          )}
          <FilePicker variant="field" label="Camera not working? Upload a picture of the QR." accept="image/*" fileName={picture || undefined}
            onSelect={(file) => void readPicture(file)} onClear={() => { setPicture(""); setFileProblem(""); }} />
          {fileProblem ? <p role="alert" className="tw:m-0 tw:text-sm tw:text-destructive">{fileProblem}</p> : null}
          <DialogFooter showAllActions className="card-scan__footer tw:m-0 tw:border-0 tw:bg-transparent tw:p-0">
            <Button type="button" variant="outline" onClick={onClose} className="card-scan__button"><X aria-hidden="true" />{status === "error" ? "Close" : "Cancel"}</Button>
            {status === "error" ? (
              <Button type="button" onClick={() => { setStatus("starting"); setAttempt((count) => count + 1); }} className="card-scan__button"><QrCode aria-hidden="true" />Try Again</Button>
            ) : null}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
