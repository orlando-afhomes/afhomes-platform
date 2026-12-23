/** The ID reader with its real camera dialog, photo preview and mutation: reads stay pending until the test ends them. Values are fictional. */
import { StrictMode, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toDraft, type CustomerDraft } from "./customer-draft";
import { useCustomerIdImagePreview } from "./customer-preview";

type Call = { image: Blob; probe?: boolean; resolve: (result: unknown) => void; reject: (error: unknown) => void };
const calls: Call[] = [];
const send = (input: { image: Blob; probe?: boolean }) =>
  new Promise<never>((resolve, reject) => { calls.push({ ...input, resolve, reject } as unknown as Call); });
const toasts = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), actionError: vi.fn(), info: vi.fn() }));
vi.mock("@/data/queries", () => ({ useScanIdPhoto: () => useMutation({ mutationFn: send }) }));
vi.mock("@/data/settings-queries", () => ({
  useReferenceOptions: () => ["Philippine National ID", "Passport", "Driver's License", "UMID", "PhilHealth ID", "Other"].map((value) => ({ value, label: value })),
}));
vi.mock("sonner", () => ({ toast: { success: toasts.success } }));
vi.mock("@/shared/components/modern/app-toaster", () => ({ notify: { warning: toasts.warning, actionError: toasts.actionError, info: toasts.info } }));

const { IdReader } = await import("./id-reader");

const sure = (value: string) => ({ value, state: "prefill" });
const front = (surname: string, given = "JUAN", more: Record<string, string> = {}) => ({
  verification: "not_performed", quality: [], readability: { level: "good", reasons: [] }, mode: "profile",
  profile: { id: "ph.national_id.front", revision: "1", detected: "match", enabled: true },
  fields: Object.fromEntries(Object.entries({
    surname, given_names: given, birth_date: "1990-01-02", id_number: "1234-5678-9012-3456", id_type: "Philippine National ID", ...more,
  }).map(([key, value]) => [key, sure(value)])),
});
const unclear = { ...front("SANTOS"), quality: ["blur"], readability: { level: "poor", reasons: [] } };

/** What the page around the reader does: pick or remove the photo, leave the step, and type. */
let page: { preview: ReturnType<typeof useCustomerIdImagePreview>; show: (shown: boolean) => void; type: (values: Partial<CustomerDraft>) => void };
function Page() {
  const [draft, setDraft] = useState<CustomerDraft>(toDraft());
  const [shown, show] = useState(true);
  const preview = useCustomerIdImagePreview();
  useEffect(() => { page = { preview, show, type: (values) => setDraft((current) => ({ ...current, ...values })) }; }, [preview]);
  return (
    <>
      {shown ? <IdReader holder="primary" preview={preview} draft={draft} set={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} /> : null}
      <output data-testid="draft">{JSON.stringify(draft)}</output>
      <output data-testid="photo">{preview.value ?? "none"}</output>
    </>
  );
}
const draft = () => JSON.parse(screen.getByTestId("draft").textContent!) as CustomerDraft;
const saved = () => screen.getByTestId("photo").textContent !== "none";
const status = () => document.querySelector(".id-reader span[aria-live]")?.textContent ?? "";
const wait = (ms = 100) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const until = async (done: () => boolean) => { for (let i = 0; i < 60 && !done(); i++) await wait(50); };
const end = async (n: number, result: unknown) => { calls[n]!.resolve(result); await wait(); };
let photos = 0;
/** Every photo has its own content and size, as two real photos do. */
const choose = async () => {
  photos += 1;
  const before = screen.getByTestId("photo").textContent;
  act(() => page.preview.onSelect(new File(["p".repeat(500 + photos)], "id.jpg", { type: "image/jpeg" })));
  await until(() => screen.getByTestId("photo").textContent !== before);
  await wait();
};
const openCamera = async () => {
  fireEvent.click(screen.getByRole("button", { name: /with the camera/ }));
  await until(() => calls.length > 0);
};

beforeEach(() => {
  calls.length = 0;
  Object.values(toasts).forEach((mock) => mock.mockReset());
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: {
    getUserMedia: async () => ({ getTracks: () => [{ stop() {} }], getVideoTracks: () => [{ getSettings: () => ({ facingMode: "environment" }) }] }),
    enumerateDevices: async () => [{ kind: "videoinput" }],
  } });
  vi.stubGlobal("fetch", async (url: string) => ({ blob: async () => new Blob([Uint8Array.from(atob(url.split(",")[1]!), (c) => c.charCodeAt(0))]) }));
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: async () => undefined });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1920 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1080 });
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage() {}, translate() {}, scale() {} }) });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", { configurable: true, value: (done: BlobCallback) => done(new Blob(["f".repeat(10 + ++photos)], { type: "image/jpeg" })) });
  // Strict mode, as in development, runs every effect twice: a photo must still be read once.
  render(<StrictMode><QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider></StrictMode>);
});
afterEach(async () => {
  // Every read ends, so none is left waiting for its turn in the next test.
  for (let i = 0; i < calls.length; i++) {
    calls[i]!.reject(new Error("test over"));
    await wait(20);
  }
  cleanup();
  vi.unstubAllGlobals();
});

