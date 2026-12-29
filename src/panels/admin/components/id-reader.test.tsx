import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/data/http/client";
import type { ScanResult } from "@/modules/ocr/types";
import { toDraft, type CustomerDraft } from "./customer-draft";
import type { CustomerIdImagePreviewState } from "./customer-preview";

const mutateAsync = vi.fn();
const toastSuccess = vi.fn();
const warning = vi.fn();
const actionError = vi.fn();
const info = vi.fn();

vi.mock("@/data/queries", () => ({ useScanIdPhoto: () => ({ mutateAsync, isPending: false }) }));
vi.mock("@/data/settings-queries", () => ({
  useReferenceOptions: () => ["Philippine National ID", "Passport", "Driver's License", "Other"].map((value) => ({ value, label: value })),
}));
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args) } }));
vi.mock("@/shared/components/modern/app-toaster", () => ({
  notify: { warning: (...args: unknown[]) => warning(...args), actionError: (...args: unknown[]) => actionError(...args), info: (...args: unknown[]) => info(...args) },
}));
// The real camera button still renders; the test keeps its auto-capture check to hand it frames directly.
type AutoCheck = (file: File) => Promise<{ accepted: boolean; hint?: string }>;
const camera: { autoCapture?: AutoCheck } = {};
vi.mock("@/shared/forms/modern", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/forms/modern")>();
  return {
    ...actual,
    TakePictureButton: (props: Parameters<typeof actual.TakePictureButton>[0]) => {
      camera.autoCapture = props.dialog?.autoCapture;
      return actual.TakePictureButton(props);
    },
  };
});

const { IdReader } = await import("./id-reader");

// Each test uses its own photo: the reader remembers the last photo per holder across step changes.
let photoCount = 0;
const newPhoto = () => `data:image/png;base64,photo${++photoCount}`;
const onSelect = vi.fn();
const preview = (value: string | null): CustomerIdImagePreviewState =>
  ({ value, fileName: value ? "id.png" : undefined, error: null, onSelect, onClear: vi.fn() });

/** A clear read where the engine was unsure of every value (the case that used to fill nothing). */
const clearRead: ScanResult = {
  verification: "not_performed",
  quality: [],
  readability: { level: "good", reasons: [] },
  fields: {
    given_names: { value: "ANA MARIA", state: "review", reason: "ambiguous_split" },
    surname: { value: "SANTOS", state: "review", reason: "second_reading" },
    birth_date: { value: "1995-06-21", state: "review", reason: "low_confidence" },
  },
};
const blurred: ScanResult = { ...clearRead, quality: ["blur"] };

