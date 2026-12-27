"use client";

import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<TurnstileApi> | null = null;

/** Loads the Cloudflare script once for the whole page. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile did not start.")));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Turnstile could not load."));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Cloudflare Turnstile robot check. `onToken` receives a one-use token, or null when it expires, fails or is reset.
 * Raise `resetKey` after every submit: a token works once. Without a site key the check cannot run, so the form
 * stays blocked and says so. The member forms also pass their language and their own words.
 */
export function TurnstileWidget({ action, onToken, resetKey = 0, language, text }: {
  action: "login" | "verify" | "registration" | "member";
  onToken: (token: string | null) => void;
  resetKey?: number;
  language?: "en" | "fil";
  text?: { label: string; unavailable: string };
}) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const callback = useRef(onToken);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    callback.current = onToken;
  });

  useEffect(() => {
    if (!siteKey || !container.current) return;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !container.current) return;
        widgetId.current = api.render(container.current, {
          sitekey: siteKey,
          action,
          // Fill the width of the form instead of a fixed 300px box.
          size: "flexible",
          // Cloudflare falls back to English for a language it does not have.
          ...(language ? { language: language === "fil" ? "tl" : "en" } : {}),
          callback: (token: string) => callback.current(token),
          "expired-callback": () => callback.current(null),
          "error-callback": () => callback.current(null),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, action, language]);

  useEffect(() => {
    if (resetKey > 0 && widgetId.current && window.turnstile) {
      window.turnstile.reset(widgetId.current);
      callback.current(null);
    }
  }, [resetKey]);

  if (!siteKey || failed) {
    return <p role="alert" className="tw:text-sm tw:text-destructive">{text?.unavailable ?? "The robot check is not available right now. Try again later."}</p>;
  }
  // Cloudflare's published test keys (1x…, 2x…, 3x…) add a red "For testing only" line under the box; clip it. Real keys never show it.
  const testKey = /^[123]x0{10,}/.test(siteKey);
  // The clip is inline so it applies on every page that shows the widget (login, OST registration, public check), not only the login form.
  return <div ref={container} className="turnstile-widget" style={testKey ? { height: 50, overflow: "hidden" } : undefined} role="group" aria-label={text?.label ?? "Robot check"} />;
}
