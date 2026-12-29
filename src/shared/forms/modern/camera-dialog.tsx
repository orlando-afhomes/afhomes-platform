"use client";

import { useEffect, useEffectEvent, useRef, useState, type ComponentProps } from "react";
import { Camera, IdCard, SwitchCamera, X } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Spinner } from "@/shared/ui/spinner";
import "./card-scan.css";
import { FRAME_GOOD, FRAME_GOOD_MANUAL, FRAME_TIPS, readFrame, type FrameIssue } from "./frame-check";

const MAX_CAPTURE_DIMENSION = 1920;
const JPEG_QUALITY = 0.9;
/**
 * Auto capture: a frame is tried as soon as the live check sees a good picture (polled every
 * AUTO_GATE_POLL_MS), with only a short pause between tries; the read itself is the throttle. It gives up
 * after about a minute spent trying (reads plus pauses; time waiting for a good picture does not count),
 * so faster reads never make it stop sooner.
 */
const AUTO_GATE_POLL_MS = 100;
const AUTO_PAUSE_MS = 300;
const AUTO_TRY_BUDGET_MS = 60_000;
/** After a try the reader could not answer: a longer pause, and how many such tries in a row before it gives up. */
const AUTO_FAILURE_PAUSE_MS = 1500;
const AUTO_MAX_FAILURES = 5;
/** Live checks inside the card guide: how often, and the sample width. A frame is read once the last check was good. */
const LIVE_INTERVAL_MS = 250;
const LIVE_SAMPLE_WIDTH = 320;

export type AutoCaptureVerdict = {
  accepted: boolean;
  /** What the person can do, or with `failed`, what went wrong. */
  hint?: string;
  /** The frame was not judged: the reader is busy, did not answer (tried a few times), or trying again cannot help. */
  failed?: "busy" | "retry" | "stop";
};
export type AutoCaptureCheck = (file: File) => Promise<AutoCaptureVerdict>;

type AutoState = { hint: string | null; failed: boolean; stopped: boolean };
const AUTO_WAITING = "It captures by itself once the card can be read.";
const AUTO_START: AutoState = { hint: null, failed: false, stopped: false };

function autoStatus({ hint, failed, stopped }: AutoState): string {
  if (stopped) return `${failed && hint ? `${hint} ` : ""}Auto capture stopped. Press Capture photo when the card is in the frame.`;
  if (failed) return `${hint ?? "The photo could not be checked."} Trying again.`;
  return `Looking for a clear shot. ${hint ?? AUTO_WAITING}`;
}

export type CameraCaptureDialogProps = {
  open: boolean;
  /**
   * Checks frames while the preview runs and captures the first one it accepts, so the user only
   * holds the card up. The Capture button still works at any time.
   */
  autoCapture?: AutoCaptureCheck;
  onClose: () => void;
  onCapture: (file: File) => void;
  /** Front camera for portraits, rear camera for documents and receipts. */
  facingMode?: "user" | "environment";
  /** ID scanner look, with an ID-card-shaped guide over the preview so the card is framed straight and close. */
  cardGuide?: boolean;
  /**
   * Mirror a camera that faces the user, like a selfie (default). Set false for documents: the preview
   * and the photo then show printed text the right way round on a laptop webcam too. A rear camera is never mirrored.
   */
  mirrorFrontCamera?: boolean;
  title?: string;
  description?: string;
};

/**
 * The part of the camera frame inside the on-screen card guide, in video pixels, with a small margin
 * so a card held slightly off the frame is not cut. Null when the layout cannot be measured.
 */
