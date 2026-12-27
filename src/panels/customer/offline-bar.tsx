"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { Button } from "@/shared/ui/button";

function subscribe(changed: () => void) {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
}

/** Everything that would load another page: our own links, and buttons marked `data-needs-internet`. Phone links still work. */
const NEEDS_INTERNET = '.member-root :is(a[href^="/"], [data-needs-internet])';

/**
 * Says when the phone has no internet. It leaves by itself when the connection is back. Until then a tap that needs the
 * internet keeps the page and brings this message into view, because the browser would show its own error page instead.
 */
export function OfflineBar({ text }: { text: Record<"offline" | "tryAgain", string> }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (navigator.onLine || !(event.target instanceof Element) || !event.target.closest(NEEDS_INTERNET)) return;
      event.preventDefault();
      event.stopPropagation();
      message.current?.focus();
    };
    // On the window, so it runs before React and Next.js see the tap.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
  // Reloading without internet would replace the page with the browser's own error page, so ask our server first.
  const retry = () => fetch("/customer/sign-in", { method: "HEAD", cache: "no-store" }).then(() => window.location.reload(), () => undefined);
  return (
    <div role="status">
      {online ? null : (
        <div className="member-offline">
          <WifiOff aria-hidden="true" />
          <p ref={message} tabIndex={-1}>{text.offline}</p>
          <Button type="button" variant="outline" className="member-button member-button--small" onClick={retry}><span>{text.tryAgain}</span></Button>
        </div>
      )}
    </div>
  );
}
