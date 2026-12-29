import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatCardCode } from "@/modules/customer-portal/card-code";
import { CardScanDialog } from "./scan-dialog";

const CODE = formatCardCode("0f8fad5b-d9cb-469f-a165-70867728950e", "a".repeat(32));

type Callback = (result: { getText: () => string } | undefined) => void;
const reader = vi.hoisted(() => ({ decode: vi.fn(), stop: vi.fn(), image: vi.fn() }));
vi.mock("@zxing/browser", () => ({ BrowserQRCodeReader: class { decodeFromStream = reader.decode; decodeFromImageUrl = reader.image; } }));

const stopTrack = vi.fn();
const getUserMedia = vi.fn();
const stream = { getTracks: () => [{ stop: stopTrack }], getVideoTracks: () => [{ getSettings: () => ({ facingMode: "environment" }) }] };
/** Hands one picture's result to the reader's callback. */
const read = (text: string) => act(async () => { (reader.decode.mock.calls[0][2] as Callback)({ getText: () => text }); });

beforeEach(() => {
  vi.clearAllMocks();
  getUserMedia.mockResolvedValue(stream);
  reader.decode.mockResolvedValue({ stop: reader.stop });
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("CardScanDialog", () => {
  it("prefers the rear camera, sends a card code once and stops the camera", async () => {
    const onScan = vi.fn();
    const onClose = vi.fn();
    render(<CardScanDialog onScan={onScan} onClose={onClose} />);
    expect(await screen.findByText(/Looking for the QR code/)).toBeInTheDocument();
    expect(getUserMedia.mock.calls[0][0].video.facingMode).toEqual({ ideal: "environment" });

    await read(CODE);
    await read(CODE);
    expect(onScan.mock.calls).toEqual([[CODE]]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(reader.stop).toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();
  });

  it("keeps looking after another kind of QR code", async () => {
    const onScan = vi.fn();
    render(<CardScanDialog onScan={onScan} onClose={vi.fn()} />);
    await screen.findByText(/Looking for the QR code/);
    await read("https://example.test");
    expect(screen.getByText(/not an AFhomes card QR code/)).toBeInTheDocument();
    expect(onScan).not.toHaveBeenCalled();
    expect(stopTrack).not.toHaveBeenCalled();
  });

  it("reads an uploaded QR picture, and explains a picture without a card code", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:qr", revokeObjectURL: vi.fn() }));
    const onScan = vi.fn();
    render(<CardScanDialog onScan={onScan} onClose={vi.fn()} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "qr.png", { type: "image/png" });

    reader.image.mockRejectedValueOnce(new Error("none"));
    await userEvent.upload(input, file);
    expect(await screen.findByRole("alert")).toHaveTextContent("No QR code was found");

    reader.image.mockResolvedValueOnce({ getText: () => CODE });
    await userEvent.upload(input, file);
    await waitFor(() => expect(onScan.mock.calls).toEqual([[CODE]]));
  });

  it("stops the camera when the dialog goes away", async () => {
    const view = render(<CardScanDialog onScan={vi.fn()} onClose={vi.fn()} />);
    await screen.findByText(/Looking for the QR code/);
    view.unmount();
    expect(reader.stop).toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();
  });

  it("stops a camera that starts only after the dialog was closed", async () => {
    let allow: (value: typeof stream) => void = () => undefined;
    getUserMedia.mockReturnValue(new Promise((resolve) => { allow = resolve; }));
    const view = render(<CardScanDialog onScan={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    view.unmount();
    await act(async () => allow(stream));
    expect(stopTrack).toHaveBeenCalled();
    expect(reader.decode).not.toHaveBeenCalled();
  });

  it.each([["NotAllowedError", /not allowed/], ["NotFoundError", /No camera was found/]])("explains %s, shows the way out and can try again", async (name, text) => {
    getUserMedia.mockRejectedValueOnce({ name });
    render(<CardScanDialog onScan={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByText(/search by name, or use a hand scanner/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText(/Looking for the QR code/)).toBeInTheDocument();
  });

  it("explains a browser without camera support", async () => {
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: undefined });
    render(<CardScanDialog onScan={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No camera was found");
  });
});
