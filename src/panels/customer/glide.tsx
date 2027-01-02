"use client";

import { useLayoutEffect, useRef } from "react";

const pillOf = (box: HTMLElement | null, key: string | undefined) => [...(box?.querySelectorAll<HTMLElement>("[data-pill]") ?? [])].find((pill) => pill.dataset.pill === key);

/** The highlight behind a tab or a choice. Each one has its own; CSS shows only the chosen one. */
export const Pill = ({ of }: { of: string }) => <span data-pill={of} aria-hidden="true" className="member-pill" />;

/** Slides the highlight from the last choice to the new one. Without this, or with less motion, it just changes place. */
export function useGlide<T extends HTMLElement>(chosen: string | undefined) {
  const box = useRef<T>(null);
  const last = useRef(chosen);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = chosen;
    const pill = pillOf(box.current, chosen);
    const from = before === chosen ? undefined : pillOf(box.current, before)?.getBoundingClientRect();
    if (!pill || !from?.width || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = pill.getBoundingClientRect();
    pill.animate(
      [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }, { transform: "none" }],
      { duration: 300, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  }, [chosen]);
  return box;
}
