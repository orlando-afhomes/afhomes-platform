"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ImageUp, RotateCw, ScanLine, TriangleAlert, X } from "lucide-react";
import { ApiRequestError } from "@/data/http/client";
import { useScanIdPhoto } from "@/data/queries";
import { useReferenceOptions } from "@/data/settings-queries";
import { toCustomerDraftPatch, type DraftFields, type DraftFill, type DraftPatch, type Holder, type Suggestion } from "@/modules/ocr/draft-patch";
import { checkRead, fieldLabel, frontEvidence, readSignature, reasonText } from "@/modules/ocr/scan-messages";
import type { ScanResult } from "@/modules/ocr/types";
import { listBarangays, listCities, listProvinces, postalFor } from "@/shared/data/philippine-locations";
import { manilaToday } from "@/shared/lib/dates";
import { notify } from "@/shared/components/modern/app-toaster";
import type { AddressValue } from "@/shared/forms/types";
import { CameraCaptureDialog, TakePictureButton } from "@/shared/forms/modern";
import type { AutoCaptureVerdict } from "@/shared/forms/modern/camera-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type { CustomerIdImagePreviewState } from "./customer-preview";
import type { CustomerDraft, SetDraft } from "./customer-draft";
import { IdChoiceDialog, IdReadingDialog } from "./id-choice";

export type IdChoice = { made: boolean; markMade: () => void };

const PLACES = { listProvinces, listCities, listBarangays };
const ADDRESS_PARTS = ["province", "city", "barangay", "street"] as const;

type AddressKey = "address" | "secAddress";
/** What the reader last wrote, per form key ("address.city" for an address part), so a re-read may replace it. */
type Written = Record<string, string>;
type Notice = { title: string; tips: string[] };
/** How the read of a photo ended. */
type Outcome = "filled" | "unclear" | "failed" | "skipped";
/** Who a card belongs to, as read; a part that was not read is null. */
type Person = { surname: string | null; given: string | null; birth: string | null; number: string | null };
/** A photo's read, with the form paths two camera frames of the card read differently: those are only offered. */
type Read = { result: ScanResult; doubted: string[] };

/**
 * The last photo each holder's reader handled, what it wrote, what staff took from its offers, and whose card it
 * was. Kept outside the component because the wizard unmounts a step when staff move between steps; coming back must
 * not read the same photo again. A new read of the same person never replaces what staff took; another person's does.
 */
const lastRead = new Map<Holder, { photo: string; written: Written; taken: Written; person: Person | null; outcome: Outcome }>();
/** The photo each holder's reader is reading, or has read while its step was not on screen; coming back uses that read. */
const reads = new Map<Holder, { photo: string; read: Promise<Read> }>();

/** The server reads one photo per person at a time, so every read waits here for the one before it. */
let lastTurn: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const turn = lastTurn.then(run);
  lastTurn = turn.catch(() => undefined);
  return turn;
}

const plain = (text: string) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "") || null;

function personOf({ fields }: ScanResult): Person {
  const value = (key: "surname" | "given_names" | "birth_date" | "id_number") => (fields[key]?.state === "absent" ? "" : fields[key]?.value ?? "");
  return {
    surname: plain(value("surname")),
    // Cards of one person print more or fewer given names, or an initial after them.
    given: plain(value("given_names").trim().split(/\s+/)[0] ?? ""),
    birth: fields.birth_date?.reason === "other_date" ? null : plain(value("birth_date")),
    number: plain(value("id_number")),
  };
}

/** Whether two reads are of different people's cards. One part that differs may be a misread letter of the same card. */
function isOtherPerson(before: Person, now: Person): boolean {
  const both = (["surname", "given", "birth"] as const).filter((key) => before[key] && now[key]);
  const different = both.filter((key) => before[key] !== now[key]).length;
  const otherNumber = !!before.number && !!now.number && before.number !== now.number;
  return different >= 2 || (otherNumber && (different > 0 || both.length < 2));
}

