"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { DevIdentity } from "@/modules/identity/types";
import { clearProtectedQueries } from "@/data/protected-cache";
import { SESSION_EXPIRED_EVENT } from "@/data/http/client";
import { ForcePasswordChangeDialog } from "@/shared/components/modern/force-password-change-dialog";
import { IdentityContext, type IdentityContextValue } from "@/shared/providers/identity-provider";

/** Holds no roles and no access. Shown while loading and after sign-out. */
const NO_IDENTITY: DevIdentity = { id: "signed-out", displayName: "", roles: [], memberId: null, branchId: null, status: "inactive" };

/**
 * The identity comes from the server session cookie (GET /api/v1/session), never from
 * browser storage. It supplies the same context the screens already read.
 */
export function SessionIdentityProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [identity, setIdentity] = useState<DevIdentity>(NO_IDENTITY);
  const [status, setStatus] = useState<IdentityContextValue["status"]>("loading");
  // Set while the person still has the starting password an administrator typed.
  const [changePassword, setChangePassword] = useState<{ email: string; portal: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/session", { cache: "no-store" });
      const body = response.ok ? ((await response.json()) as { identity: DevIdentity; changePassword?: { email: string; portal: string } }) : null;
      // Clear before a different person renders, so one identity's data never shows under another.
      clearProtectedQueries(queryClient);
      setIdentity(body?.identity ?? NO_IDENTITY);
      setChangePassword(body?.changePassword ?? null);
      setStatus(body ? "signed-in" : "signed-out");
    } catch {
      clearProtectedQueries(queryClient);
      setChangePassword(null);
      setIdentity(NO_IDENTITY);
      setStatus("signed-out");
    }
  }, [queryClient]);

  useEffect(() => {
    // Read the session once on load.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  useEffect(() => {
    // A 401 from any repository means the cookie expired or was revoked: re-read the session, which signs out.
    const onExpired = () => void reload();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [reload]);

  const signOut = useCallback(() => {
    clearProtectedQueries(queryClient);
    setChangePassword(null);
    setIdentity(NO_IDENTITY);
    setStatus("signed-out");
    void fetch("/api/v1/session", { method: "DELETE", keepalive: true });
  }, [queryClient]);

  const value = useMemo<IdentityContextValue>(
    () => ({ identity, identities: [identity], setIdentityId: () => undefined, status, signIn: () => undefined, signOut, reload }),
    [identity, status, signOut, reload],
  );

  return (
    <IdentityContext.Provider value={value}>
      {children}
      {changePassword ? <ForcePasswordChangeDialog email={changePassword.email} portal={changePassword.portal} /> : null}
    </IdentityContext.Provider>
  );
}
