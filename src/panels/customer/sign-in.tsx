"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { normalizeVipNumber } from "@/modules/customer-portal/access";
import { TurnstileWidget } from "@/shared/components/turnstile-widget";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import type { FailureText } from "./door-text";
import { PinField } from "./pin-field";
import { openPage, portalCall } from "./portal-call";
import { Problem, TextField } from "./text-field";

/** Each person's own key, so the second cardholder's door never shows what the main cardholder saved. */
const REMEMBER_KEY = "afhomes_vip_number";
const FAMILY_KEY = "afhomes_family_number";

type Text = FailureText & Record<"vipNumber" | "vipNumberHint" | "vipNumberExample" | "pinExample" | "pin" | "pinHint" | "showPin" | "hidePin" | "remember" | "signIn" | "needVip" | "needPin" | "signInFailed", string>;

/** `family`: the sign-in of the second cardholder, with their own PIN and pages. */
export function SignInForm({ language, text, family = false }: { language: PortalLanguage; text: Text; family?: boolean }) {
  const rememberKey = family ? FAMILY_KEY : REMEMBER_KEY;
  const [vipNumber, setVipNumber] = useState("");
  const [pin, setPin] = useState("");
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState<{ vip?: string; pin?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const vipRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = readRemembered(rememberKey);
    if (saved) {
      // The saved number is only known in the browser, after the server's page is shown.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVipNumber(saved);
      setRemember(true);
    }
    // Next.js keeps a page it left in memory; the PIN must not wait there.
    return () => setPin("");
  }, [rememberKey]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const number = normalizeVipNumber(vipNumber);
    const next = { vip: number ? undefined : text.needVip, pin: /^\d{6}$/.test(pin) ? undefined : text.needPin };
    setErrors(next);
    setFailure(null);
    if (!number || next.pin) {
      (number ? pinRef : vipRef).current?.focus();
      return;
    }
    if (!token) return setFailure(text.robotWait);

    setBusy(true);
    const reply = await portalCall(family ? "family/sign-in" : "sign-in", { json: { vipNumber: number, pin, turnstileToken: token } });
    setPin("");
    if (reply.ok) {
      saveRemembered(rememberKey, remember ? number : null);
      return openPage(family ? "/customer/family" : "/customer");
    }
    setBusy(false);
    setToken(null);
    setResetKey((key) => key + 1);
    setFailure({ refused: text.signInFailed, weak: text.signInFailed, busy: text.tooMany, robot: text.robotFailed, offline: text.noInternet, failed: text.serverError }[reply.reason]);
  }

  return (
    <form noValidate onSubmit={submit} className="member-form">
      <TextField id="member-vip" label={text.vipNumber} hint={text.vipNumberHint} error={errors.vip}>
        {(described) => (
          <Input {...described} ref={vipRef} placeholder={text.vipNumberExample} className="member-input member-input--number" autoComplete="username" autoCapitalize="characters" spellCheck={false} value={vipNumber} onChange={(event) => setVipNumber(event.target.value)} />
        )}
      </TextField>
      <PinField id="member-pin" label={text.pin} hint={text.pinHint} placeholder={text.pinExample} error={errors.pin} value={pin} onChange={setPin} autoComplete="current-password" text={text} inputRef={pinRef} />
      <label className="member-tick">
        <Checkbox
          checked={remember}
          onCheckedChange={(checked) => {
            setRemember(checked);
            if (!checked) saveRemembered(rememberKey, null);
          }}
        />
        <span>{text.remember}</span>
      </label>
      <TurnstileWidget action="member" onToken={setToken} resetKey={resetKey} language={language} text={{ label: text.robotLabel, unavailable: text.robotDown }} />
      {failure ? <Problem>{failure}</Problem> : null}
      <Button type="submit" loading={busy} className="member-button"><span>{text.signIn}</span></Button>
    </form>
  );
}

// Private browsing can refuse storage; signing in must still work.
function readRemembered(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function saveRemembered(key: string, number: string | null) {
  try {
    if (number) window.localStorage.setItem(key, number);
    else window.localStorage.removeItem(key);
  } catch {
    // Not remembered; the member types it next time.
  }
}