/** Why the camera could not have a frame read, and whether trying again can help. */
function frameFailure(error: unknown): AutoCaptureVerdict {
  if (error instanceof ApiRequestError) {
    if (error.status === 429) return { accepted: false, failed: "busy", hint: "The ID reader is busy." };
    if (error.status === 401 || error.status === 403) return { accepted: false, failed: "stop", hint: error.message };
  }
  return { accepted: false, failed: "retry", hint: "The ID reader did not answer." };
}

const asText = (value: unknown): string => (typeof value === "string" ? value : JSON.stringify(value));

/** The fill's values by form path ("address.city" for an address part). */
const byPath = (fill: DraftFill): Written => Object.fromEntries(Object.entries(fill).flatMap(([key, value]) =>
  (key === "address" || key === "secAddress" ? Object.entries(value as object).map(([part, text]) => [`${key}.${part}`, asText(text)]) : [[key, asText(value)]])));

/** The form paths both fills have a value for, but not the same one. A value only one frame read is no contradiction. */
function differing(now: DraftFill, before: DraftFill): string[] {
  const earlier = byPath(before);
  return Object.entries(byPath(now)).filter(([path, value]) => earlier[path] !== undefined && plain(earlier[path]) !== plain(value)).map(([path]) => path);
}

/** The patch with the doubted paths offered instead of filled. In another province or city the rest of the address is in doubt too. */
function holdBack({ fill, suggestions }: DraftPatch, doubted: readonly string[]): DraftPatch {
  const next: Record<string, unknown> = { ...fill };
  const held: Suggestion[] = [];
  const hold = (field: string, value: unknown) => held.push({ field, value: value as Suggestion["value"], reason: "conflict" });
  for (const key of ["address", "secAddress"] as const) {
    if (!fill[key]) continue;
    const parts = { ...fill[key] };
    const all = doubted.includes(`${key}.province`) || doubted.includes(`${key}.city`);
    for (const part of ADDRESS_PARTS) {
      if (parts[part] === undefined || (!all && !doubted.includes(`${key}.${part}`))) continue;
      hold(`${key}.${part}`, parts[part]);
      delete parts[part];
    }
    if (Object.keys(parts).length) next[key] = parts;
    else delete next[key];
  }
  for (const path of doubted) {
    if (next[path] === undefined) continue;
    hold(path, next[path]);
    delete next[path];
  }
  return { fill: next as DraftFill, suggestions: [...suggestions, ...held] };
}

/** Merges address parts into the current address; a new province or city clears what depends on it and refills the ZIP code. */
function mergeAddress(current: AddressValue, parts: Partial<AddressValue>): AddressValue {
  const next = { ...current, ...parts };
  if (parts.province !== undefined && parts.province !== current.province && parts.city === undefined) {
    next.city = "";
    next.barangay = "";
  }
  if (parts.city !== undefined && parts.city !== current.city && parts.barangay === undefined) next.barangay = "";
  next.postalCode = next.province && next.city ? (postalFor(next.province, next.city) ?? "") : "";
  return next;
}

/** The form as the mapper should see it: values the reader itself wrote earlier count as empty, so a new read may replace them; typed values stay. */
function withoutReaderValues(draft: CustomerDraft, written: Written): CustomerDraft {
  const view: Record<string, unknown> = { ...draft };
  for (const key of ["address", "secAddress"] as const) view[key] = { ...draft[key] };
  for (const [path, value] of Object.entries(written)) {
    const [key, part] = path.split(".") as [string, keyof AddressValue | undefined];
    if (part) {
      const address = view[key] as AddressValue;
      if (address[part] === value) address[part] = "";
    } else if (asText(view[key]) === value || (key.endsWith("overnmentIdNumber") && plain(asText(view[key])) === plain(value))) {
      // Choosing another ID type only regroups the number: it is still the one the reader wrote.
      view[key] = Array.isArray(view[key]) ? [] : typeof view[key] === "boolean" ? false : "";
    }
  }
  return view as CustomerDraft;
}

