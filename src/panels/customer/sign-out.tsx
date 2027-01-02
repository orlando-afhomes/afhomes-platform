"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { clearPlan } from "./plan-store";
import { openPage, portalCall } from "./portal-call";
import { Problem } from "./text-field";

export function SignOutButton({ text, family = false }: { text: Record<"signOut" | "noInternet" | "serverError", string>; family?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    setFailure(null);
    const reply = await portalCall(family ? "family/sign-out" : "sign-out");
    // A refusal means the session had already ended.
    if (reply.ok || reply.reason === "refused") {
      // The phone may be shared, so the visit plan goes too.
      clearPlan();
      return openPage(family ? "/customer/family/sign-in" : "/customer/sign-in");
    }
    setBusy(false);
    setFailure(reply.reason === "offline" ? text.noInternet : text.serverError);
  }

  return (
    <>
      {failure ? <Problem>{failure}</Problem> : null}
      <Button type="button" variant="outline" loading={busy} className="member-button member-button--quiet" onClick={signOut}>
        <LogOut aria-hidden="true" />
        <span>{text.signOut}</span>
      </Button>
    </>
  );
}
