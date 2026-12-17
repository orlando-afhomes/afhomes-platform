import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CameraCaptureDialog, TakePictureButton } from "./camera-dialog";

const stop = vi.fn();
const getUserMedia = vi.fn();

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
    expect(stop).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  const streamFacing = (facingMode: string | undefined) => ({
    getTracks: () => [{ stop }],
    getVideoTracks: () => [{ getSettings: () => ({ facingMode }) }],
  });
  const cameras = (count: number) => vi.fn().mockResolvedValue(Array.from({ length: count }, () => ({ kind: "videoinput" })));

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