/** Empties the given reader values in the form, unless staff changed them. Returns the form without them. */
function clearValues(draft: CustomerDraft, set: SetDraft, stale: Written): CustomerDraft {
  const next = withoutReaderValues(draft, stale);
  for (const key of ["address", "secAddress"] as const) if (asText(next[key]) !== asText(draft[key])) next[key] = mergeAddress(next[key], {});
  for (const key of new Set(Object.keys(stale).map((path) => path.split(".")[0] as keyof CustomerDraft))) {
    if (asText(next[key]) !== asText(draft[key])) set(key, next[key]);
  }
  return next;
}

function applyFill(draft: CustomerDraft, set: SetDraft, fill: DraftFill): { count: number; written: Written } {
  let count = 0;
  const written: Written = {};
  for (const [key, value] of Object.entries(fill)) {
    if (value === undefined) continue;
    if (key === "address" || key === "secAddress") {
      const parts = value as Partial<AddressValue>;
      set(key, mergeAddress(draft[key as AddressKey], parts));
      for (const part of ADDRESS_PARTS) if (parts[part] !== undefined) written[`${key}.${part}`] = parts[part]!;
      count += Object.keys(parts).length;
    } else {
      set(key as keyof CustomerDraft, value as never);
      written[key] = asText(value);
      // The citizenship text travels with its codes; it is not a separate field on screen.
      if (key !== "citizenship" && key !== "secCitizenship") count += 1;
    }
  }
  return { count, written };
}

function applySuggestion(draft: CustomerDraft, set: SetDraft, suggestion: Suggestion, holder: Holder) {
  const [key, part] = suggestion.field.split(".") as [string, keyof AddressValue | undefined];
  if (part) {
    set(key as AddressKey, mergeAddress(draft[key as AddressKey], { [part]: String(suggestion.value) }));
    return;
  }
  set(key as keyof CustomerDraft, suggestion.value as never);
  if (key.endsWith("itizenshipCodes") && suggestion.label) set(holder === "primary" ? "citizenship" : "secCitizenship", suggestion.label);
}

function shownValue(suggestion: Suggestion): string {
  if (suggestion.label) return suggestion.label;
  if (typeof suggestion.value === "boolean") return suggestion.value ? "Yes" : "No";
  return Array.isArray(suggestion.value) ? suggestion.value.join(", ") : suggestion.value;
}

/**
 * The "Scan ID" bar at the top of Personal Details. Its photo is the same Government ID image the
 * Government ID section shows and saves, so a photo chosen in either place is read at once ("Read
 * again" reads it again) and the outcome shows here, above the fields it fills.
 * A clear photo fills this holder's fields at once; values staff typed are kept and a different card
 * value is offered instead. An unclear photo fills nothing and says how to retake it.
 * OCR reads printed text; it does not verify the person or the card.
 */
