"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * A page reached by a link or button always opens at its top. The public site uses smooth scrolling, which
 * can leave a new page animating from the old scroll position. Back and forward keep the browser's own
 * restored position, and links to a section (#hash) keep scrolling to that section.
 */
export function ScrollToTopOnNavigate() {
  const pathname = usePathname();
  const fromHistory = useRef(false);
  const first = useRef(true);

  useEffect(() => {
    const mark = () => { fromHistory.current = true; };
    window.addEventListener("popstate", mark);
    return () => window.removeEventListener("popstate", mark);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (fromHistory.current) {
      fromHistory.current = false;
      return;
    }
    if (window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}
