"use client";

import { useState } from "react";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Button } from "@/shared/ui/button";
import { PasswordField } from "@/shared/forms/modern";
import { validateConfirmPassword, validatePassword } from "@/shared/forms";
import { NoticeDialog } from "@/shared/components/modern/confirm-dialog";
import { getClientAuth } from "@/shared/lib/firebase-client";

const BAD_CREDENTIALS = new Set(["auth/invalid-credential", "auth/wrong-password"]);

type Errors = { current?: string; next?: string; confirm?: string; form?: string };

/**
 * Blocks the whole app until a person who signed in with the starting password an administrator typed
 * chooses their own. The server refuses every other request meanwhile (403 password_change_required).
 * On success the server has already ended the session, so the person signs in again with the new password.
 */
export function ForcePasswordChangeDialog({ email, portal }: { email: string; portal: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    const found: Errors = {
      current: current ? undefined : "Enter your current password.",
      next: validatePassword(next) ?? (next === current ? "New password must be different from the current one." : undefined),
      confirm: validateConfirmPassword(next, confirm) ?? undefined,
    };
    setErrors(found);
    if (found.current || found.next || found.confirm) return;
    setPending(true);
    const auth = getClientAuth();
    try {
      const credential = await signInWithEmailAndPassword(auth, email, current);
      const idToken = await credential.user.getIdToken();
      const response = await fetch("/api/v1/session/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, newPassword: next }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        setErrors({ form: body?.error?.message ?? "The password could not be changed. Try again." });
        return;
      }
      setDone(true);
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String((error as { code: unknown }).code) : "";
      if (BAD_CREDENTIALS.has(code)) setErrors({ current: "Current password is incorrect." });
      else if (code === "auth/too-many-requests") setErrors({ form: "Too many attempts. Try again later." });
      else setErrors({ form: "The password could not be changed. Try again." });
    } finally {
      await signOut(auth).catch(() => undefined);
      setPending(false);
    }
  };

  return (
    <>
      <Dialog open={!done} onOpenChange={() => undefined} disablePointerDismissal>
        <DialogContent showCloseButton={false} className="tw:sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change your password</DialogTitle>
            <DialogDescription>You are using a starting password. Choose your own password to continue. You will then sign in again.</DialogDescription>
          </DialogHeader>
          <form
            className="tw:flex tw:flex-col tw:gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
            noValidate
          >
            <PasswordField id="current-password" label="Current Password" required placeholder="Enter your current password" autoComplete="current-password" value={current} onChange={setCurrent} error={errors.current} />
            <PasswordField id="new-password" label="New Password" required value={next} onChange={setNext} error={errors.next} hint="At least 12 characters." />
            <PasswordField id="confirm-new-password" label="Confirm Password" required value={confirm} onChange={setConfirm} error={errors.confirm} />
            {errors.form ? <p role="alert" className="tw:text-sm tw:text-destructive">{errors.form}</p> : null}
            <DialogFooter>
              <Button type="submit" loading={pending}>Change Password</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <NoticeDialog
        open={done}
        title="Password changed"
        description="Please sign in again with your new password."
        onClose={() => window.location.assign(portal === "sales" ? "/login/sales" : "/login")}
      />
    </>
  );
}