/** The harness prints the form state so the test reads it the way the page holds it. */
const latest = (): CustomerDraft => JSON.parse(screen.getByTestId("draft").textContent ?? "{}") as CustomerDraft;
function Harness({ initial, photo, holder = "primary" }: { initial?: Partial<CustomerDraft>; photo: string | null; holder?: "primary" | "supplementary" }) {
  const [draft, setDraft] = useState<CustomerDraft>({ ...toDraft(), ...initial });
  const set = <K extends keyof CustomerDraft>(key: K, value: CustomerDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  return (
    <>
      <IdReader holder={holder} preview={preview(photo)} draft={draft} set={set} />
      <output data-testid="draft">{JSON.stringify(draft)}</output>
    </>
  );
}

beforeEach(() => {
  mutateAsync.mockReset().mockResolvedValue(clearRead);
  onSelect.mockReset();
  toastSuccess.mockReset();
  warning.mockReset();
  actionError.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => new Blob(["x"], { type: "image/png" }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers Scan ID before any photo and hands the chosen photo to the Government ID image", () => {
  const { container } = render(<Harness photo={null} />);
  expect(screen.getByRole("button", { name: "Scan the customer's ID with the camera" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Scan the customer's ID from a photo file" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: /Read again/i })).toBeNull();
  const input = container.querySelector<HTMLInputElement>(".id-reader input[type=file]")!;
  const file = new File(["x"], "id.jpg", { type: "image/jpeg" });
  fireEvent.change(input, { target: { files: [file] } });
  expect(onSelect).toHaveBeenCalledWith(file);
  expect(mutateAsync).not.toHaveBeenCalled();
});

it("reads a newly chosen photo at once and fills a clear read without asking", async () => {
  render(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(latest().firstName).toBe("ANA MARIA"));
  expect(latest().lastName).toBe("SANTOS");
  expect(latest().dateOfBirth).toBe("1995-06-21");
  expect(mutateAsync).toHaveBeenCalledTimes(1);
  expect(toastSuccess).toHaveBeenCalledWith("Filled 3 fields from the ID.", expect.anything());
  expect(screen.queryByRole("button", { name: /^Use / })).toBeNull();
});

it("fills nothing from an unclear photo and says how to retake it", async () => {
  mutateAsync.mockResolvedValue(blurred);
  render(<Harness photo={newPhoto()} />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/photo is not clear/i);
  expect(alert).toHaveTextContent(/Hold the card steady/i);
  expect(latest().firstName).toBe("");
  expect(warning).toHaveBeenCalledWith("The photo is not clear. Nothing was filled in.", expect.any(String));
  expect(toastSuccess).not.toHaveBeenCalled();
});

it("fills a real ID front despite glare, offering only the doubted values", async () => {
  mutateAsync.mockResolvedValue({ ...clearRead, quality: ["glare"], mode: "profile", profile: { id: "ph.lto.drivers_license.front", revision: "1", detected: "match", enabled: true } });
  render(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(latest().firstName).toBe("ANA MARIA"));
  expect(latest().lastName).toBe("SANTOS");
  expect(latest().dateOfBirth).toBe(""); // low_confidence under glare: offered, not filled
  expect(screen.getByRole("button", { name: /Use “1995-06-21”/ })).toBeInTheDocument();
  expect(toastSuccess).toHaveBeenCalledWith("Filled 2 fields from the ID. 1 needs your choice.", { description: expect.stringMatching(/glare/i) });
});

it("keeps what staff typed and offers the card's different value", async () => {
  render(<Harness photo={newPhoto()} initial={{ lastName: "REYES" }} />);
  await waitFor(() => expect(latest().firstName).toBe("ANA MARIA"));
  expect(latest().lastName).toBe("REYES");
  expect(toastSuccess).toHaveBeenCalledWith("Filled 2 fields from the ID. 1 needs your choice.", expect.anything());
  fireEvent.click(screen.getByRole("button", { name: /Use “SANTOS”/ }));
  expect(latest().lastName).toBe("SANTOS");
});

it("says that nothing new was filled when every value was already there", async () => {
  render(<Harness photo={newPhoto()} initial={{ firstName: "ANA", lastName: "REYES", dateOfBirth: "1990-01-01" }} />);
  await waitFor(() => expect(info).toHaveBeenCalledWith("Nothing new was filled from the ID. 3 need your choice.", expect.any(String)));
  expect(toastSuccess).not.toHaveBeenCalled();
});

it("lets a new read replace what the reader filled, but not what staff typed", async () => {
  render(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(latest().firstName).toBe("ANA MARIA"));
  mutateAsync.mockResolvedValue({ ...clearRead, fields: { ...clearRead.fields, given_names: { value: "ANNA MARIA", state: "prefill" } } });
  fireEvent.click(screen.getByRole("button", { name: /Read again/i }));
  await waitFor(() => expect(latest().firstName).toBe("ANNA MARIA"));
  expect(screen.queryByRole("button", { name: /^Use / })).toBeNull();
});

it("writes only the extra cardholder's fields for the supplementary holder", async () => {
  render(<Harness holder="supplementary" photo={newPhoto()} />);
  await waitFor(() => expect(latest().secFirstName).toBe("ANA MARIA"));
  expect(latest().firstName).toBe("");
  expect(latest().secLastName).toBe("SANTOS");
});

it("does not read the same photo again when the step is shown again", async () => {
  const photo = newPhoto();
  render(<Harness photo={photo} />);
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
  cleanup();
  render(<Harness photo={photo} />);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(mutateAsync).toHaveBeenCalledTimes(1);
});

it("reports a failed read and never claims the ID was verified", async () => {
  mutateAsync.mockRejectedValueOnce(new Error("busy"));
  render(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(actionError).toHaveBeenCalledWith(expect.any(Error), "The ID photo could not be read."));
  cleanup();
  render(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
  expect(document.body.textContent ?? "").not.toMatch(/verif/i);
  expect(JSON.stringify(toastSuccess.mock.calls)).not.toMatch(/verif/i);
});

/** A clear camera-frame read with a full ID front (name, birth date, ID number), so it can be accepted. */
const frontRead = (surname: string): ScanResult => ({
  ...clearRead,
  mode: "profile",
  profile: { id: "ph.national_id.front", revision: "1", detected: "match", enabled: true },
  fields: {
    given_names: { value: "JUAN", state: "prefill" },
    surname: { value: surname, state: "prefill" },
    birth_date: { value: "1990-01-02", state: "prefill" },
    id_number: { value: "1234-5678-9012-3456", state: "prefill" },
    id_type: { value: "Philippine National ID", state: "prefill" },
  },
});
const frame = (n: number) => new File([`frame${n}`], `frame${n}.jpg`, { type: "image/jpeg" });

it("asks for the quick probe read for camera frames and the full read for a chosen photo", async () => {
  mutateAsync.mockResolvedValue(frontRead("DELA CRUZ"));
  render(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
  expect(mutateAsync.mock.calls[0]![0]).toEqual({ image: expect.any(Blob) });
  await camera.autoCapture!(frame(1));
  expect(mutateAsync.mock.calls[1]![0]).toEqual({ image: expect.any(File), probe: true });
});

it("accepts a camera frame when it matches either of the last two clear frames", async () => {
  render(<Harness photo={null} />);
  const check = camera.autoCapture!;
  mutateAsync.mockResolvedValueOnce(frontRead("DELA CRUZ"));
  expect(await check(frame(1))).toMatchObject({ accepted: false });
  // One misread frame in between does not reset the count.
  mutateAsync.mockResolvedValueOnce(frontRead("DELA CRUS"));
  expect(await check(frame(2))).toMatchObject({ accepted: false });
  mutateAsync.mockResolvedValueOnce(frontRead("DELA CRUZ"));
  expect(await check(frame(3))).toEqual({ accepted: true });
});

it("still needs two separate frames to agree, and forgets frames older than the last two clear ones", async () => {
  render(<Harness photo={null} />);
  const check = camera.autoCapture!;
  mutateAsync.mockResolvedValueOnce(frontRead("DELA CRUZ"));
  expect(await check(frame(1))).toMatchObject({ accepted: false });
  mutateAsync.mockResolvedValueOnce(frontRead("SANTOS"));
  expect(await check(frame(2))).toMatchObject({ accepted: false });
  mutateAsync.mockResolvedValueOnce(frontRead("REYES"));
  expect(await check(frame(3))).toMatchObject({ accepted: false });
  // DELA CRUZ is now three clear frames back: no longer a match.
  mutateAsync.mockResolvedValueOnce(frontRead("DELA CRUZ"));
  expect(await check(frame(4))).toMatchObject({ accepted: false });
  // An unclear frame is not a clear frame: it neither matches nor pushes the earlier ones out.
  mutateAsync.mockResolvedValueOnce(blurred);
  expect(await check(frame(5))).toMatchObject({ accepted: false });
  mutateAsync.mockResolvedValueOnce(frontRead("REYES"));
  expect(await check(frame(6))).toEqual({ accepted: true });
  // After an accepted frame the count starts over.
  mutateAsync.mockResolvedValueOnce(frontRead("REYES"));
  expect(await check(frame(7))).toMatchObject({ accepted: false });
});

it("reuses the accepted camera frame's read for the saved photo instead of reading it again", async () => {
  const accepted = new File(["frame-ok"], "frame.jpg", { type: "image/jpeg" });
  vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => accepted })));
  const { rerender } = render(<Harness photo={null} />);
  mutateAsync.mockResolvedValue(frontRead("DELA CRUZ"));
  await camera.autoCapture!(frame(1));
  expect(await camera.autoCapture!(accepted)).toEqual({ accepted: true });
  rerender(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(latest().lastName).toBe("DELA CRUZ"));
  expect(mutateAsync).toHaveBeenCalledTimes(2);
});

it("only offers what the two matching camera frames read differently, and fills the rest", async () => {
  const saved = new File(["frame-ok"], "frame.jpg", { type: "image/jpeg" });
  vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => saved })));
  const read = (middle: string, street: string): ScanResult => {
    const front = frontRead("DELA CRUZ");
    return { ...front, fields: { ...front.fields, middle_name: { value: middle, state: "prefill" }, sex: { value: "M", state: "prefill" }, address: { value: `${street}, DILA, CITY OF SANTA ROSA, LAGUNA`, state: "prefill" } } };
  };
  const { rerender } = render(<Harness photo={null} />);
  mutateAsync.mockResolvedValueOnce(read("SANTOS", "128 SAMPLE ST"));
  await camera.autoCapture!(frame(1));
  mutateAsync.mockResolvedValueOnce(read("SANTDS", "123 SAMPLE ST"));
  expect(await camera.autoCapture!(saved)).toEqual({ accepted: true });
  rerender(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(latest().lastName).toBe("DELA CRUZ"));
  expect(latest()).toMatchObject({ middleName: "", gender: "Male", address: { street: "", barangay: "Dila", province: "Laguna" } });
  for (const value of ["SANTDS", "123 SAMPLE ST"]) expect(screen.getByRole("button", { name: new RegExp(`Use “${value}”`) })).toBeInTheDocument();
});