function guideRegion(video: HTMLVideoElement, guide: HTMLElement | null, mirrored: boolean) {
  if (!guide) return null;
  const box = video.getBoundingClientRect();
  const frame = guide.getBoundingClientRect();
  const { videoWidth: vw, videoHeight: vh } = video;
  if (!box.width || !box.height || !frame.width || !frame.height) return null;
  // With a card guide the preview uses object-cover (fills the frame, so a portrait phone camera shows no black
  // bars and its top and bottom are cut off); the picture is scaled and centred inside the element either way.
  const fit = Math.max(box.width / vw, box.height / vh);
  const left = box.left + (box.width - vw * fit) / 2;
  const top = box.top + (box.height - vh * fit) / 2;
  const margin = 0.06;
  let x = (frame.left - left - frame.width * margin) / fit;
  const y = Math.max(0, (frame.top - top - frame.height * margin) / fit);
  const w = (frame.width * (1 + 2 * margin)) / fit;
  const h = (frame.height * (1 + 2 * margin)) / fit;
  if (mirrored) x = vw - (x + w);
  const sx = Math.max(0, x);
  const sw = Math.min(vw - sx, w);
  const sh = Math.min(vh - y, h);
  return sw > 50 && sh > 50 ? { sx, sy: y, sw, sh } : null;
}

function cameraErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was denied. Allow camera access or upload a file instead.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found. Upload a file instead.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is already in use. Close it or upload a file instead.";
  }
  if (name === "OverconstrainedError") {
    return "The camera does not support this setting. Upload a file instead.";
  }
  return "Could not start the camera. Upload a file instead.";
}

