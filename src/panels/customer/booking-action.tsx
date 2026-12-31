"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { bookingFailure } from "./booking-failure";
import type { FailureText } from "./booking-text";
import { portalCall } from "./portal-call";
import { Problem } from "./text-field";

type Props = {
  path: string;
  /** For a stay: what the screen told the member, so points are never lost by surprise. */
  expected?: "free" | "late";
  words: { open: string; sure: string; yes: string; no: string };
  text: FailureText;
};

/** Cancel a booking or leave the waiting list: one tap asks, a second tap does it. */
export function BookingAction({ path, expected, words, text }: Props) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** A second tap can come before the screen shows that the first one is running. */
  const running = useRef(false);

  // Next.js keeps a page it left in memory; the question must not wait there for the next visit.
  useEffect(() => () => {
    setAsking(false);
    setFailure(null);
  }, []);

  async function send() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(null);
    const online = navigator.onLine;
    const reply = await portalCall(path, expected ? { json: { expected } } : {});
    running.current = false;
    setBusy(false);
    setAsking(false);
    if (!reply.ok) setFailure(bookingFailure(reply, online, text));
    // Also after a refusal: the booking may have changed.
    router.refresh();
  }

  return (
    <div className="member-booking__confirm">
      {failure ? <Problem>{failure}</Problem> : null}
      {asking ? (
        <>
          {expected === "late" ? <Problem>{words.sure}</Problem> : <p role="alert">{words.sure}</p>}
          <Button type="button" loading={busy} data-needs-internet="" className="member-button member-button--danger" onClick={send}><span>{words.yes}</span></Button>
          <Button type="button" disabled={busy} className="member-button member-button--quiet" onClick={() => setAsking(false)}><span>{words.no}</span></Button>
        </>
      ) : (
        <Button type="button" data-needs-internet="" className="member-button member-button--danger" onClick={() => setAsking(true)}><span>{words.open}</span></Button>
      )}
    </div>
  );
}
