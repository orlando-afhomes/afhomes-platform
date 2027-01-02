"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Gift } from "lucide-react";
import { fillText, portalNumber } from "@/modules/customer-portal/fill-text";
import type { PortalClaim } from "@/modules/customer-portal/types";
import { Switch } from "@/shared/ui/switch";
import type { ClaimText } from "./claim-text";
import { portalCall, type PortalReply } from "./portal-call";
import { SendButton, showCheck } from "./send-button";
import { Problem } from "./text-field";

type Props = {
  claim: PortalClaim;
  text: ClaimText;
  /** Shown at the top when nothing waits. Like `children`, the column beside the switch, it is drawn on the server. */
  nothing: ReactNode;
  children: ReactNode;
};

/**
 * The points that wait, and after the tap the celebration. This part stays on the page while the server draws it again without
 * the claimed points, so the celebration is not replaced by "nothing to claim".
 */
export function ClaimPanel({ claim, text, nothing, children }: Props) {
  const router = useRouter();
  const [got, setGot] = useState<PortalClaim | null>(null);
  const [auto, setAuto] = useState(claim.auto);
  const [busy, setBusy] = useState<"claim" | "auto" | null>(null);
  const [arrived, setArrived] = useState(false);
  const [failure, setFailure] = useState<{ at: "claim" | "auto"; words: string } | null>(null);
  const [saved, setSaved] = useState(false);
  /** A second tap can come before the screen shows that the first one is running. */
  const running = useRef(false);

  // Next.js keeps a page it left in memory; the celebration must not wait there for the next visit.
  useEffect(() => () => {
    setGot(null);
    setSaved(false);
  }, []);

  async function send(at: "claim" | "auto", json: { auto?: boolean }) {
    if (running.current) return;
    running.current = true;
    setBusy(at);
    setFailure(null);
    setSaved(false);
    const reply = await portalCall<PortalClaim>("claim", { json });
    if (at === "claim" && reply.ok && reply.data.total > 0) {
      setArrived(true);
      await showCheck();
      setArrived(false);
    }
    running.current = false;
    setBusy(null);
    if (!reply.ok) return setFailure({ at, words: failureWords(reply, text) });
    setAuto(reply.data.auto);
    if (reply.data.total > 0) setGot(reply.data);
    else if (at === "auto") setSaved(true);
    // Home and Points show the new number too.
    router.refresh();
  }

  return (
    <>
      {got ? <Party got={got} text={text} /> : claim.total > 0 ? (
        <section className="member-head member-claim">
          <h1>{text.claimTitle}</h1>
          <div className="member-figure">
            <p className="member-figure__lead">{text.claimArrived}</p>
            <p className="member-figure__total"><strong>{portalNumber(claim.total)}</strong> {text.pointsWord}</p>
            <p>{fillText(text.split, [portalNumber(claim.weekday), portalNumber(claim.weekend)])}</p>
          </div>
          <p>{text.years} {text.claimSafe}</p>
          {failure?.at === "claim" ? <Problem>{failure.words}</Problem> : null}
          <SendButton type="button" sent={arrived ? 1 : 0} loading={busy === "claim"} disabled={busy !== null} data-needs-internet="" className="member-button--gold member-claim__go" onClick={() => send("claim", {})}>
            {arrived ? null : <Gift aria-hidden="true" />}
            <span>{text.claimNow}</span>
          </SendButton>
        </section>
      ) : nothing}
      <div className="member-band member-columns">
        <section aria-labelledby="claim-auto" className="member-column">
          <h2 id="claim-auto">{text.claimForYou}</h2>
          <div className="member-panel">
            <label className="member-tick" data-busy={busy === "auto" || undefined} data-needs-internet="">
              <Switch checked={auto} disabled={busy !== null} aria-label={text.claimAuto} className="member-switch" onCheckedChange={(next) => send("auto", { auto: next })} />
              <span>{text.claimAuto}</span>
            </label>
          </div>
          {failure?.at === "auto" ? <Problem>{failure.words}</Problem> : null}
          <p role="status" className="member-claim__saved">{saved ? text.saved : null}</p>
        </section>
        {children}
      </div>
    </>
  );
}

function failureWords(reply: Extract<PortalReply<unknown>, { ok: false }>, text: ClaimText): string {
  if (reply.code === "card_stopped") return text.counterStopped;
  return { offline: text.noInternet, refused: text.signedOut, busy: text.tooMany, weak: text.serverError, robot: text.serverError, failed: text.serverError }[reply.reason];
}

const SPARKS = Array.from({ length: 16 }, (_, index) => ({ "--spark-x": `${(index * 37 + 5) % 100}%`, "--spark-size": `${0.4 + (index % 4) * 0.14}rem`, "--spark-wait": `${(index * 170) % 1300}ms` }) as CSSProperties);

function Party({ got, text }: { got: PortalClaim; text: ClaimText }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The page may be scrolled down when the switch claimed the points.
    title.current?.focus();
  }, []);
  return (
    <section className="member-head member-party">
      <div className="member-party__sparks" aria-hidden="true">{SPARKS.map((style, index) => <i key={index} style={style} />)}</div>
      <h1 ref={title} tabIndex={-1}>{text.done}</h1>
      <p className="member-figure__total">
        <span className="tw:sr-only">{portalNumber(got.total)}</span>
        <strong aria-hidden="true"><CountUp to={got.total} /></strong> {text.pointsWord}
      </p>
      <p>{fillText(text.split, [portalNumber(got.weekday), portalNumber(got.weekend)])}</p>
      <div className="member-party__links">
        <Link href="/customer/points" className="member-button member-button--gold">{text.myPoints}</Link>
        <Link href="/customer" className="member-button member-button--quiet">{text.goHome}</Link>
      </div>
    </section>
  );
}

const COUNT_MS = 1200;

/** Counts up to the number, or shows it at once for a member who asked their phone for less motion. */
function CountUp({ to }: { to: number }) {
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (still) return;
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const done = Math.min(1, (now - start) / COUNT_MS);
      setPart(1 - (1 - done) ** 3);
      if (done < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [still]);
  return portalNumber(still ? to : Math.round(to * part));
}
