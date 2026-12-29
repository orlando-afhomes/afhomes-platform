"use client";

import { Fragment, type ReactNode } from "react";
import { DropdownMenuGroup, DropdownMenuLabel, DropdownMenuSeparator } from "@/shared/ui/dropdown-menu";
import { actionMenuClass, isDestructiveAction, type ActionVariant } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";

/** Optional extras of a menu action. A menu whose items name a group shows one "Manage" heading and keeps each item's own color. */
export type MenuGroupProps = {
  /** Groups are split by a divider line, without their own heading (owner decision, 2026-12-29). Items of one group must be next to each other. */
  group?: string;
  /** One short line under the label, for actions that are easy to mix up. */
  description?: string;
};

export const MENU_GROUP_WIDTH = "tw:w-70";

// The shared menu item turns every label the same color while pointed at; a grouped item keeps its own.
const FOCUS_COLOR: Partial<Record<ActionVariant, string>> = {
  info: "tw:focus:text-info",
  success: "tw:focus:text-success",
  warning: "tw:focus:text-warning",
  teal: "tw:focus:text-(--color-teal)",
  violet: "tw:focus:text-(--color-dashboard-violet)",
  rose: "tw:focus:text-(--color-rose)",
  orange: "tw:focus:text-(--color-orange)",
  gray: "tw:focus:text-gray-600",
  indigo: "tw:focus:text-(--color-indigo)",
  cyan: "tw:focus:text-(--color-cyan)",
  primary: "tw:focus:text-primary",
};

/** Item classes: its own text color, or solid red for the one action that cannot be undone. */
export function groupedItemClass(variant: ActionVariant | null | undefined): string {
  return cn(
    "tw:min-h-11 tw:gap-3 tw:px-3 tw:py-1.5 tw:font-semibold tw:not-data-[variant=destructive]:focus:**:text-inherit",
    isDestructiveAction(variant)
      ? "tw:bg-destructive tw:text-white tw:focus:bg-destructive tw:focus:text-white tw:focus:ring-2 tw:focus:ring-destructive/40"
      : [actionMenuClass(variant), variant && FOCUS_COLOR[variant]],
  );
}

export function MenuItemText({ label, description, variant }: { label: string; description?: string; variant?: ActionVariant | null }) {
  if (!description) return label;
  return (
    <span className="tw:flex tw:flex-col">
      <span>{label}</span>
      <span className={cn("tw:text-xs tw:font-normal tw:normal-case", !isDestructiveAction(variant) && "tw:text-muted-foreground")}>{description}</span>
    </span>
  );
}

export function MenuGroups<T extends MenuGroupProps & { key: string }>({ items, children }: { items: readonly T[]; children: (item: T) => ReactNode }) {
  const groups: { name?: string; items: T[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return groups.map(({ name, items: members }, index) => (
    <Fragment key={members[0].key}>
      {index > 0 ? <DropdownMenuSeparator /> : null}
      <DropdownMenuGroup>
        {index === 0 && name ? <DropdownMenuLabel className="tw:px-3">Manage</DropdownMenuLabel> : null}
        {members.map(children)}
      </DropdownMenuGroup>
    </Fragment>
  ));
}