it("reads the saved photo in full when it is not the accepted frame's own photo", async () => {
  const accepted = new File(["frame-ok"], "frame.jpg", { type: "image/jpeg" });
  vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => new Blob(["another, larger photo"], { type: "image/jpeg" }) })));
  const { rerender } = render(<Harness photo={null} />);
  mutateAsync.mockResolvedValue(frontRead("DELA CRUZ"));
  await camera.autoCapture!(frame(1));
  expect(await camera.autoCapture!(accepted)).toEqual({ accepted: true });
  mutateAsync.mockResolvedValue(frontRead("REYES"));
  rerender(<Harness photo={newPhoto()} />);
  await waitFor(() => expect(latest().lastName).toBe("REYES"));
  expect(mutateAsync).toHaveBeenCalledTimes(3);
});

it("rejects a clear frame without the ID number, and an unclear frame with every main detail, each with its own hint", async () => {
  render(<Harness photo={null} />);
  const check = camera.autoCapture!;
  // Clear, with a name and a birth date only: never accepted, however often it is read the same.
  for (const n of [1, 2]) expect(await check(frame(n))).toEqual({ accepted: false, hint: "Show the whole front of the card, with the name and ID number in view." });
  const front = frontRead("DELA CRUZ");
  const doubted = { state: "review" as const, reason: "name_misread" };
  mutateAsync.mockResolvedValue({ ...front, fields: { ...front.fields, surname: { value: "DELA CRUZ", ...doubted }, given_names: { value: "JUAN", ...doubted } } });
  expect(await check(frame(5))).toEqual({ accepted: false, hint: "The name is not clear yet. Tilt the card a little, away from the light." });
  mutateAsync.mockResolvedValue({ ...frontRead("DELA CRUZ"), readability: { level: "partial", reasons: ["card_small"] } });
  for (const n of [3, 4]) expect(await check(frame(n))).toEqual({ accepted: false, hint: "Move closer so the card fills most of the photo." });
});

