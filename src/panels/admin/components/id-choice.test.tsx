/** The scan-or-type question above the form. Values are fictional. */
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toDraft, type CustomerDraft } from "./customer-draft";
import type { CustomerIdImagePreviewState } from "./customer-preview";

const mutateAsync = vi.fn();
/** Reads that have not ended. The reader queues them, so each test ends its own. */
const open: ((result: unknown) => void)[] = [];
const sure = (value: string) => ({ value, state: "prefill" });
const card = { verification: "not_performed", quality: [], readability: { level: "good", reasons: [] }, fields: { surname: sure("SANTOS"), given_names: sure("ANA"), birth_date: sure("1995-06-21") } };
vi.mock("@/data/queries", () => ({ useScanIdPhoto: () => ({ mutateAsync, isPending: false }) }));
vi.mock("@/data/settings-queries", () => ({ useReferenceOptions: () => [] }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/shared/components/modern/app-toaster", () => ({ notify: { warning: vi.fn(), actionError: vi.fn(), info: vi.fn() } }));

const { IdReader } = await import("./id-reader");

const QUESTION = "How do you want to enter the customer's details?";

function Harness({ initial }: { initial?: Partial<CustomerDraft> }) {
  const [draft, setDraft] = useState<CustomerDraft>({ ...toDraft(), ...initial });
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState(false);
  const [shown, setShown] = useState(true);
  const preview: CustomerIdImagePreviewState = {
    value: image, fileName: image ? "id.png" : undefined, error,
    // As the page's preview does: a wrong type is refused, and the same file gives the same data URL.
    onSelect: (file) => {
      if (file.type === "text/plain") return setError("Choose a JPEG or PNG image.");
      setError(null);
      setImage(`data:image/png;base64,${file.name}`);
    },
    onClear: () => setImage(null),
  };
  return (
    <>
      <button type="button" onClick={() => setShown((now) => !now)}>step</button>
      <button type="button" onClick={() => setImage(null)}>remove</button>
      <button type="button" onClick={() => preview.onSelect(new File(["y"], "other.png", { type: "image/png" }))}>section upload</button>
      <output data-testid="photo">{image ?? "none"}</output>
      {shown ? <IdReader holder="primary" preview={preview} draft={draft} set={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} choice={{ made, markMade: () => setMade(true) }} /> : null}
      <output data-testid="draft">{JSON.stringify(draft)}</output>
    </>
  );
}

beforeEach(() => {
  mutateAsync.mockReset().mockImplementation(() => new Promise((resolve) => open.push(resolve)));
  vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => new Blob(["x"], { type: "image/png" }) })));
});
afterEach(async () => {
  // Each ended read lets the next queued one start.
  while (open.length) {
    open.splice(0).forEach((resolve) => resolve(card));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  cleanup();
  vi.unstubAllGlobals();
});

it("asks once: typing closes it, and coming back to the step does not ask again", async () => {
  render(<Harness />);
  expect(screen.getByRole("dialog", { name: QUESTION })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Type the details/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "step" }));
  fireEvent.click(screen.getByRole("button", { name: "step" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Scan ID instead" }));
  expect(screen.getByRole("dialog", { name: QUESTION })).toBeInTheDocument();
});

it("does not ask when a name is already typed", () => {
  render(<Harness initial={{ firstName: "Juan" }} />);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("goes back to the choices when the camera is closed", async () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: /Scan with camera/ }));
  await screen.findByRole("dialog", { name: "Scan the ID" });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(await screen.findByRole("dialog", { name: QUESTION })).toBeInTheDocument();
});

it("reads an uploaded photo, and typing instead ignores what the read finds", async () => {
  const { container } = render(<Harness />);
  const input = container.ownerDocument.querySelector<HTMLInputElement>(".id-reader input[type=file]")!;
  fireEvent.change(input, { target: { files: [new File(["x"], "id.png", { type: "image/png" })] } });
  expect(await screen.findByRole("dialog", { name: "Reading the ID" })).toBeInTheDocument();
  await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
  // The choices closing must not pull focus out of the pop-up that replaced them.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  expect(screen.getByRole("dialog", { name: "Reading the ID" })).toContainElement(document.activeElement as HTMLElement);
  fireEvent.click(screen.getByRole("button", { name: "Type the details instead" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("You are typing the details yourself.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Read again" })).toBeEnabled();
});

const give = (name = "id.png", type = "image/png") =>
  fireEvent.change(document.querySelector<HTMLInputElement>(".id-reader input[type=file]")!, { target: { files: [new File(["x"], name, { type })] } });
const draft = () => JSON.parse(screen.getByTestId("draft").textContent!) as CustomerDraft;
/** Ends the read that is running and waits for the reader to take it in. */
const finish = async () => {
  await waitFor(() => expect(open.length).toBeGreaterThan(0));
  await act(async () => { open.shift()!(card); });
};

it("fills the form from a photo uploaded in the pop-up", async () => {
  render(<Harness />);
  give();
  await finish();
  await waitFor(() => expect(draft().lastName).toBe("SANTOS"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("The ID was read. Check the details against the card.")).toBeInTheDocument();
});

it("fills the form from a photo taken in the pop-up", async () => {
  mutateAsync.mockResolvedValue(card);
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: {
    getUserMedia: async () => ({ getTracks: () => [{ stop() {} }], getVideoTracks: () => [{ getSettings: () => ({ facingMode: "environment" }) }] }),
    enumerateDevices: async () => [{ kind: "videoinput" }],
  } });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: async () => undefined });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1920 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1080 });
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage() {} }) });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", { configurable: true, value: (done: BlobCallback) => done(new Blob(["frame"], { type: "image/jpeg" })) });
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: /Scan with camera/ }));
  const take = await screen.findByRole("button", { name: "Capture photo" });
  await waitFor(() => expect(take).toBeEnabled());
  fireEvent.click(take);
  await waitFor(() => expect(draft().lastName).toBe("SANTOS"), { timeout: 4000 });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it.each([["the same photo", "id.png", "image/png"], ["a refused file", "id.txt", "text/plain"]])(
  "leaves no reading pop-up after %s is chosen again and the photo is removed", async (_, name, type) => {
    render(<Harness />);
    give();
    await finish();
    fireEvent.click(await screen.findByRole("button", { name: "Scan again" }));
    give(name, type);
    fireEvent.click(screen.getByRole("button", { name: "remove", hidden: true }));
    await waitFor(() => expect(screen.getByTestId("photo").textContent).toBe("none"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

it("says the details are from the earlier ID when a second scan is typed instead", async () => {
  render(<Harness />);
  give();
  await finish();
  fireEvent.click(await screen.findByRole("button", { name: "Scan again" }));
  give("second.png");
  fireEvent.click(await screen.findByRole("button", { name: "Type the details instead" }));
  expect(await screen.findByText("Check the details against the new photo")).toBeInTheDocument();
});

it("returns focus to the bar above the form when typing is chosen", async () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: /Type the details/ }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Scan ID instead" })).toHaveFocus());
});