it("reads a photo taken with the button once the frame being read is done, and only then says it filled the form", async () => {
  await openCamera();
  fireEvent.click(screen.getByRole("button", { name: "Capture photo" }));
  await wait(200);
  expect(saved()).toBe(true);
  // The server reads one photo per person at a time.
  expect(calls).toHaveLength(1);
  expect(status()).toMatch(/^Reading/);
  await end(0, unclear);
  expect(calls.map((call) => call.probe ?? false)).toEqual([true, false]);
  await end(1, front("DELA CRUZ"));
  expect(draft().lastName).toBe("DELA CRUZ");
  expect(status()).toMatch(/^The ID was read/);
});

it("reads the photo that replaced another, and never fills from the first one", async () => {
  await choose();
  await choose();
  expect(calls).toHaveLength(1);
  await end(0, front("SANTOS"));
  expect(draft().lastName).toBe("");
  expect(calls).toHaveLength(2);
  await end(1, front("REYES", "MARIA"));
  expect(draft()).toMatchObject({ lastName: "REYES", firstName: "MARIA" });
  expect(toasts.success).toHaveBeenCalledTimes(1);
});

it("skips a waiting photo that was replaced before its turn", async () => {
  await choose();
  await choose();
  await choose();
  await end(0, front("SANTOS"));
  await end(1, front("REYES", "MARIA"));
  expect(calls).toHaveLength(2);
  expect(draft().lastName).toBe("REYES");
});

it("fills nothing from a photo that was removed while it was read", async () => {
  await choose();
  act(() => page.preview.onClear());
  await wait();
  await end(0, front("DELA CRUZ"));
  expect(draft().lastName).toBe("");
  expect(toasts.success).not.toHaveBeenCalled();
  // The next photo is read fresh.
  await choose();
  await end(1, front("REYES"));
  expect(draft().lastName).toBe("REYES");
});

it("saves and fills nothing when the camera is closed while a matching frame is read", async () => {
  await openCamera();
  await end(0, front("DELA CRUZ"));
  await until(() => calls.length > 1);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await wait(200);
  await end(1, front("DELA CRUZ"));
  expect(saved()).toBe(false);
  expect(draft().lastName).toBe("");
});

it.each([["during", false], ["after", true]])("uses the running read when the step is shown again %s it", async (_when, finished) => {
  await choose();
  expect(calls).toHaveLength(1);
  act(() => page.show(false));
  await wait();
  if (finished) await end(0, { ...front("DELA CRUZ"), fields: { ...front("DELA CRUZ").fields, surname: { value: "DELA CRUZ", state: "review", reason: "conflict" } } });
  act(() => page.show(true));
  await wait();
  expect(calls).toHaveLength(1);
  if (!finished) await end(0, { ...front("DELA CRUZ"), fields: { ...front("DELA CRUZ").fields, surname: { value: "DELA CRUZ", state: "review", reason: "conflict" } } });
  expect(draft().firstName).toBe("JUAN");
  // Its choices show on the step that is on screen.
  expect(screen.getByRole("button", { name: /Use “DELA CRUZ”/ })).toBeInTheDocument();
  expect(toasts.success).toHaveBeenCalledTimes(1);
  expect(toasts.actionError).not.toHaveBeenCalled();
});

it("clears what it filled from another person's card, and keeps what staff typed or changed", async () => {
  await choose();
  await end(0, front("DELA CRUZ", "JUAN", { middle_name: "SANTOS", sex: "M", nationality: "FILIPINO", address: "12 SAMPLE ST, DILA, CITY OF SANTA ROSA, LAGUNA" }));
  expect(draft()).toMatchObject({ middleName: "SANTOS", gender: "Male", citizenship: "Filipino" });
  expect(draft().address.province).toBe("Laguna");
  act(() => page.type({ gender: "Female", tinNumber: "123-456-789" }));
  await choose();
  await end(1, front("REYES", "MARIA", { birth_date: "1991-03-04", id_number: "9876-5432-1098-7654" }));
  expect(draft()).toMatchObject({ firstName: "MARIA", lastName: "REYES", middleName: "", gender: "Female", tinNumber: "123-456-789", citizenship: "", citizenshipCodes: [] });
  expect(draft().address).toEqual({ street: "", province: "", city: "", barangay: "", postalCode: "" });
});

