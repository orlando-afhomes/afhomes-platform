"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Circle, CircleCheck } from "lucide-react";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { normalizeCode, normalizeVipNumber, pinProblem } from "@/modules/customer-portal/access";
import { TurnstileWidget } from "@/shared/components/turnstile-widget";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { FailureText } from "./door-text";
import { PinField } from "./pin-field";
import { openPage, portalCall } from "./portal-call";
import { Problem, TextField } from "./text-field";

type Text = FailureText & Record<
  | "vipNumber" | "vipNumberHint" | "vipNumberExample" | "codeExample" | "pinExample" | "code" | "codeHint" | "next" | "back" | "choosePin" | "choosePinLead" | "newPin" | "againPin" | "showPin" | "hidePin"
  | "ruleSix" | "ruleSimple" | "ruleBirthday" | "ruleSame" | "ruleDone" | "ruleOpen" | "openApp" | "needVip" | "needCode" | "pinFormat" | "pinSimple" | "pinWeak" | "pinDifferent" | "codeFailed" | "maybeOpen" | "signIn" | "welcome" | "activateLead",
  string
> & { step1: string; step2: string };

/** Opens the app the first time: the VIP Number and code first, then the member's own PIN typed twice. `family`: for the second cardholder. */
export function ActivateForm({ language, text, family = false }: { language: PortalLanguage; text: Text; family?: boolean }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [vipNumber, setVipNumber] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<{ vip?: string; code?: string; pin?: string; again?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  /** VIP Number of a try whose answer never came: the server may have opened the app and used up the code. */
  const lostFor = useRef<string | null>(null);

  // Next.js keeps a page it left in memory; the code and PIN must not wait there.
  useEffect(() => () => {
    setCode("");
    setPin("");
    setAgain("");
    setStep(1);
  }, []);

  useEffect(() => {
    // Tell screen readers that a new step is showing, but leave the first page load alone.
    if (moved.current) headingRef.current?.focus();
  }, [step]);

  function goTo(next: 1 | 2) {
    moved.current = true;
    setPin("");
    setAgain("");
    setErrors({});
    setToken(null);
    setStep(next);
  }

  function checkCode(event: FormEvent) {
    event.preventDefault();
    const next = { vip: normalizeVipNumber(vipNumber) ? undefined : text.needVip, code: normalizeCode(code) ? undefined : text.needCode };
    setErrors(next);
    setFailure(null);
    if (next.vip || next.code) document.getElementById(next.vip ? "member-vip" : "member-code")?.focus();
    else goTo(2);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const problem = pinProblem(pin);
    const next = { pin: problem ? (problem === "format" ? text.pinFormat : text.pinSimple) : undefined, again: !problem && pin !== again ? text.pinDifferent : undefined };
    setErrors(next);
    setFailure(null);
    if (next.pin || next.again) {
      document.getElementById(next.pin ? "member-new-pin" : "member-again-pin")?.focus();
      return;
    }
    if (!token) return setFailure(text.robotWait);

    setBusy(true);
    const number = normalizeVipNumber(vipNumber);
    const online = navigator.onLine;
    const reply = await portalCall(family ? "family/activate" : "activate", { json: { vipNumber: number, code: normalizeCode(code), pin, turnstileToken: token } });
    setPin("");
    setAgain("");
    if (reply.ok) {
      setCode("");
      return openPage(family ? "/customer/family" : "/customer");
    }
    setBusy(false);
    setToken(null);
    setResetKey((key) => key + 1);
    if (reply.reason === "refused") {
      setCode("");
      goTo(1);
      setFailure(lostFor.current === number ? text.maybeOpen : text.codeFailed);
    } else if (reply.reason === "weak") {
      // The code is still good, so only the PIN is asked again.
      setErrors({ pin: text.pinWeak });
      document.getElementById("member-new-pin")?.focus();
    } else if (reply.reason === "failed" || (reply.reason === "offline" && online)) {
      lostFor.current = number;
      setFailure(text.maybeOpen);
    } else {
      setFailure({ busy: text.tooMany, robot: text.robotFailed, offline: text.noInternet }[reply.reason]);
    }
  }

  const problemBox = failure ? (
    <>
      <Problem>{failure}</Problem>
      {failure === text.maybeOpen ? <Link href={family ? "/customer/family/sign-in" : "/customer/sign-in"} className="member-button">{text.signIn}</Link> : null}
    </>
  ) : null;

  if (step === 1) {
    return (
      <form noValidate onSubmit={checkCode} className="member-form">
        <Heading ref={headingRef} step={text.step1} title={text.welcome} lead={text.activateLead} />
        {problemBox}
        <TextField id="member-vip" label={text.vipNumber} hint={text.vipNumberHint} error={errors.vip}>
          {(described) => (
            <Input {...described} placeholder={text.vipNumberExample} className="member-input member-input--number" autoComplete="username" autoCapitalize="characters" spellCheck={false} value={vipNumber} onChange={(event) => setVipNumber(event.target.value)} />
          )}
        </TextField>
        <TextField id="member-code" label={text.code} hint={text.codeHint} error={errors.code}>
          {(described) => (
            <Input {...described} placeholder={text.codeExample} className="member-input member-input--code" inputMode="numeric" autoComplete="one-time-code" value={showCode(code)} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))} />
          )}
        </TextField>
        <Button type="submit" className="member-button"><span>{text.next}</span></Button>
      </form>
    );
  }

  const problem = pinProblem(pin);
  const rules: [string, boolean][] = [
    [text.ruleSix, pin.length === 6],
    [text.ruleSimple, pin.length === 6 && problem === null],
    [text.ruleSame, pin.length === 6 && pin === again],
  ];
  return (
    <form noValidate onSubmit={submit} className="member-form">
      <Heading ref={headingRef} step={text.step2} title={text.choosePin} lead={text.choosePinLead} />
      {/* Lets a password manager save the PIN under the right VIP Number. */}
      <input type="text" autoComplete="username" value={vipNumber} readOnly hidden />
      <PinField id="member-new-pin" label={text.newPin} placeholder={text.pinExample} error={errors.pin} value={pin} onChange={setPin} autoComplete="new-password" text={text} />
      <PinField id="member-again-pin" label={text.againPin} placeholder={text.pinExample} error={errors.again} value={again} onChange={setAgain} autoComplete="new-password" text={text} />
      <ul className="member-rules">
        {rules.map(([rule, done]) => (
          <li key={rule} data-done={done || undefined}>
            {done ? <CircleCheck aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <span>{rule}</span>
            <span className="tw:sr-only">{done ? text.ruleDone : text.ruleOpen}</span>
          </li>
        ))}
        {/* Only the server knows the birthday, so this one is a reminder without a check mark. */}
        <li><Circle aria-hidden="true" /><span>{text.ruleBirthday}</span></li>
      </ul>
      <TurnstileWidget action="member" onToken={setToken} resetKey={resetKey} language={language} text={{ label: text.robotLabel, unavailable: text.robotDown }} />
      {problemBox}
      <Button type="submit" loading={busy} className="member-button"><span>{text.openApp}</span></Button>
      <Button type="button" variant="outline" disabled={busy} className="member-button member-button--quiet" onClick={() => goTo(1)}><span>{text.back}</span></Button>
    </form>
  );
}

function Heading({ ref, step, title, lead }: { ref: React.Ref<HTMLHeadingElement>; step: string; title: string; lead: string }) {
  return (
    <div className="member-door__heading">
      <p className="member-door__step">{step}</p>
      <h1 ref={ref} tabIndex={-1}>{title}</h1>
      <p className="member-lead">{lead}</p>
    </div>
  );
}

const showCode = (code: string) => (code.length > 4 ? `${code.slice(0, 4)} ${code.slice(4)}` : code);
