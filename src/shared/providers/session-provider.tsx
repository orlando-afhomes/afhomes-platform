"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { DevIdentity } from "@/modules/identity/types";
import { clearProtectedQueries } from "@/data/protected-cache";
import { SESSION_EXPIRED_EVENT } from "@/data/http/client";
import { IdentityContext, type IdentityContextValue } from "@/shared/providers/identity-provider";

/** Few people ever see this dialog, so its Firebase and form code loads only then. */
const ForcePasswordChangeDialog = dynamic(() => import("@/shared/components/modern/force-dialog").then((mod) => mod.ForcePasswordChangeDialog), { ssr: false });

/** Member pages have their own session, so they never ask for the staff one. */
const isMemberPath = (path: string) => /^\/customer(\/|$)/.test(path);

/** Mounted only when the first page was a member page: tells the provider when a link leaves them. */
function LeaveWatch({ onLeave }: { onLeave: () => void }) {
  const path = usePathname();
  useEffect(() => {
    if (!isMemberPath(path)) onLeave();
  }, [path, onLeave]);
  return null;
}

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
  const [onMemberPage, setOnMemberPage] = useState(false);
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
    // Read the session once: on load, or on the first page outside the member pages.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isMemberPath(window.location.pathname)) setOnMemberPage(true);
    else void reload();
  }, [reload]);

  const leaveMemberPages = useCallback(() => {
    setOnMemberPage(false);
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
      {onMemberPage ? <LeaveWatch onLeave={leaveMemberPages} /> : null}
      {changePassword ? <ForcePasswordChangeDialog email={changePassword.email} portal={changePassword.portal} /> : null}
    </IdentityContext.Provider>
  );
}
