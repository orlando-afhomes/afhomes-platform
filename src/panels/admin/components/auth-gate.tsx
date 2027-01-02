"use client";

// Real server session only; the mock-login shortcut was removed with the mock layer (F9).
import { useAccessSnapshot } from "@/data/access-snapshot";
import { ApiRequestError } from "@/data/http/client";
import { Button } from "@/shared/ui/button";
import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { AdminShellSkeleton } from "@/shared/components/modern/skeletons";
import { StatusPage } from "@/shared/components/status/status-page";
import { safeReturnPath } from "@/shared/lib/safe-path";

export function AdminAuthGate({ children }: { children: ReactNode }) {
  const { status, identity } = useDevIdentity();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams()?.toString();
  // Sales accounts sign in at their own page; remember which one this session used.
  const wasSales = useRef(false);
  const requested = safeReturnPath(`${pathname ?? "/admin"}${search ? `?${search}` : ""}`);
  const query = requested === "/admin" ? "" : `?next=${encodeURIComponent(requested)}`;

  useEffect(() => {
    if (status === "signed-in") wasSales.current = identity.memberId !== null;
    // Log out, an expired session or a revoked one all land on the login page.
    if (status === "signed-out") router.replace(`${wasSales.current ? "/login/sales" : "/login"}${query}`);
  }, [status, identity.memberId, router, query]);

  // Loading or signed out (redirect above in flight): show the neutral skeleton, never a "sign in" notice.
  if (status !== "signed-in") return <AdminShellSkeleton />;
  return <AdminAccessGate>{children}</AdminAccessGate>;
}

/** Keeps protected portals and page siblings inside the same access boundary. */
function AdminAccessGate({ children }: { children: ReactNode }) {
  const access = useAccessSnapshot();
  const { identity, signOut } = useDevIdentity();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams()?.toString();
  const requested = safeReturnPath(`${pathname ?? "/admin"}${search ? `?${search}` : ""}`);
  const query = requested === "/admin" ? "" : `?next=${encodeURIComponent(requested)}`;
  const expired = access.isError && access.error instanceof ApiRequestError && access.error.status === 401;
  const loginPath = `${identity.memberId !== null ? "/login/sales" : "/login"}${query}`;

  useEffect(() => {
    if (expired) router.replace(loginPath);
  }, [expired, router, loginPath]);

  // An expired session goes straight to the login page, not to a permission it can never grant.
  if (expired) return <AdminShellSkeleton />;
  if (access.isError) return <StatusPage variant="403" description="Access could not be verified."><Button onClick={() => void access.refetch()}>Try again</Button></StatusPage>;
  if (!access.ready) return <AdminShellSkeleton />;
  if (access.modules.size === 0) {
    return (
      <StatusPage variant="403" title="No access yet" description="No page is open to your account right now. Try again. If this stays, your role may still be waiting for approval by the office: ask an Administrator.">
        <Button onClick={() => void access.refetch()}>Try again</Button>
        <Button variant="outline" onClick={signOut}>Log Out</Button>
      </StatusPage>
    );
  }
  return <>{children}</>;
}