it("clears what staff took from another person's card, and keeps it when the same card is read again", async () => {
  const doubted = (surname: string, given: string, more = {}) => {
    const card = front(surname, given, more);
    return { ...card, fields: { ...card.fields, surname: { value: surname, state: "review", reason: "name_misread" }, given_names: { value: given, state: "review", reason: "name_misread" } } };
  };
  const take = async (value: string) => { fireEvent.click(screen.getByRole("button", { name: new RegExp(`Use “${value}”`) })); await wait(); };
  await choose();
  await end(0, doubted("DELA CRUZ", "JUAN"));
  await take("DELA CRUZ");
  await take("JUAN");
  await choose();
  await end(1, front("DELA CRUZ", "JUAM"));
  expect(draft()).toMatchObject({ lastName: "DELA CRUZ", firstName: "JUAN" });
  await choose();
  await end(2, doubted("REYES", "MARIA", { birth_date: "1991-03-04", id_number: "9876-5432-1098-7654" }));
  expect(draft()).toMatchObject({ lastName: "", firstName: "", dateOfBirth: "1991-03-04" });
  expect(screen.getByRole("button", { name: /Use “REYES”/ })).toBeInTheDocument();
});

describe("another card of the same person", () => {
  const card = (type: string, number: string, state = "prefill") => {
    const read = front("DELA CRUZ", "JUAN", { birth_date: "1990-01-02" });
    return { ...read, fields: { ...read.fields, id_type: { value: type, state: "prefill" }, id_number: { value: number, state, ...(state === "review" ? { reason: "number_misread" } : {}) } } };
  };
  const PHILHEALTH = card("PhilHealth ID", "98-765432109-8");

  it("replaces a number staff took from the earlier card together with its type", async () => {
    await choose();
    await end(0, card("UMID", "1234-5678901-2", "review"));
    fireEvent.click(screen.getByRole("button", { name: /Use “1234-5678901-2”/ }));
    await wait();
    expect(draft()).toMatchObject({ governmentIdType: "UMID", governmentIdNumber: "1234-5678901-2" });
    await choose();
    await end(1, PHILHEALTH);
    expect(draft()).toMatchObject({ governmentIdType: "PhilHealth ID", governmentIdNumber: "98-765432109-8" });
  });

  it("clears that number when the new card's own number is in doubt", async () => {
    await choose();
    await end(0, card("UMID", "1234-5678901-2", "review"));
    fireEvent.click(screen.getByRole("button", { name: /Use “1234-5678901-2”/ }));
    await wait();
    await choose();
    await end(1, card("PhilHealth ID", "98-765432109-8", "review"));
    expect(draft()).toMatchObject({ governmentIdType: "PhilHealth ID", governmentIdNumber: "" });
    expect(screen.getByRole("button", { name: /Use “98-765432109-8”/ })).toBeInTheDocument();
  });

  it("keeps a number staff typed with the type it was typed for, and offers the new card's", async () => {
    await choose();
    await end(0, card("UMID", "1234-5678901-2", "review"));
    act(() => page.type({ governmentIdNumber: "1234-5678901-2" }));
    await choose();
    await end(1, PHILHEALTH);
    expect(draft()).toMatchObject({ governmentIdType: "UMID", governmentIdNumber: "1234-5678901-2" });
    for (const value of ["PhilHealth ID", "98-765432109-8"]) expect(screen.getByRole("button", { name: new RegExp(`Use “${value}”`) })).toBeInTheDocument();
  });

  it("replaces the reader's own number even after another type choice regrouped it", async () => {
    await choose();
    await end(0, card("UMID", "1234-5678901-2"));
    act(() => page.type({ governmentIdType: "PhilHealth ID", governmentIdNumber: "12-345678901-2" }));
    await choose();
    await end(1, PHILHEALTH);
    expect(draft()).toMatchObject({ governmentIdType: "PhilHealth ID", governmentIdNumber: "98-765432109-8" });
  });
});

it("keeps what it filled when the same card is read again and gives less", async () => {
  await choose();
  await end(0, front("DELA CRUZ", "JUAN", { middle_name: "SANTOS" }));
  await choose();
  await end(1, front("DELA CRUS", "JUAN"));
  expect(draft()).toMatchObject({ lastName: "DELA CRUS", middleName: "SANTOS" });
});

it("drops the old card's number when the same person's other card gives a new type but no number", async () => {
  await choose();
  await end(0, front("DELA CRUZ", "JUAN", { middle_name: "SANTOS" }));
  await choose();
  const passport = front("DELA CRUZ", "JUAN", { id_type: "Philippine Passport" });
  delete passport.fields.id_number;
  await end(1, { ...passport, fields: { ...passport.fields, address: sure("12 SAMPLE ST") } });
  expect(draft()).toMatchObject({ governmentIdType: "Passport", governmentIdNumber: "", middleName: "SANTOS" });
});

it("says what happened when the photo was not clear or could not be read", async () => {
  await choose();
  await end(0, unclear);
  expect(status()).toBe("Nothing was filled in from this photo. Scan the ID again, or type the details.");
  await choose();
  calls[1]!.reject(new Error("offline"));
  await wait();
  expect(status()).toBe("The photo could not be read. Press Read again, or type the details.");
  // A failed photo is not sent again by itself.
  await wait(300);
  expect(calls).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Read again" }));
  await wait();
  expect(status()).toMatch(/^Reading/);
  await end(2, front("DELA CRUZ"));
  expect(draft().lastName).toBe("DELA CRUZ");
});