it.each([
  [new ApiRequestError(429, "scanner_busy", "The ID reader is busy. Try again in a few seconds."), { failed: "busy", hint: "The ID reader is busy." }],
  [new ApiRequestError(429, "scan_in_progress", "An ID photo is already being read."), { failed: "busy", hint: "The ID reader is busy." }],
  [new ApiRequestError(403, "forbidden", "You do not have access to this action."), { failed: "stop", hint: "You do not have access to this action." }],
  [new ApiRequestError(500, "internal_error", "Something went wrong. Try again."), { failed: "retry", hint: "The ID reader did not answer." }],
  [new ApiRequestError(422, "unreadable_image", "This photo could not be opened."), { failed: "retry", hint: "The ID reader did not answer." }],
  [new TypeError("Failed to fetch"), { failed: "retry", hint: "The ID reader did not answer." }],
])("tells the camera why a frame could not be read: %s", async (error, expected) => {
  render(<Harness photo={null} />);
  mutateAsync.mockRejectedValue(error);
  expect(await camera.autoCapture!(frame(1))).toEqual({ accepted: false, ...expected });
});

it("opens the camera scanner with the card guide from the top bar", async () => {
  render(<Harness photo={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Scan the customer's ID with the camera" }));
  expect(await screen.findByRole("dialog", { name: "Scan the ID" })).toBeInTheDocument();
  // jsdom has no camera: the dialog falls back to the upload advice instead of failing.
  expect(await screen.findByText(/Upload a file instead/i)).toBeInTheDocument();
});

it("never reads a photo added in the Government ID image box", async () => {
  render(<IdReader holder="primary" preview={{ ...preview(newPhoto()), manual: true }} draft={toDraft()} set={vi.fn()} />);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(mutateAsync).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /Read again/i })).toBeNull();
});
