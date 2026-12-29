"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { Button, actionMenuClass, isDestructiveAction } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { MENU_GROUP_WIDTH, MenuGroups, MenuItemText, groupedItemClass, type MenuGroupProps } from "./menu-groups";

export type DetailAction = MenuGroupProps & {
  key: string;
  label: string;
  next?: boolean;
  variant?: ComponentProps<typeof Button>["variant"];
  /** Required: every action button shows its own icon. */
  icon: LucideIcon;
  disabled?: boolean;
  loading?: boolean;
  href?: string;
  onClick?: () => void;
  /** Placed last, so it goes in the "More actions" menu when there are more than two actions (for example a permanent delete). */
  menu?: boolean;
};

const buttonClass = "tw:min-h-11 tw:min-w-0 tw:shrink tw:sm:min-h-8";

function ActionButton({ action }: { action: DetailAction }) {
  const Icon = action.icon;
  return (
    <Button type="button" className={buttonClass} variant={action.variant} title={action.label}
      render={action.href ? <Link href={action.href} /> : undefined}
      nativeButton={!action.href} disabled={action.disabled} loading={action.loading}
      onClick={action.onClick}>
      <Icon aria-hidden="true" />
      <span className="tw:truncate">{action.label}</span>
    </Button>
  );
}

export function DetailActions({ actions, header = false, inline = false }: {
  actions: readonly (DetailAction | false | null | undefined)[];
  header?: boolean;
  /** Keeps the buttons at their natural width so sibling footer buttons share the row. */
  inline?: boolean;
}) {
  const items = actions.filter((item): item is DetailAction => Boolean(item));
  // Owner rule (2026-12-14): two or fewer actions are all buttons; more than two show two buttons and put the rest in the menu.
  // The two buttons are the next step first, then other safe actions, then destructive ones; menu-preferred actions come last.
  const rank = ({ next, variant, menu }: DetailAction) => (menu ? 3 : isDestructiveAction(variant) ? 2 : next ? 0 : 1);
  const primary = [...items].sort((a, b) => rank(a) - rank(b)).slice(0, 2);
  const rowWidth = header ? "" : inline ? "tw:justify-end" : "tw:w-full tw:justify-end";

  if (!items.length) return null;
  // One or two actions are shown right away as buttons; only a longer list needs the "More actions" menu.
  if (items.length <= 2) {
    return (
      <div data-actions-managed className={`tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-2 ${rowWidth}`}>
        {items.map((action) => <ActionButton key={action.key} action={action} />)}
      </div>
    );
  }
  // Always two buttons; on a narrow screen each label shortens with "…" instead of folding a second button away.
  const visible = primary;
  const secondary = items.filter((item) => !visible.includes(item));
  const normal = secondary.filter(({ variant }) => !isDestructiveAction(variant));
  const danger = secondary.filter(({ variant }) => isDestructiveAction(variant));
  const grouped = secondary.some(({ group }) => group);

  return (
    <div data-actions-managed className={`tw:relative tw:flex tw:min-w-0 tw:items-center tw:gap-2 ${rowWidth}`}>
      {visible.map((action) => <ActionButton key={action.key} action={action} />)}
      {secondary.length > 0 && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" size={header ? "icon" : "icon-sm"} aria-label="More actions" title="More actions"
            className={`tw:rounded-lg tw:border-transparent tw:bg-muted tw:text-foreground tw:hover:bg-muted/70 ${header ? "tw:size-11 tw:shrink-0 tw:rounded-full tw:sm:size-10" : "tw:size-11 tw:shrink-0 tw:sm:size-10"}`} />}>
            <MoreHorizontal aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side={header ? "bottom" : "top"} className={`${grouped ? MENU_GROUP_WIDTH : "tw:w-max"} tw:max-w-[calc(100vw-2rem)] tw:min-w-44`}>
            {grouped ? (
              <MenuGroups items={secondary}>
                {({ key, label, description, icon: Icon, disabled, loading, href, variant, onClick }) => (
                  <DropdownMenuItem key={key} disabled={disabled || loading} onClick={onClick} render={href ? <Link href={href} /> : undefined} className={groupedItemClass(variant)}>
                    <Icon aria-hidden="true" />
                    <MenuItemText label={label} description={description} variant={variant} />
                  </DropdownMenuItem>
                )}
              </MenuGroups>
            ) : [...normal, ...danger].map(({ key, label, icon: Icon, disabled, loading, href, variant, onClick }, index) => (
              <div key={key} role="presentation">
                {index === normal.length && normal.length > 0 && danger.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem variant={isDestructiveAction(variant) ? "destructive" : "default"} disabled={disabled || loading}
                  onClick={onClick} render={href ? <Link href={href} /> : undefined}
                  className={`tw:min-h-11 tw:whitespace-normal tw:sm:min-h-8 ${actionMenuClass(variant ?? "default") ?? ""}`}>
                  <Icon aria-hidden="true" />{label}
                </DropdownMenuItem>
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
