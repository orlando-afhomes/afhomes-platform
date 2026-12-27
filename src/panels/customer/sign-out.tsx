"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { openPage, portalCall } from "./portal-call";
import { Problem } from "./text-field";

export function SignOutButton({ text }: { text: Record<"signOut" | "noInternet" | "serverError", string> }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    setFailure(null);
    const reply = await portalCall("sign-out");
    // A refusal means the session had already ended.
    if (reply.ok || reply.reason === "refused") return openPage("/customer/sign-in");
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
