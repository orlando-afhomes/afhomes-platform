"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Button, actionMenuClass, isDestructiveAction } from "@/shared/ui/button";
import { labelIcon } from "@/shared/ui/button-icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";

type MenuEntry = { key: number; label: string; icon: string; danger: boolean; variant: string | null; disabled: boolean; element: HTMLElement };

/** The red button variant (not the aria-invalid state classes every button carries). */
const DANGER = /(^|\s)(tw:)?(bg|text)-destructive|(^|\s)destructive(\s|$)/;
const ACTION_SELECTOR = "a[href], button";

/** Buttons that belong to the header's own controls (menus, pickers, rows that already manage themselves) stay where they are. */
function isAction(element: HTMLElement) {
  if (element.closest("[data-actions-managed], [inert], [aria-hidden='true']")) return false;
  if (element.hasAttribute("aria-haspopup") || element.getAttribute("role") === "combobox") return false;
  return true;
}

function describe(element: HTMLElement, key: number): MenuEntry {
  const label = element.getAttribute("aria-label") || element.textContent?.trim() || element.title || "Action";
  const disabled = (element as HTMLButtonElement).disabled === true || element.getAttribute("aria-disabled") === "true";
  const variant = element.getAttribute("data-action-variant");
  return { key, label, variant, icon: element.querySelector("svg")?.outerHTML ?? "", danger: isDestructiveAction(variant) || DANGER.test(element.className), disabled, element };
}

/**
 * Wrapper for the buttons in a page or card header. At most two buttons show, with icon and label,
 * always on one row: the first two are the next steps, so callers list them first. The rest move
 * into a round "..." menu (red actions last). Two always show; two or fewer show with no menu.
 * Hidden buttons stay mounted, so a dialog they own keeps working; their menu entry clicks them.
 */
export function PageActions({ children, className, keep = "start" }: {
  children: ReactNode;
  className?: string;
  /**
   * "start" (page headers): the first two actions always show.
   * "end" (dialog footers, where the main action sits last): the last two non-destructive actions always show.
   */
  keep?: "start" | "end";
}) {
  const row = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [entries, setEntries] = useState<MenuEntry[]>([]);

  const layout = useCallback(() => {
    const box = content.current;
    const outer = row.current;
    if (!box || !outer) return;
    // An open dialog marks the page inert or aria-hidden; measuring now would find no
    // actions, empty the "..." menu and unfold every button. Keep the current layout and
    // let the visibility observer below run again once the page is interactive.
    if (box.closest("[inert], [aria-hidden='true']")) return;
    const hidden = new Set<HTMLElement>();
    box.querySelectorAll<HTMLElement>("[data-actions-folded]").forEach((element) => {
      element.style.display = "";
      element.removeAttribute("data-actions-folded");
    });
    const actions = Array.from(box.querySelectorAll<HTMLElement>(ACTION_SELECTOR)).filter(isAction);
    actions.forEach((element) => {
      if (!element.title) element.title = element.textContent?.trim() ?? "";
    });
    const fold = (folded: HTMLElement[]) => {
      hidden.forEach((element) => {
        element.style.display = "";
        element.removeAttribute("data-actions-folded");
      });
      hidden.clear();
      folded.forEach((element) => {
        element.style.display = "none";
        hidden.add(element);
        // An emptied wrapper would leave a gap, so it folds too.
        let parent = element.parentElement;
        while (parent && parent !== box && Array.from(parent.children).every((child) => (child as HTMLElement).style.display === "none")) {
          parent.style.display = "none";
          hidden.add(parent);
          parent = parent.parentElement;
        }
      });
      hidden.forEach((element) => element.setAttribute("data-actions-folded", ""));
    };
    // Owner rule (2026-12-14): two or fewer actions all show; otherwise exactly two show and the rest fold into the menu.
    // Headers keep the first two (the next steps); dialog footers keep the last two safe actions (the main action sits last).
    const safe = actions.filter((element) => !describe(element, 0).danger);
    const risky = actions.filter((element) => describe(element, 0).danger);
    const visible = new Set(actions.length <= 2 ? actions : keep === "start" ? actions.slice(0, 2) : [...safe.slice(-2), ...risky].slice(0, 2));
    const folded = actions.filter((element) => !visible.has(element));
    fold(folded);
    setEntries((current) => {
      const next = folded.map((element, index) => describe(element, index));
      const same = current.length === next.length && current.every((item, index) => item.element === next[index].element && item.label === next[index].label && item.disabled === next[index].disabled && item.variant === next[index].variant);
      return same ? current : next;
    });
  }, [keep]);

  useLayoutEffect(() => {
    layout();
  });

  useEffect(() => {
    const box = content.current;
    const outer = row.current;
    if (!box || !outer) return;
    // Buttons that load later (for example after data arrives) are placed as they appear.
    const mutations = new MutationObserver(layout);
    mutations.observe(box, { childList: true, subtree: true, characterData: true });
    let frame = 0;
    // Dialogs hide the page with aria-hidden (and sometimes inert). Lay out again when it
    // becomes visible, in case the action set changed while the dialog was open.
    const visibility = new MutationObserver(() => {
      if (box.closest("[inert], [aria-hidden='true']")) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    });
    visibility.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["aria-hidden", "inert"] });
    const resizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    });
    resizes?.observe(outer.parentElement ?? outer);
    return () => {
      mutations.disconnect();
      visibility.disconnect();
      resizes?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [layout]);

  const normal = entries.filter((entry) => !entry.danger);
  const danger = entries.filter((entry) => entry.danger);
  return (
    <div ref={row} className={cn("page-actions tw:flex tw:max-w-full tw:min-w-0 tw:shrink-0 tw:flex-nowrap tw:items-center tw:gap-2", className)}>
      {/* On a narrow screen the two buttons shrink and their labels end in "…" rather than folding into the menu. */}
      <div ref={content} className="tw:flex tw:min-w-0 tw:flex-nowrap tw:items-center tw:gap-2 tw:*:min-w-0 tw:*:shrink tw:**:[[data-slot=button]]:min-w-0 tw:**:[[data-slot=button]]:shrink tw:**:[[data-slot=button]]:overflow-hidden tw:**:[[data-slot=button]]:text-ellipsis">

        {children}
      </div>
      {entries.length > 0 ? (
        <DropdownMenu modal={false} onOpenChange={(open) => open && layout()}>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" size="icon" aria-label="More actions" title="More actions" className="tw:size-11 tw:shrink-0 tw:rounded-full tw:border-border tw:bg-card tw:text-foreground tw:shadow-xs tw:hover:border-primary/40 tw:hover:bg-primary/10 tw:hover:text-primary tw:aria-expanded:border-primary/40 tw:aria-expanded:bg-primary/10 tw:sm:size-10" />}>
            <MoreHorizontal aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="tw:w-max tw:max-w-[calc(100vw-2rem)] tw:min-w-44">
            {[...normal, ...danger].map((entry, index) => (
              <div key={entry.key} role="presentation">
                {index === normal.length && normal.length > 0 && danger.length > 0 ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem variant={entry.danger ? "destructive" : "default"} disabled={entry.disabled} onClick={() => entry.element.click()} className={cn("tw:min-h-11 tw:whitespace-normal tw:sm:min-h-8", actionMenuClass(entry.variant))}>
                  {entry.icon ? <span aria-hidden="true" className="tw:flex tw:shrink-0 tw:[&_svg]:size-4" dangerouslySetInnerHTML={{ __html: entry.icon }} /> : labelIcon(entry.label)}
                  {entry.label}
                </DropdownMenuItem>
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