/** Live camera preview that returns a JPEG File; the owning uploader keeps validation and submit behavior. */
export function CameraCaptureDialog({
  open, onClose, onCapture, facingMode = "environment", cardGuide = false, mirrorFrontCamera = true,
  title = "Take a picture", description = "Use your camera to capture an image, or upload a file instead.", autoCapture,
}: CameraCaptureDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<"starting" | "ready" | "error">("starting");
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">(facingMode);
  // Selfie view: only a camera that faces the user is mirrored, so documents stay readable.
  const [mirrored, setMirrored] = useState(false);
  const [canFlip, setCanFlip] = useState(false);
  const [auto, setAuto] = useState<AutoState>(AUTO_START);
  const [live, setLive] = useState<FrameIssue | "good" | null>(null);
  // Without a measurable picture (no 2D canvas data), the live checks stay off and never hold back a read.
  const liveRef = useRef<{ supported: boolean; issue: FrameIssue | null; previous: Uint8Array | null }>({ supported: false, issue: null, previous: null });
  const [videoSize, setVideoSize] = useState<{ width: number; height: number } | null>(null);
  const doneRef = useRef(false);
  // One number per camera session: a verdict on a frame from an earlier camera, or a closed dialog, is dropped.
  const sessionRef = useRef(0);
  const checkingRef = useRef(false);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    if (!open) return;
    doneRef.current = false;
    liveRef.current = { supported: false, issue: null, previous: null };
    let cancelled = false;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (cancelled) return;
        setError("Camera is not available in this browser. Upload a file instead.");
        setStatus("error");
        return;
      }
      try {
        // Without a size, browsers open most webcams at 640x480, too small for printed ID text.
        // "ideal" asks for the camera's nearest to 1440p and never fails on a camera that cannot do it. A phone held
        // upright shows the card across the short side, so 1080p leaves under 1000 pixels for its small print.
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 2560 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch {
            // A muted, inline preview normally plays; if it cannot, capture can still use the stream.
          }
        }
        if (cancelled) return;
        const actual = stream.getVideoTracks?.()[0]?.getSettings?.().facingMode ?? facing;
        setMirrored(mirrorFrontCamera && actual === "user");
        // Device names stay hidden until permission is granted, so count the cameras after the stream starts.
        const devices = (await navigator.mediaDevices.enumerateDevices?.().catch(() => [])) ?? [];
        if (cancelled) return;
        setCanFlip(devices.filter((device) => device.kind === "videoinput").length > 1);
        setStatus("ready");
      } catch (failure) {
        if (cancelled) return;
        setError(cameraErrorMessage(failure));
        setStatus("error");
      }
    };

    void start();
    return () => {
      cancelled = true;
      sessionRef.current += 1;
      stopStream();
    };
  }, [open, facing, mirrorFrontCamera]);

  /** The current frame as a JPEG File, cropped to the card guide when one is shown. */
  const grabFrame = (): Promise<File | null> => new Promise((resolve) => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      resolve(null);
      return;
    }
    const canvas = document.createElement("canvas");
    // With a card guide, keep only the guide's area: the photo is the card, not the room around it.
    const region = (cardGuide ? guideRegion(video, guideRef.current, mirrored) : null)
      ?? { sx: 0, sy: 0, sw: video.videoWidth, sh: video.videoHeight };
    const scale = Math.min(1, MAX_CAPTURE_DIMENSION / Math.max(region.sw, region.sh));
    canvas.width = Math.round(region.sw * scale);
    canvas.height = Math.round(region.sh * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      resolve(null);
      return;
    }
    if (mirrored) {
      // The saved photo matches the mirrored preview.
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(video, region.sx, region.sy, region.sw, region.sh, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        resolve(blob ? new File([blob], `camera-${stamp}.jpg`, { type: "image/jpeg" }) : null);
      },
      "image/jpeg",
      JPEG_QUALITY,
    );
  });

  const finish = (file: File) => {
    doneRef.current = true;
    stopStream();
    setCapturing(false);
    onCapture(file);
    onClose();
  };

  /** Cancel, the X button and Escape all end here; a frame still being read is then ignored. */
  const close = () => {
    doneRef.current = true;
    stopStream();
    setAuto(AUTO_START);
    onClose();
  };

  const capture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError("Camera preview is not ready. Try again or upload a file instead.");
      return;
    }
    setCapturing(true);
    const file = await grabFrame();
    if (doneRef.current) return;
    if (!file) {
      setCapturing(false);
      setAuto(AUTO_START);
      setError("Could not capture the photo. Upload a file instead.");
      return;
    }
    finish(file);
  };

  // Auto capture: one frame at a time, never overlapping, until a frame is accepted or the tries run out.
  const autoActive = Boolean(autoCapture) && open && status === "ready" && !capturing;
  const checkFrame = useEffectEvent(async (): Promise<"done" | "wait" | "again" | "busy" | "retry" | "stop"> => {
    // Only a lit, sharp card that is not swung around is sent for reading; the live banner tells what to fix.
    // After a flip, a frame of the other camera may still be read: the next one waits for it.
    const now = liveRef.current;
    if (checkingRef.current || (now.supported && now.issue !== null)) return "wait";
    const session = sessionRef.current;
    const ended = () => doneRef.current || session !== sessionRef.current;
    checkingRef.current = true;
    try {
      const file = await grabFrame();
      if (ended()) return "done";
      if (!file || !autoCapture) return "again";
      const verdict = await autoCapture(file).catch((): AutoCaptureVerdict => ({ accepted: false, failed: "retry" }));
      if (ended()) return "done";
      if (verdict.accepted) {
        finish(file);
        return "done";
      }
      setAuto({ hint: verdict.hint ?? null, failed: verdict.failed !== undefined, stopped: false });
      return verdict.failed ?? "again";
    } finally {
      checkingRef.current = false;
    }
  });
  useEffect(() => {
    if (!autoActive) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let spent = 0;
    let failures = 0;
    const tick = async () => {
      if (stopped) return;
      const started = Date.now();
      const outcome = await checkFrame();
      if (stopped || outcome === "done") return;
      if (outcome === "wait") {
        timer = setTimeout(tick, AUTO_GATE_POLL_MS);
        return;
      }
      // A busy reader frees up by itself; one that does not answer is not asked over and over.
      failures = outcome === "retry" ? failures + 1 : 0;
      const pause = outcome === "again" ? AUTO_PAUSE_MS : AUTO_FAILURE_PAUSE_MS;
      spent += Date.now() - started + pause;
      if (outcome === "stop" || failures >= AUTO_MAX_FAILURES || spent >= AUTO_TRY_BUDGET_MS) {
        setAuto((current) => ({ ...current, stopped: true }));
        return;
      }
      timer = setTimeout(tick, pause);
    };
    timer = setTimeout(tick, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [autoActive]);

  // Live checks: a small copy of the guide's area, read on the device several times a second.
  const liveActive = cardGuide && open && status === "ready" && !capturing;
  const checkLive = useEffectEvent(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return true;
    const region = guideRegion(video, guideRef.current, mirrored);
    if (!region) return true;
    const canvas = document.createElement("canvas");
    canvas.width = LIVE_SAMPLE_WIDTH;
    canvas.height = Math.max(1, Math.round((LIVE_SAMPLE_WIDTH * region.sh) / region.sw));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context || typeof context.getImageData !== "function") return false;
    context.drawImage(video, region.sx, region.sy, region.sw, region.sh, 0, 0, canvas.width, canvas.height);
    const { issue, luma } = readFrame(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, liveRef.current.previous);
    // A picture near a limit changes with every check: the tip follows only what two checks in a row say.
    const steady = !liveRef.current.supported || liveRef.current.issue === issue;
    liveRef.current = { supported: true, issue, previous: luma };
    if (steady) setLive(issue ?? "good");
    return true;
  });
  useEffect(() => {
    if (!liveActive) return;
    // The first check runs at once, so a card already held steady is read without an extra wait.
    if (!checkLive()) return;
    const timer = setInterval(() => {
      if (!checkLive()) clearInterval(timer);
    }, LIVE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [liveActive]);

  // Without a card guide, the preview box takes the camera's own shape (tall for a phone held upright), so the
  // whole picture shows without black bars.
  const tall = !cardGuide && videoSize !== null && videoSize.height > videoSize.width;
  const boxStyle = !cardGuide && videoSize ? { aspectRatio: `${videoSize.width} / ${videoSize.height}`, ...(tall ? { height: "min(60vh, 32rem)" } : {}) } : undefined;

  // What the reader still misses goes in the live bar, instead of "Looks good" there and the opposite below.
  const readerHint = live && !auto.failed && !auto.stopped ? auto.hint : null;

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent className={cn("tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto", cardGuide ? "card-scan tw:gap-0 tw:rounded-3xl tw:p-0 tw:sm:max-w-xl" : "tw:sm:max-w-lg")} dimParentDialog overlayClassName="tw:bg-black/35 tw:backdrop-blur-sm">
        <DialogHeader className={cardGuide ? "card-scan__header" : "tw:flex-row tw:items-start tw:gap-3"}>
          <span aria-hidden="true" className={cardGuide ? "card-scan__badge" : "tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-primary/10 tw:text-primary tw:*:[svg]:size-5"}>
            {cardGuide ? <IdCard /> : <Camera />}
          </span>
          <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1">
            <DialogTitle className={cardGuide ? "card-scan__title" : "tw:text-lg tw:font-bold"}>{title}</DialogTitle>
            <DialogDescription className={cardGuide ? "card-scan__subtitle" : undefined}>{description}</DialogDescription>
          </div>
        </DialogHeader>
        <div className={cardGuide ? "card-scan__body" : "tw:contents"}>
        {error ? (
          <p role="alert" className="tw:rounded-lg tw:border tw:border-destructive/30 tw:bg-destructive/5 tw:p-3 tw:text-sm tw:text-destructive">{error}</p>
        ) : null}
        <div
          style={boxStyle}
          className={cn(cardGuide && "card-scan__stage--card", "tw:relative tw:min-h-48 tw:overflow-hidden tw:rounded-xl tw:border tw:border-border tw:bg-black", tall ? "tw:mx-auto tw:max-w-full" : "tw:w-full", !boxStyle && "tw:aspect-video")}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            aria-label="Camera preview"
            onLoadedMetadata={(event) => {
              const { videoWidth: width, videoHeight: height } = event.currentTarget;
              if (width && height) setVideoSize({ width, height });
            }}
            className={cn("tw:absolute tw:inset-0 tw:size-full", cardGuide ? "tw:object-cover" : "tw:object-contain", mirrored && "tw:-scale-x-100", status !== "ready" && "tw:opacity-0")}
          />
          {cardGuide && status === "ready" ? (
            // ID-1 card proportions (85.6 x 54 mm); the guide is only drawn, never cropped into the photo.
            <div aria-hidden="true" className="camera-dialog__card-guide tw:pointer-events-none tw:absolute tw:inset-0 tw:grid tw:place-items-center">
              <div ref={guideRef} className="card-scan__frame card-scan__frame--card tw:aspect-[1.586] tw:w-4/5 tw:max-h-[85%]">
                <i /><i /><i /><i />
                {autoCapture && !auto.stopped ? <span className="card-scan__line" /> : null}
              </div>
            </div>
          ) : null}
          {canFlip && status === "ready" ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Flip camera"
              disabled={capturing}
              onClick={() => {
                setStatus("starting");
                setError(null);
                setAuto(AUTO_START);
                setFacing((current) => (current === "user" ? "environment" : "user"));
              }}
              className="tw:absolute tw:right-2 tw:bottom-2 tw:rounded-full"
            >
              <SwitchCamera aria-hidden="true" />
            </Button>
          ) : null}
          {status === "starting" || capturing ? (
            <div className="tw:absolute tw:inset-0 tw:grid tw:place-items-center tw:bg-black/40">
              <Spinner label={capturing ? "Capturing photo" : "Starting camera"} />
            </div>
          ) : null}
        </div>
        {cardGuide && status === "ready" && live ? (
          // Below the preview, not over it: a bar on the picture hides part of the card.
          <p role="status" aria-live="polite" className="camera-dialog__live-tip card-scan__status card-scan__status--live" data-tone={live === "good" && !readerHint ? "good" : "warning"}>
            {live !== "good" ? FRAME_TIPS[live] : auto.stopped ? FRAME_GOOD_MANUAL : readerHint ?? FRAME_GOOD}
          </p>
        ) : null}
        {autoCapture && status === "ready" ? (
          <p role="status" aria-live="polite" className={cn("camera-dialog__auto-status", cardGuide ? "card-scan__note" : "tw:text-sm tw:text-muted-foreground")}>
            {live && !auto.failed && !auto.stopped ? AUTO_WAITING : autoStatus(auto)}
          </p>
        ) : null}
        <DialogFooter showAllActions={cardGuide} className={cardGuide ? "card-scan__footer tw:m-0 tw:border-0 tw:bg-transparent tw:p-0" : undefined}>
          <Button type="button" variant="outline" onClick={close} className={cardGuide ? "card-scan__button" : undefined}>{cardGuide ? <X aria-hidden="true" /> : null}Cancel</Button>
          <Button type="button" className={cardGuide ? "card-scan__button" : undefined} loading={capturing} onClick={() => void capture()} disabled={status !== "ready" || capturing}>
            <Camera aria-hidden="true" /> Capture photo
          </Button>
        </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type TakePictureButtonProps = Omit<ComponentProps<typeof Button>, "onClick" | "children"> & {
  onCapture: (file: File) => void;
  label?: string;
  facingMode?: "user" | "environment";
  dialog?: Pick<CameraCaptureDialogProps, "cardGuide" | "mirrorFrontCamera" | "title" | "description" | "autoCapture">;
};

/** Non-submitting button that opens the shared camera dialog and returns a JPEG File to the uploader. */
export function TakePictureButton({ onCapture, label = "Take Picture", facingMode, dialog, ...rest }: TakePictureButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" {...rest} onClick={() => setOpen(true)}>
        <Camera aria-hidden="true" /> {label}
      </Button>
      {open ? (
        <CameraCaptureDialog
          open
          facingMode={facingMode}
          {...dialog}
          onClose={() => setOpen(false)}
          onCapture={(file) => {
            onCapture(file);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
