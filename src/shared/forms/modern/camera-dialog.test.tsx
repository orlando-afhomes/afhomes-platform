import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CameraCaptureDialog, TakePictureButton } from "./camera-dialog";

const stop = vi.fn();
const getUserMedia = vi.fn();
const streamFacing = (facingMode: string | undefined) => ({
  getTracks: () => [{ stop }],
  getVideoTracks: () => [{ getSettings: () => ({ facingMode }) }],
});

beforeEach(() => {
  stop.mockReset();
  getUserMedia.mockReset();
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: vi.fn().mockResolvedValue(undefined) });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1920 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1080 });
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: vi.fn() }) });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
    configurable: true,
    value: (callback: BlobCallback) => callback(new Blob(["camera"], { type: "image/jpeg" })),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CameraCaptureDialog", () => {
  it("explains a denied camera permission and leaves the upload fallback visible", async () => {
    getUserMedia.mockRejectedValue({ name: "NotAllowedError" });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera permission was denied");
    expect(screen.getAllByText(/upload a file instead/i).length).toBeGreaterThan(0);
  });

  it("blurs and dims the overlay and centers the starting spinner", async () => {
    getUserMedia.mockReturnValue(new Promise(() => undefined));
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} />);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(overlay?.className).toContain("tw:backdrop-blur-sm");
    expect(overlay?.className).toContain("tw:bg-black/35");

    const spinner = screen.getByLabelText("Starting camera");
    expect(spinner.parentElement?.className).toContain("tw:absolute");
    expect(spinner.parentElement?.className).toContain("tw:place-items-center");
  });

  it("captures by itself once a frame is accepted, after showing the tip for a rejected one", async () => {
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    const autoCapture = vi.fn()
      .mockResolvedValueOnce({ accepted: false, hint: "Hold the card steady." })
      .mockResolvedValueOnce({ accepted: true });
    const onCapture = vi.fn();
    const onClose = vi.fn();
    render(<CameraCaptureDialog open onClose={onClose} onCapture={onCapture} autoCapture={autoCapture} />);
    expect(await screen.findByText(/Hold the card steady/, {}, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(autoCapture).toHaveBeenCalledTimes(2);
    expect(onCapture.mock.calls[0][0]).toBe(autoCapture.mock.calls[1][0]);
    expect(stop).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  }, 10_000);

  it("shows a live tip inside the card guide and reads nothing until the picture is good", async () => {
    // A 320-wide sample: first all dark, then a crisp light card with dark print.
    let dark = true;
    const getImageData = vi.fn((_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const x = i % width, y = Math.floor(i / width);
        const v = dark ? 10 : (x % 6 < 2 && y % 5 < 3 ? 40 : 200);
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
        data[i * 4 + 3] = 255;
      }
      return { data, width, height };
    });
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: vi.fn(), getImageData, translate: vi.fn(), scale: vi.fn() }) });
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.tagName === "VIDEO" ? rect(0, 0, 960, 540) : rect(180, 81, 600, 378)) as DOMRect;
    });
    getUserMedia.mockResolvedValue(streamFacing("environment"));
    const autoCapture = vi.fn().mockResolvedValue({ accepted: true });
    const onCapture = vi.fn();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} cardGuide mirrorFrontCamera={false} autoCapture={autoCapture} />);
    expect(await screen.findByText("Too dark. Move to a brighter spot.", {}, { timeout: 3000 })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(autoCapture).not.toHaveBeenCalled();
    dark = false;
    expect(await screen.findByText("Looks good. Hold still.", {}, { timeout: 3000 })).toBeInTheDocument();
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(autoCapture).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  }, 15_000);

  it("gives a portrait camera a tall preview box without the card guide", async () => {
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1080 });
    Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1920 });
    getUserMedia.mockResolvedValue(streamFacing("environment"));
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} />);
    const video = await screen.findByLabelText("Camera preview");
    fireEvent(video, new Event("loadedmetadata"));
    await waitFor(() => expect(video.parentElement!.style.aspectRatio).toBe("1080 / 1920"));
    expect(video).toHaveClass("tw:object-contain");
  });

  it("captures a JPEG file, stops the camera, and closes", async () => {
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    const onCapture = vi.fn();
    const onClose = vi.fn();
    render(<CameraCaptureDialog open onClose={onClose} onCapture={onCapture} />);
    const captureButton = await screen.findByRole("button", { name: "Capture photo" });
    expect(captureButton.querySelector("svg")?.classList.contains("lucide-camera")).toBe(true);
    await waitFor(() => expect(captureButton).toBeEnabled());
    await userEvent.click(captureButton);
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1));
    const file = onCapture.mock.calls[0][0] as File;
    expect(file.type).toBe("image/jpeg");
    expect(file.name).toMatch(/^camera-.*\.jpg$/);
    // Asks for the camera's full quality: a default 640x480 webcam frame is too small for ID text.
    expect(getUserMedia).toHaveBeenCalledWith({ video: expect.objectContaining({ width: { ideal: 2560 }, height: { ideal: 1440 } }), audio: false });
    expect(stop).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  const cameras =(count: number) => vi.fn().mockResolvedValue(Array.from({ length: count }, () => ({ kind: "videoinput" })));

  it("mirrors the preview of a front camera and not a rear camera", async () => {
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(1) } });
    getUserMedia.mockResolvedValue(streamFacing("user"));
    const { unmount } = render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} facingMode="user" />);
    const front = await screen.findByLabelText("Camera preview");
    await waitFor(() => expect(front.className).toContain("tw:-scale-x-100"));
    unmount();

    getUserMedia.mockResolvedValue(streamFacing("environment"));
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} facingMode="environment" />);
    const rear = await screen.findByLabelText("Camera preview");
    await waitFor(() => expect(screen.getByRole("button", { name: "Capture photo" })).toBeEnabled());
    expect(rear.className).not.toContain("tw:-scale-x-100");
  });

  it("saves a mirrored photo for a front camera", async () => {
    const scale = vi.fn();
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: vi.fn(), translate: vi.fn(), scale }) });
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(1) } });
    getUserMedia.mockResolvedValue(streamFacing("user"));
    const onCapture = vi.fn();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} facingMode="user" />);
    const captureButton = await screen.findByRole("button", { name: "Capture photo" });
    await waitFor(() => expect(captureButton).toBeEnabled());
    await userEvent.click(captureButton);
    await waitFor(() => expect(onCapture).toHaveBeenCalled());
    expect(scale).toHaveBeenCalledWith(-1, 1);
  });

  it("keeps a laptop (front) camera un-mirrored for documents, in the preview and the photo", async () => {
    const scale = vi.fn();
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: vi.fn(), translate: vi.fn(), scale }) });
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(1) } });
    getUserMedia.mockResolvedValue(streamFacing("user"));
    const onCapture = vi.fn();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} mirrorFrontCamera={false} />);
    const captureButton = await screen.findByRole("button", { name: "Capture photo" });
    await waitFor(() => expect(captureButton).toBeEnabled());
    expect(screen.getByLabelText("Camera preview").className).not.toContain("tw:-scale-x-100");
    await userEvent.click(captureButton);
    await waitFor(() => expect(onCapture).toHaveBeenCalled());
    expect(scale).not.toHaveBeenCalled();
  });

  it("keeps only the card guide's area of the frame when a guide is shown", async () => {
    const drawImage = vi.fn();
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage, translate: vi.fn(), scale: vi.fn() }) });
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(1) } });
    getUserMedia.mockResolvedValue(streamFacing("environment"));
    // A 1920x1080 frame shown in a 960x540 preview (scale 0.5); the guide covers 600x378 at (180, 81).
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.tagName === "VIDEO" ? rect(0, 0, 960, 540) : rect(180, 81, 600, 378)) as DOMRect;
    });
    const onCapture = vi.fn();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} cardGuide mirrorFrontCamera={false} />);
    const captureButton = await screen.findByRole("button", { name: "Capture photo" });
    await waitFor(() => expect(captureButton).toBeEnabled());
    await userEvent.click(captureButton);
    await waitFor(() => expect(onCapture).toHaveBeenCalled());
    const [, sx, sy, sw, sh] = drawImage.mock.calls[0] as number[];
    // Guide in video pixels (360, 162, 1200x756) widened by a 6% margin on each side.
    expect(sx).toBeCloseTo(288);
    expect(sy).toBeCloseTo(116.64);
    expect(sw).toBeCloseTo(1344);
    expect(sh).toBeCloseTo(846.72);
    spy.mockRestore();
  });

  it("fills the card guide's preview with a portrait phone camera and crops the matching area", async () => {
    const drawImage = vi.fn();
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage, translate: vi.fn(), scale: vi.fn() }) });
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1080 });
    Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1920 });
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(1) } });
    getUserMedia.mockResolvedValue(streamFacing("environment"));
    // A 1080x1920 portrait frame covering a 960x540 preview (scale 960/1080, top and bottom cut off).
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.tagName === "VIDEO" ? rect(0, 0, 960, 540) : rect(180, 81, 600, 378)) as DOMRect;
    });
    const onCapture = vi.fn();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} cardGuide mirrorFrontCamera={false} />);
    expect(document.querySelector("video")).toHaveClass("tw:object-cover");
    const captureButton = await screen.findByRole("button", { name: "Capture photo" });
    await waitFor(() => expect(captureButton).toBeEnabled());
    await userEvent.click(captureButton);
    await waitFor(() => expect(onCapture).toHaveBeenCalled());
    const [, sx, sy, sw, sh] = drawImage.mock.calls[0] as number[];
    expect(sx).toBeCloseTo(162);
    expect(sy).toBeCloseTo(721.86, 1);
    expect(sw).toBeCloseTo(756);
    expect(sh).toBeCloseTo(476.28, 1);
    spy.mockRestore();
  });

  it("offers a flip button only when the device has more than one camera", async () => {
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(1) } });
    getUserMedia.mockResolvedValue(streamFacing("user"));
    const { unmount } = render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} facingMode="user" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Capture photo" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Flip camera" })).toBeNull();
    unmount();

    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(2) } });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} facingMode="user" />);
    expect(await screen.findByRole("button", { name: "Flip camera" })).toBeInTheDocument();
  });

  it("flips to the other camera and stops the old stream", async () => {
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: cameras(2) } });
    getUserMedia.mockResolvedValueOnce(streamFacing("user")).mockResolvedValueOnce(streamFacing("environment"));
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} facingMode="user" />);
    await userEvent.click(await screen.findByRole("button", { name: "Flip camera" }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    expect(getUserMedia.mock.calls[0][0].video.facingMode).toBe("user");
    expect(getUserMedia.mock.calls[1][0].video.facingMode).toBe("environment");
    expect(stop).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText("Camera preview").className).not.toContain("tw:-scale-x-100"));
  });

  it("stops the camera when cancelled", async () => {
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    const onClose = vi.fn();
    render(<CameraCaptureDialog open onClose={onClose} onCapture={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(stop).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe("CameraCaptureDialog auto capture cadence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Runs due timers and the promise callbacks between them (camera start, frame grabs, reads). */
  const flush = async (ms = 0) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };
  const start = async () => {
    for (let i = 0; i < 5; i++) await flush();
  };

  it("tries the first frame at once, sends one frame at a time, and pauses only briefly between tries", async () => {
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    const reads: Array<(verdict: { accepted: boolean }) => void> = [];
    const autoCapture = vi.fn(() => new Promise<{ accepted: boolean }>((resolve) => { reads.push(resolve); }));
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} autoCapture={autoCapture} />);
    await start();
    // No fixed wait before the first try.
    expect(autoCapture).toHaveBeenCalledTimes(1);
    // A slow read: nothing else is sent while it runs.
    await flush(5_000);
    expect(autoCapture).toHaveBeenCalledTimes(1);
    reads[0]!({ accepted: false });
    await flush(250);
    expect(autoCapture).toHaveBeenCalledTimes(1);
    await flush(100);
    expect(autoCapture).toHaveBeenCalledTimes(2);
  });

  it("keeps trying for about a minute however quick each try is, then leaves it to the Capture button", async () => {
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    const autoCapture = vi.fn().mockResolvedValue({ accepted: false, hint: "Hold the card steady." });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} autoCapture={autoCapture} />);
    await start();
    await flush(45_000);
    // Quick tries no longer use up a fixed number of tries early.
    expect(autoCapture.mock.calls.length).toBeGreaterThan(40);
    expect(screen.queryByText(/Auto capture stopped/)).toBeNull();
    await flush(20_000);
    expect(screen.getByText(/Auto capture stopped/)).toBeInTheDocument();
    const tries = autoCapture.mock.calls.length;
    await flush(10_000);
    expect(autoCapture).toHaveBeenCalledTimes(tries);
    expect(screen.getByRole("button", { name: "Capture photo" })).toBeEnabled();
  });

  it("reads as soon as the live check in the card guide sees a steady, good picture", async () => {
    // A crisp light card with dark print in every 320-wide sample.
    const getImageData = vi.fn((_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const x = i % width, y = Math.floor(i / width);
        const v = x % 6 < 2 && y % 5 < 3 ? 40 : 200;
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
        data[i * 4 + 3] = 255;
      }
      return { data, width, height };
    });
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: vi.fn(), getImageData, translate: vi.fn(), scale: vi.fn() }) });
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.tagName === "VIDEO" ? rect(0, 0, 960, 540) : rect(180, 81, 600, 378)) as DOMRect;
    });
    getUserMedia.mockResolvedValue(streamFacing("environment"));
    const autoCapture = vi.fn().mockResolvedValue({ accepted: false });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} cardGuide mirrorFrontCamera={false} autoCapture={autoCapture} />);
    await start();
    await flush(200);
    expect(autoCapture).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  /** A camera with two lenses whose card-guide sample is dark or crisp, as `picture.dark` says. */
  const liveCamera = () => {
    const picture = { dark: false };
    const getImageData = (_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const x = i % width, y = Math.floor(i / width);
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = picture.dark ? 10 : x % 6 < 2 && y % 5 < 3 ? 40 : 200;
        data[i * 4 + 3] = 255;
      }
      return { data, width, height };
    };
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: vi.fn(), getImageData, translate: vi.fn(), scale: vi.fn() }) });
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.tagName === "VIDEO" ? rect(0, 0, 960, 540) : rect(180, 81, 600, 378)) as DOMRect;
    });
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia, enumerateDevices: vi.fn().mockResolvedValue([{ kind: "videoinput" }, { kind: "videoinput" }]) } });
    getUserMedia.mockResolvedValue(streamFacing("environment"));
    return picture;
  };
  /** An autoCapture whose reads end only when the test says so. */
  const pendingReads = () => {
    const reads: Array<(verdict: { accepted: boolean }) => void> = [];
    return { reads, autoCapture: vi.fn(() => new Promise<{ accepted: boolean }>((resolve) => { reads.push(resolve); })) };
  };

  it("reads within a moment of the picture turning good again", async () => {
    const picture = liveCamera();
    picture.dark = true;
    const autoCapture = vi.fn().mockResolvedValue({ accepted: false });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} cardGuide mirrorFrontCamera={false} autoCapture={autoCapture} />);
    await start();
    await flush(1_000);
    expect(autoCapture).not.toHaveBeenCalled();
    picture.dark = false;
    // The first check still sees the jump from dark as movement; the next one is good.
    await flush(700);
    expect(autoCapture).toHaveBeenCalled();
  });

  it("shows what the reader misses in the live bar, below the preview and not over it", async () => {
    liveCamera();
    const autoCapture = vi.fn().mockResolvedValue({ accepted: false, hint: "Keep all four corners of the card in view." });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} cardGuide mirrorFrontCamera={false} autoCapture={autoCapture} />);
    await start();
    await flush(700);
    const tip = screen.getByText("Keep all four corners of the card in view.");
    expect(tip).toHaveClass("camera-dialog__live-tip");
    expect(screen.getByLabelText("Camera preview").parentElement).not.toContainElement(tip);
    expect(screen.queryByText(/Looks good/)).toBeNull();
  });

  it("does not change the tip back and forth for a picture near a limit", async () => {
    const picture = liveCamera();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} cardGuide mirrorFrontCamera={false} autoCapture={vi.fn(() => new Promise<never>(() => {}))} />);
    await start();
    const tip = () => document.querySelector(".camera-dialog__live-tip")?.textContent;
    const first = tip();
    const seen = new Set<string | undefined>();
    for (let i = 0; i < 12; i++) {
      picture.dark = !picture.dark;
      await flush(250);
      seen.add(tip());
    }
    expect([...seen]).toEqual([first]);
    picture.dark = true;
    await flush(1_000);
    expect(tip()).toBe("Too dark. Move to a brighter spot.");
  });

  it("does not use up its minute while the picture is still bad", async () => {
    const picture = liveCamera();
    picture.dark = true;
    const autoCapture = vi.fn().mockResolvedValue({ accepted: true });
    const onCapture = vi.fn();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} cardGuide mirrorFrontCamera={false} autoCapture={autoCapture} />);
    await start();
    await flush(90_000);
    expect(autoCapture).not.toHaveBeenCalled();
    expect(screen.queryByText(/Auto capture stopped/)).toBeNull();
    picture.dark = false;
    await flush(1_500);
    expect(onCapture).toHaveBeenCalledTimes(1);
  });

  it.each(["Escape", "Close", "Cancel"])("discards the frame being read when the dialog is closed with %s", async (way) => {
    liveCamera();
    const { reads, autoCapture } = pendingReads();
    const onCapture = vi.fn();
    const onClose = vi.fn();
    render(<CameraCaptureDialog open onClose={onClose} onCapture={onCapture} autoCapture={autoCapture} />);
    await start();
    expect(autoCapture).toHaveBeenCalledTimes(1);
    if (way === "Escape") fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    else fireEvent.click(screen.getByRole("button", { name: way }));
    await flush(50);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalled();
    reads[0]!({ accepted: true });
    await flush(50);
    expect(onCapture).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("discards the frame being read when the dialog is taken off the page", async () => {
    liveCamera();
    const { reads, autoCapture } = pendingReads();
    const onCapture = vi.fn();
    const { unmount } = render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} autoCapture={autoCapture} />);
    await start();
    unmount();
    reads[0]!({ accepted: true });
    await flush(50);
    expect(onCapture).not.toHaveBeenCalled();
  });

  it("sends no second frame after a flip while one is read, and ignores the old camera's frame", async () => {
    liveCamera();
    const { reads, autoCapture } = pendingReads();
    const onCapture = vi.fn();
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={onCapture} autoCapture={autoCapture} />);
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Flip camera" }));
    await start();
    await flush(2_000);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(autoCapture).toHaveBeenCalledTimes(1);
    reads[0]!({ accepted: true });
    await flush(500);
    expect(onCapture).not.toHaveBeenCalled();
    // The new camera's frames are read from then on.
    expect(autoCapture).toHaveBeenCalledTimes(2);
    reads[1]!({ accepted: true });
    await flush(50);
    expect(onCapture).toHaveBeenCalledTimes(1);
  });

  it("says when the reader fails, waits longer between tries, and stops after a few failures in a row", async () => {
    liveCamera();
    const autoCapture = vi.fn().mockResolvedValue({ accepted: false, failed: "retry", hint: "The ID reader did not answer." });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} autoCapture={autoCapture} />);
    await start();
    expect(screen.getByText("The ID reader did not answer. Trying again.")).toBeInTheDocument();
    await flush(3_000);
    expect(autoCapture.mock.calls.length).toBeLessThanOrEqual(3);
    await flush(20_000);
    expect(autoCapture).toHaveBeenCalledTimes(5);
    expect(screen.getByText("The ID reader did not answer. Auto capture stopped. Press Capture photo when the card is in the frame.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Capture photo" })).toBeEnabled();
  });

  it("keeps waiting for a busy reader, and stops at once when trying again cannot help", async () => {
    liveCamera();
    const busy = vi.fn().mockResolvedValue({ accepted: false, failed: "busy", hint: "The ID reader is busy." });
    const { unmount } = render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} autoCapture={busy} />);
    await start();
    await flush(20_000);
    expect(busy.mock.calls.length).toBeGreaterThan(5);
    expect(busy.mock.calls.length).toBeLessThanOrEqual(21);
    expect(screen.getByText("The ID reader is busy. Trying again.")).toBeInTheDocument();
    unmount();

    const refused = vi.fn().mockResolvedValue({ accepted: false, failed: "stop", hint: "You cannot do this." });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} autoCapture={refused} />);
    await start();
    await flush(10_000);
    expect(refused).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^You cannot do this\. Auto capture stopped\./)).toBeInTheDocument();
  });

  it("no longer asks to hold still once stopped, and looks again after a flip", async () => {
    liveCamera();
    const autoCapture = vi.fn().mockResolvedValue({ accepted: false, hint: "Hold the card steady." });
    render(<CameraCaptureDialog open onClose={vi.fn()} onCapture={vi.fn()} cardGuide mirrorFrontCamera={false} autoCapture={autoCapture} />);
    await start();
    await flush(500);
    expect(screen.getByText("Hold the card steady.")).toBeInTheDocument();
    await flush(70_000);
    expect(screen.getByText("Auto capture stopped. Press Capture photo when the card is in the frame.")).toBeInTheDocument();
    expect(screen.queryByText(/Hold still|Looking for a clear shot/)).toBeNull();
    expect(screen.getByText("Looks good. Press Capture photo.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Flip camera" }));
    await start();
    expect(screen.getByText("It captures by itself once the card can be read.")).toBeInTheDocument();
    expect(screen.queryByText(/Auto capture stopped/)).toBeNull();
  });
});

describe("TakePictureButton", () => {
  it("opens the camera dialog from a non-submitting button", async () => {
    getUserMedia.mockRejectedValue({ name: "NotAllowedError" });
    render(<TakePictureButton onCapture={vi.fn()} />);
    const button = screen.getByRole("button", { name: /take picture/i });
    expect(button).toHaveAttribute("type", "button");
    await userEvent.click(button);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Take a picture");
  });
});