export function IdReader({ holder, preview, draft, set, choice }: {
  holder: Holder;
  preview: CustomerIdImagePreviewState;
  draft: CustomerDraft;
  set: SetDraft;
  /** Set to ask how the details are entered; `made` once the person has picked, so it is asked once. */
  choice?: IdChoice;
}) {
  const scan = useScanIdPhoto();
  const govIdOptions = useReferenceOptions("gov-id-type");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [done, setDone] = useState<{ photo: string; outcome: Outcome } | null>(() => lastRead.get(holder) ?? null);
  // The form may change while the photo is read; fill against its latest values, never the ones at click time.
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);
  // Only the scanner and its "Upload photo" are read; a photo added in the Government ID image box is just attached.
  const photo = preview.manual ? null : preview.value;
  const removed = preview.value === null;
  const picker = useRef<HTMLInputElement>(null);
  // Where focus goes when a pop-up closes: the bar above the form, not the Continue button that opened the step.
  const switchButton = useRef<HTMLButtonElement>(null);
  // The choices also close to make way for the camera or the reading pop-up, which then keeps the focus.
  const toForm = useRef(false);
  // Which pop-up is up. Only a new form with no photo and no typed name or birth date asks by itself.
  const [stage, setStage] = useState<"choose" | "camera" | "reading" | null>(() =>
    choice && !choice.made && !preview.value && !draft.firstName && !draft.lastName && !draft.dateOfBirth ? "choose" : null);
  const captured = useRef(false);
  // "Type the details instead" pressed before the chosen photo arrived: it is kept, not read.
  const skipNext = useRef(false);
  // A camera frame auto capture already read and accepted; the same photo is not read a second time.
  // Its quick probe read is kept as the photo's read: on the sample cards every accepted probe frame
  // read exactly as the full read did (the skipped steps matter for a turned or barely read card, never accepted).
  const accepted = useRef<{ size: number; read: Read } | null>(null);
  // Counts reads; the result of a photo that was removed or replaced, or whose step is gone, is not used.
  const ticket = useRef(0);
  // Auto capture: the main details of the last two clear frames, newest first, to be matched by the next one.
  const frameReads = useRef<{ signature: string; fill: DraftFill }[]>([]);

  const judge = (result: ScanResult) => {
    const base = { holder, places: PLACES, govIdTypes: govIdOptions.map((option) => option.value), today: manilaToday() };
    // Evidence of a real ID front is read against an empty form.
    const probe = toCustomerDraftPatch(result, { ...base, autoFill: true }).fill;
    const evidence = frontEvidence(result, probe, holder);
    return { base, fill: probe, check: checkRead(result, evidence), signature: readSignature(probe, holder, evidence) };
  };

  // Auto capture: a frame is kept only when it is clear, the main details were read, and one of the last two
  // clear frames read the same details; one misread frame in between does not start the count over. Other details
  // the two frames read differently are only offered, so a single misread letter cannot be filled in. Otherwise a
  // tip is shown. Each frame gets the quick probe read.
  const checkFrame = async (file: File): Promise<AutoCaptureVerdict> => {
    try {
      const result = await inTurn(() => scan.mutateAsync({ image: file, probe: true }));
      const { check, signature, fill } = judge(result);
      if (!check.clear) return { accepted: false, hint: check.tips[0] };
      if (!signature) {
        const doubtedName = result.fields.surname?.reason === "name_misread";
        return { accepted: false, hint: doubtedName ? "The name is not clear yet. Tilt the card a little, away from the light." : "Show the whole front of the card, with the name and ID number in view." };
      }
      const earlier = frameReads.current;
      const match = earlier.find((read) => read.signature === signature);
      if (!match) {
        frameReads.current = [{ signature, fill }, ...earlier].slice(0, 2);
        return { accepted: false, hint: "Reading it once more to be sure. Hold still." };
      }
      frameReads.current = [];
      accepted.current = { size: file.size, read: { result, doubted: differing(fill, match.fill) } };
      return { accepted: true };
    } catch (error) {
      return frameFailure(error);
    }
  };

  /** The photo's read: the one already running or finished for it, else a new one in its turn. */
  const readOf = (image: string): Promise<Read> => {
    const known = reads.get(holder);
    if (known?.photo === image) return known.read;
    const read = inTurn(async () => {
      // Replaced or removed while it waited: nobody uses this read any more.
      if (reads.get(holder)?.photo !== image) throw new Error("This photo was replaced.");
      const blob = await (await fetch(image)).blob();
      const ready = accepted.current?.size === blob.size ? accepted.current.read : null;
      accepted.current = null;
      return ready ?? { result: await scan.mutateAsync({ image: blob }), doubted: [] };
    });
    reads.set(holder, { photo: image, read });
    return read;
  };

  const finishRead = (image: string, outcome: Outcome) => {
    reads.delete(holder);
    setStage(null);
    setDone({ photo: image, outcome });
    setNotice(null);
    setSuggestions([]);
  };

  // Sets state only after the read: a new photo already hides the previous photo's messages (see `current`).
  const read = async (image: string) => {
    const mine = ++ticket.current;
    try {
      const { result, doubted } = await readOf(image);
      if (ticket.current !== mine) return;
      const previous = lastRead.get(holder);
      const [earlier, taken] = [previous?.written ?? {}, previous?.taken ?? {}];
      const { base, check, fill: probe } = judge(result);
      finishRead(image, check.clear ? "filled" : "unclear");
      if (!check.clear) {
        lastRead.set(holder, { photo: image, written: earlier, taken, person: previous?.person ?? null, outcome: "unclear" });
        setNotice(check);
        notify.warning(check.title, check.tips[0]);
        return;
      }
      const current = latest.current;
      // Another person's card: everything from the earlier card goes, even where this card gives nothing. For the same
      // person only an ID number goes, when the new card is of another type and its number was not read.
      const person = personOf(result);
      const other = previous?.person ? previous.photo !== image && isOtherPerson(previous.person, person) : false;
      const [typeKey, numberKey] = holder === "primary" ? ["governmentIdType", "governmentIdNumber"] as const : ["secGovernmentIdType", "secGovernmentIdNumber"] as const;
      const otherType = (type: string | undefined) => type !== undefined && earlier[typeKey] !== undefined && type !== earlier[typeKey];
      // A number staff took from the earlier card goes with that card's type.
      const fromCard: Written = other ? { ...earlier, ...taken }
        : otherType(probe[typeKey]) && taken[numberKey] !== undefined ? { ...earlier, [numberKey]: taken[numberKey] } : earlier;
      const view = withoutReaderValues(current, fromCard);
      let patch = holdBack(toCustomerDraftPatch(result, {
        ...base,
        draft: view as unknown as Partial<DraftFields>,
        autoFill: true,
        cautious: check.caution !== null,
      }), doubted);
      // A number staff typed stays, and so does the type it was typed for: the new card's type is only offered.
      const newType = patch.fill[typeKey];
      if (newType !== undefined && otherType(newType) && view[numberKey].trim() && plain(view[numberKey]) !== plain(probe[numberKey] ?? "")) {
        const fill = { ...patch.fill };
        delete fill[typeKey];
        patch = { fill, suggestions: [{ field: typeKey, value: newType, reason: "already_filled" }, ...patch.suggestions] };
      }
      const oldNumber = otherType(patch.fill[typeKey]) && patch.fill[numberKey] === undefined ? fromCard[numberKey] : undefined;
      const stale: Written = other ? fromCard : oldNumber !== undefined ? { [numberKey]: oldNumber } : {};
      const { count, written } = applyFill(clearValues(current, set, stale), set, patch.fill);
      const kept = Object.fromEntries(Object.entries(earlier).filter(([path]) => !(path in stale)));
      lastRead.set(holder, { photo: image, written: { ...kept, ...written }, taken: other ? {} : taken, person, outcome: "filled" });
      setSuggestions(patch.suggestions);
      const choices = patch.suggestions.length;
      const offered = choices ? ` ${choices} ${choices === 1 ? "needs" : "need"} your choice.` : "";
      const description = `${other ? "The details from the earlier ID were cleared. " : ""}${check.caution ?? "Check the details against the card before saving."}`;
      if (count) toast.success(`Filled ${count} ${count === 1 ? "field" : "fields"} from the ID.${offered}`, { description });
      else notify.info(`Nothing new was filled from the ID.${offered}`, description);
    } catch (error) {
      if (ticket.current !== mine) {
        // Failed while its step was not on screen: coming back reads the photo again.
        if (reads.get(holder)?.photo === image) reads.delete(holder);
        return;
      }
      finishRead(image, "failed");
      notify.actionError(error, "The ID photo could not be read.");
    }
  };

  /** Leaves the form to be typed: the photo stays, and whatever its read finds is not used. */
  const skip = (image: string) => {
    ticket.current += 1;
    const previous = lastRead.get(holder);
    lastRead.set(holder, { photo: image, written: previous?.written ?? {}, taken: previous?.taken ?? {}, person: previous?.person ?? null, outcome: "skipped" });
    finishRead(image, "skipped");
    // The photo is now this one, but what an earlier card filled is still in the form.
    if (previous && previous.photo !== image && Object.keys(previous.written).length) {
      setNotice({ title: "Check the details against the new photo", tips: ["The details in the form came from the earlier ID."] });
    }
  };

  // A newly chosen photo is read at once; returning to this step with the same photo does not read it again.
  const readNewPhoto = useEffectEvent((image: string) => {
    if (skipNext.current) {
      skipNext.current = false;
      skip(image);
    } else if (lastRead.get(holder)?.photo !== image) void read(image);
  });
  useEffect(() => {
    // No photo (removed, or a new form starting): forget the last read so the next photo is read fresh.
    // The read starts a network request; its state updates happen only after that request returns.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (photo) readNewPhoto(photo);
    else if (removed) {
      lastRead.delete(holder);
      reads.delete(holder);
      // Removed: nothing is left to read, so no reading pop-up or waiting skip may outlive it.
      skipNext.current = false;
      setStage((now) => (now === "reading" ? null : now));
    }
    return () => { ticket.current += 1; };
  }, [photo, removed, holder]);

  // A refused file gives no photo to read, so the wait for one ends.
  useEffect(() => {
    if (!preview.error) return;
    skipNext.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStage((now) => (now === "reading" ? null : now));
  }, [preview.error]);

  const dismiss = (index: number) => setSuggestions((items) => items.filter((_, i) => i !== index));
  const accept = (index: number) => {
    const suggestion = suggestions[index]!;
    applySuggestion(latest.current, set, suggestion, holder);
    const last = lastRead.get(holder);
    if (last) {
      last.taken = { ...last.taken, [suggestion.field]: asText(suggestion.value) };
      if (suggestion.field.endsWith("itizenshipCodes") && suggestion.label) last.taken[holder === "primary" ? "citizenship" : "secCitizenship"] = suggestion.label;
    }
    dismiss(index);
  };
  const current = photo !== null && done?.photo === photo;
  const reading = photo !== null && !current;
  const label = holder === "primary" ? "Scan the customer's ID" : "Scan the extra cardholder's ID";
  const status = photo === null && choice ? "You are typing the details yourself."
    : photo === null ? "Scan the ID with the camera, or upload a photo, to fill these details. The photo is saved as the Government ID image."
    : !current ? "Reading the details from the photo…"
    : done?.outcome === "skipped" ? "You are typing the details yourself."
    : done?.outcome === "filled" ? "The ID was read. Check the details against the card."
    : done?.outcome === "unclear" ? "Nothing was filled in from this photo. Scan the ID again, or type the details."
    : "The photo could not be read. Press Read again, or type the details.";

  const cameraDialog = {
    cardGuide: true,
    // ID text must read the right way round in the preview and the photo, even on a laptop webcam.
    mirrorFrontCamera: false,
    title: "Scan the ID",
    description: "Fit the front of the card inside the frame.",
    autoCapture: checkFrame,
  };
  const pick = (file: File) => {
    skipNext.current = false;
    preview.onSelect(file);
  };
  const typeDetails = () => {
    toForm.current = true;
    choice?.markMade();
    setStage(null);
    if (stage !== "reading") return;
    if (reading) skip(photo);
    else if (photo === null) skipNext.current = true;
  };

  return (
    <div className={cn("id-reader tw:col-span-full tw:flex tw:flex-col tw:gap-2 tw:rounded-lg tw:p-3", choice ? "tw:bg-muted" : "tw:border tw:border-dashed tw:border-primary/40 tw:bg-primary/5")}>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        {/* Phones offer the camera or the gallery for this picker; no capture attribute, so both stay available. */}
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png"
          className="tw:sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            pick(file);
            if (stage === "choose") {
              toForm.current = false;
              choice?.markMade();
              setStage("reading");
            }
          }}
        />
        {choice ? (
          <Button ref={switchButton} type="button" variant="outline" size="sm" onClick={() => setStage("choose")} disabled={reading}>
            <ScanLine className="tw:size-4" aria-hidden="true" />
            {photo ? "Scan again" : "Scan ID instead"}
          </Button>
        ) : <>
        <TakePictureButton
          size="sm"
          facingMode="environment"
          label={reading ? "Reading ID…" : photo ? "Scan again" : "Scan ID with camera"}
          aria-label={photo ? `${label} again with the camera` : `${label} with the camera`}
          disabled={reading}
          onCapture={(file) => preview.onSelect(file)}
          dialog={cameraDialog}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()} disabled={reading} aria-label={`${label} from a photo file`}>
          <ImageUp className="tw:size-4" aria-hidden="true" />
          Upload photo
        </Button>
        </>}
        {photo ? (
          <Button type="button" variant="outline" size="sm" onClick={() => {
            setDone(null);
            void read(photo);
          }} disabled={reading}>
            <RotateCw className="tw:size-4" aria-hidden="true" />
            Read again
          </Button>
        ) : null}
        <span className="tw:text-xs tw:text-muted-foreground" aria-live="polite">{status}</span>
      </div>
      {stage === "choose" ? (
        <IdChoiceDialog
          returnFocus={() => (toForm.current && switchButton.current) || false}
          onCamera={() => {
            toForm.current = false;
            captured.current = false;
            setStage("camera");
          }}
          onUpload={() => {
            toForm.current = false;
            picker.current?.click();
          }}
          onManual={typeDetails}
        />
      ) : null}
      {stage === "camera" ? (
        <CameraCaptureDialog
          open
          facingMode="environment"
          {...cameraDialog}
          onCapture={(file) => {
            captured.current = true;
            choice?.markMade();
            pick(file);
            setStage("reading");
          }}
          // Cancelled or blocked: back to the choices.
          onClose={() => {
            if (!captured.current) setStage("choose");
          }}
        />
      ) : null}
      {stage === "reading" && !current && !preview.error ? <IdReadingDialog returnFocus={switchButton} onManual={typeDetails} /> : null}
      {preview.error ? <p className="tw:text-sm tw:text-destructive" role="alert">{preview.error}</p> : null}
      {current && notice ? (
        <Alert variant="destructive" className="id-reader__notice">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{notice.title}</AlertTitle>
          <AlertDescription>
            <ul className="tw:list-disc tw:pl-4">
              {notice.tips.map((tip) => <li key={tip}>{tip}</li>)}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      {current && suggestions.length > 0 ? (
        <ul className="id-reader__suggestions tw:flex tw:flex-col tw:gap-2" aria-label="Values from the ID that need your choice">
          {suggestions.map((suggestion, index) => (
            <li key={`${suggestion.field}-${index}`} className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2 tw:rounded-md tw:border tw:p-2">
              <div className="tw:min-w-0 tw:text-sm">
                <p>
                  <span className="tw:font-medium">{fieldLabel(suggestion.field)}:</span> {shownValue(suggestion)}
                </p>
                <p className="tw:text-xs tw:text-muted-foreground">{reasonText(suggestion.reason)}</p>
              </div>
              <div className="tw:flex tw:max-w-full tw:gap-1">
                <Button type="button" size="sm" variant="secondary" className="tw:h-auto tw:min-w-0 tw:shrink tw:text-left tw:break-words tw:whitespace-normal" onClick={() => accept(index)}>
                  <Check className="tw:size-4" aria-hidden="true" />
                  Use “{shownValue(suggestion)}”
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => dismiss(index)} aria-label={`Dismiss ${fieldLabel(suggestion.field)} suggestion`}>
                  <X className="tw:size-4" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
