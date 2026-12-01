"use client";

import { useRef, useState, type FormEvent } from "react";
import { ChevronDown, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { useRepositories } from "@/data/queries";
import type { PublicAccreditationResult } from "@/data/contracts/accreditation-repository";
import { ApiRequestError } from "@/data/http/client";
import { validateExistingAaIdentifier } from "@/modules/accreditation/identifiers";
import { VERIFY_PRIVACY_NOTICE_PARAGRAPHS } from "@/modules/public-site/privacy-notice";
import { resetLabel, type VerifyLimit } from "@/modules/verify-limit/rules";
import { TextField } from "@/shared/forms/modern";
import { EmptyState } from "@/shared/components/modern/empty-state";
import { ErrorState } from "@/shared/components/modern/error-state";
import { TextLinesSkeleton } from "@/shared/components/modern/skeletons";
import { Button } from "@/shared/ui/button";
import { VerifyContactDialog, VerifyPrivacyDialog } from "../components/verify-dialogs";
import { VerifyResultCard } from "../components/verify-result-card";
import { verifySession } from "../verify-session";

const GENERIC_FAILURE = "No active accreditation was found for that number. Check the number and try again.";
const INVALID_NUMBER = "Enter a valid AA number.";
const UNAVAILABLE = "Verification is unavailable. Please try again.";

const resetTime = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
/** The blocked message: how many searches were allowed and when they come back (Asia/Manila). */
const limitMessage = (maxSearches: number, resetAt: string) => `You have used all ${maxSearches} searches for now. Try again after ${resetTime.format(new Date(resetAt))}.`;

type Phase = "idle" | "privacy" | "contact" | "done";

/**
 * Public seller check (doc 03 section 9, UI21). Process copied from v2: AA number, privacy notice,
 * visitor contact details, then the result. Exact AA number only; one generic failure message.
 */
export function AccreditationVerificationPage({ limit }: { limit: VerifyLimit }) {
  const repositories = useRepositories();
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [reuseContact, setReuseContact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PublicAccreditationResult | null>(null);
  const [message, setMessage] = useState("");
  const [blocked, setBlocked] = useState<{ message: string; until: number } | null>(null);
  const privacyRef = useRef<HTMLDetailsElement>(null);

  const reset = () => {
    setPhase("idle");
    setResult(null);
    setMessage("");
  };

  const start = (event: FormEvent) => {
    event.preventDefault();
    reset();
    if (!validateExistingAaIdentifier(value).ok) {
      setInvalid(true);
      return;
    }
    if (blocked && blocked.until > Date.now()) {
      setMessage(blocked.message);
      return;
    }
    if (privacyRef.current) privacyRef.current.open = false;
    setPhase("privacy");
  };

  const reveal = async (turnstileToken: string) => {
    setBusy(true);
    try {
      verifySession.saveReceipt();
      const outcome = await repositories.accreditations.verifyPublic(value, turnstileToken);
      setResult(outcome.result);
      setMessage(outcome.result ? "" : GENERIC_FAILURE);
      // Every search counts: once none are left, say so now rather than on the next try.
      if (outcome.remaining === 0) setBlocked({ message: limitMessage(outcome.maxSearches, outcome.resetAt), until: Date.parse(outcome.resetAt) });
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "verify_limit_reached" && error.fields?.resetAt) {
        const text = limitMessage(Number(error.fields.maxSearches) || limit.maxSearches, error.fields.resetAt);
        setBlocked({ message: text, until: Date.parse(error.fields.resetAt) });
        setMessage(text);
      } else if (error instanceof ApiRequestError && (error.code === "robot_check_failed" || error.code === "robot_check_unavailable")) {
        setMessage(error.message);
      } else {
        setMessage(UNAVAILABLE);
      }
    } finally {
      setBusy(false);
      setPhase("done");
    }
  };

  return (
    <div className="verify-page">
      <header className="verify-page__hero">
        <span className="verify-page__eyebrow"><ShieldCheck aria-hidden="true" className="tw:size-4" />Sales accreditation</span>
        <h1 className="verify-page__title">Verify a sales team member</h1>
        <p className="verify-page__lede">Enter an AA number to confirm a seller&apos;s current accreditation.</p>
      </header>

      <section className="verify-page__panel" aria-labelledby="verify-search-heading">
        <div className="verify-page__panel-head">
          <span className="verify-page__panel-icon" aria-hidden="true"><Search /></span>
          <div className="verify-page__panel-copy">
            <h2 id="verify-search-heading" className="verify-page__panel-title">Search by AA number</h2>
            <p className="verify-page__hint">
              Enter the full AA number. Each device can search {limit.maxSearches} {limit.maxSearches === 1 ? "time" : "times"} every {resetLabel(limit.resetHours)}, and every search counts. Searching by name is not available.
            </p>
          </div>
        </div>
        <form onSubmit={start} className="verify-page__form" noValidate>
          <TextField
            label="AA number"
            required
            placeholder="Enter AAI or AAO number"
            value={value}
            onChange={(next) => {
              setValue(next.toUpperCase().trim());
              setInvalid(false);
              reset();
            }}
            error={invalid ? INVALID_NUMBER : undefined}
            maxLength={16}
            autoComplete="off"
          />
          <Button type="submit" loading={busy} disabled={value === ""} className="verify-page__submit">
            Search
          </Button>
        </form>
        <details ref={privacyRef} className="verify-page__privacy">
          <summary>
            <span>Privacy notice: <strong>Data Privacy Act of 2012</strong></span>
            <span className="verify-page__privacy-chevron" aria-hidden="true">
              <ChevronDown />
            </span>
          </summary>
          <div className="verify-page__privacy-body">
            {VERIFY_PRIVACY_NOTICE_PARAGRAPHS.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
        </details>
      </section>

      <div role="status" aria-live="polite" className="verify-page__results">
        {busy ? <div className="verify-page__panel"><span className="tw:sr-only">Checking…</span><TextLinesSkeleton lines={3} /></div> : null}
        {message && message !== GENERIC_FAILURE && message !== blocked?.message ? <ErrorState title="Verification unavailable" text={message} /> : null}
        {blocked && message === blocked.message ? <EmptyState icon={<ShieldAlert aria-hidden="true" />} title="Search limit reached" text={message} /> : null}
        {message === GENERIC_FAILURE ? <EmptyState icon={<ShieldAlert aria-hidden="true" />} title="No matching accreditation" text={message} /> : null}
        {result ? <VerifyResultCard result={result} /> : null}
      </div>

      <VerifyPrivacyDialog
        open={phase === "privacy"}
        onCancel={reset}
        onContinue={() => {
          setReuseContact(verifySession.hasValidReceipt());
          setPhase("contact");
        }}
      />
      <VerifyContactDialog open={phase === "contact"} reuseContact={reuseContact} busy={busy} onCancel={reset} onSubmit={(token) => void reveal(token)} />
    </div>
  );
}
