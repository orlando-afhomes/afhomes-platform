"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  BellOff,
  BellRing,
  Building2,
  CheckCheck,
  FileText,
  Gift,
  Globe,
  HandCoins,
  Network,
  ShieldCheck,
  ShoppingCart,
  Tag,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { notificationDestination, notificationRowDestination } from "@/panels/admin/notifications/module-nav";
import type { AuditEventView } from "@/modules/audit/types";
import { formatNotificationTime } from "@/modules/notifications/format-time";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useEffectiveModuleIds } from "@/data/queries";
import { ADMIN_AREA_TABS, adminAreaHref, isNavRuleAllowed, type AdminAreaTabRule } from "@/panels/admin/navigation";
import { useNotifications } from "@/shared/providers/notifications-provider";
import { humanize } from "@/shared/lib/humanize";
import { cn } from "@/shared/lib/utils";
import { formatNotificationAction } from "@/modules/notifications/format-action";
import { formatBadgeCount } from "@/modules/notifications/unread";
import { Button, buttonVariants } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

const MAX_ROWS = 30;
export const ACTIVITY_HREF = "/admin/activity";

type ModuleVisual = { icon: LucideIcon; tone: string };

/** Icon and soft brand-token tint for each audit module; unknown modules fall back to a bell. */
const MODULE_VISUALS: Record<string, ModuleVisual> = {
  customers: { icon: UsersRound, tone: "tw:bg-(--color-teal)/10 tw:text-(--color-teal)" },
  sales: { icon: ShoppingCart, tone: "tw:bg-(--color-info)/10 tw:text-(--color-info)" },
  contracts: { icon: FileText, tone: "tw:bg-(--color-dashboard-violet)/10 tw:text-(--color-dashboard-violet)" },
  finance: { icon: Wallet, tone: "tw:bg-(--color-accent-strong)/10 tw:text-(--color-accent-strong)" },
  commissions: { icon: HandCoins, tone: "tw:bg-(--color-success)/10 tw:text-(--color-success-strong)" },
  membership: { icon: BadgeCheck, tone: "tw:bg-(--color-brand-primary)/10 tw:text-(--color-brand-primary)" },
  "stay-points": { icon: Gift, tone: "tw:bg-(--color-rose)/10 tw:text-(--color-rose)" },
  accreditation: { icon: ShieldCheck, tone: "tw:bg-(--color-indigo)/10 tw:text-(--color-indigo)" },
  "sales-network": { icon: Network, tone: "tw:bg-(--color-cyan)/10 tw:text-(--color-cyan)" },
  organization: { icon: Building2, tone: "tw:bg-(--color-orange)/10 tw:text-(--color-orange)" },
  "vip-products": { icon: Tag, tone: "tw:bg-(--color-burgundy)/10 tw:text-(--color-burgundy)" },
  experiences: { icon: Globe, tone: "tw:bg-(--color-teal)/10 tw:text-(--color-teal)" },
};

const FALLBACK_VISUAL: ModuleVisual = {
  icon: Bell,
  tone: "tw:bg-(--color-brand-soft) tw:text-(--color-brand-primary)",
};

/** The event's own destination when the viewer can open it; otherwise Activity. */
export function notificationHref(
  event: Pick<AuditEventView, "module" | "action"> & Partial<Pick<AuditEventView, "entityType" | "entityId">>,
  grantedModules: Parameters<typeof isNavRuleAllowed>[1],
  grantedOperations: Parameters<typeof isNavRuleAllowed>[2],
): string {
  const row = event.entityType && event.entityId ? notificationRowDestination({ ...event, entityType: event.entityType, entityId: event.entityId }) : undefined;
  const { area, tab } = row ?? notificationDestination(event);
  const tabs = ADMIN_AREA_TABS[area] as readonly AdminAreaTabRule[] | undefined;
  const index = tabs?.findIndex(({ value }) => value === tab) ?? -1;
  if (index >= 0 && tabs && isNavRuleAllowed(tabs[index].rule, grantedModules, grantedOperations)) {
    const href = adminAreaHref(area);
    return index === 0 ? href : `${href}?tab=${tab}`;
  }
  return ACTIVITY_HREF;
}

export function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const { unreadTotal, unreadIds, events, denied, markAllRead } = useNotifications();
  const modules = useEffectiveModuleIds();
  const { operations } = useAccessSnapshot();
  const visible = useMemo(
    () => events.map((event) => ({ event, href: notificationHref(event, modules, operations) })).slice(0, MAX_ROWS),
    [events, modules, operations],
  );
  const badge = formatBadgeCount(unreadTotal);
  const triggerLabel = unreadTotal > 0 ? `Notifications, ${unreadTotal} unread` : "Notifications, none unread";
  const statusLine = denied
    ? "Unavailable for this account"
    : unreadTotal > 0
      ? "Latest account activity"
      : "You're all caught up";

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label={triggerLabel} className="tw:relative" />}
      >
        <Bell aria-hidden="true" />
        {unreadTotal > 0 ? (
          <span
            aria-hidden="true"
            className="tw:absolute tw:-top-0.5 tw:-right-0.5 tw:flex tw:h-5 tw:min-w-5 tw:items-center tw:justify-center tw:rounded-full tw:bg-destructive tw:px-1 tw:text-[11px] tw:font-bold tw:leading-none tw:text-white tw:tabular-nums tw:ring-2 tw:ring-background"
          >
            {badge}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={10}
        className="tw:w-[26rem] tw:max-w-[calc(100vw-2rem)] tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-popover tw:p-0 tw:shadow-[0_24px_56px_-12px_rgba(14,43,32,0.30),0_8px_18px_-8px_rgba(14,43,32,0.16)] tw:ring-0"
      >
        <div className="tw:relative tw:shrink-0 tw:overflow-hidden tw:bg-[linear-gradient(130deg,var(--color-brand-deep)_0%,var(--color-brand-primary)_58%,var(--color-brand-secondary)_100%)] tw:px-4 tw:py-3.5 tw:text-white">
          <span
            aria-hidden="true"
            className="tw:pointer-events-none tw:absolute tw:-top-12 tw:-right-8 tw:size-36 tw:rounded-full tw:bg-(--color-accent-light)/20 tw:blur-2xl"
          />
          <div className="tw:relative tw:flex tw:items-center tw:gap-3">
            <span className="tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-white/10 tw:text-(--color-accent-light) tw:ring-1 tw:ring-white/15">
              <Bell aria-hidden="true" className="tw:size-[18px]" />
            </span>
            <div className="tw:min-w-0 tw:flex-1">
              <p className="tw:text-[15px] tw:font-semibold tw:leading-tight tw:tracking-[-0.01em] tw:text-white">Notifications</p>
              <p className="tw:mt-0.5 tw:truncate tw:text-xs tw:text-white/80">{statusLine}</p>
            </div>
            {!denied && unreadTotal > 0 ? (
              <span className="tw:inline-flex tw:shrink-0 tw:items-center tw:gap-1.5 tw:rounded-full tw:bg-white/10 tw:px-2.5 tw:py-1 tw:text-[11px] tw:font-semibold tw:text-white tw:ring-1 tw:ring-white/15">
                <span aria-hidden="true" className="tw:size-1.5 tw:rounded-full tw:bg-(--color-accent-light)" />
                {unreadTotal} unread
              </span>
            ) : null}
          </div>
        </div>

        {denied ? (
          <div className="tw:flex tw:flex-col tw:items-center tw:gap-2 tw:px-6 tw:py-10 tw:text-center">
            <span className="tw:flex tw:size-11 tw:items-center tw:justify-center tw:rounded-2xl tw:bg-muted tw:text-muted-foreground">
              <BellOff aria-hidden="true" className="tw:size-5" />
            </span>
            <p className="tw:mt-1 tw:text-sm tw:font-semibold tw:text-foreground">Notifications unavailable</p>
            <p className="tw:max-w-64 tw:text-xs tw:leading-relaxed tw:text-muted-foreground">
              Notifications are not available for this account.
            </p>
          </div>
        ) : (
          <>
            {visible.length === 0 ? (
              <div className="tw:flex tw:flex-col tw:items-center tw:gap-2 tw:px-6 tw:py-10 tw:text-center">
                <span className="tw:flex tw:size-11 tw:items-center tw:justify-center tw:rounded-2xl tw:bg-(--color-brand-soft) tw:text-(--color-brand-primary)">
                  <BellRing aria-hidden="true" className="tw:size-5" />
                </span>
                <p className="tw:mt-1 tw:text-sm tw:font-semibold tw:text-foreground">You&apos;re all caught up</p>
                <p className="tw:max-w-60 tw:text-xs tw:leading-relaxed tw:text-muted-foreground">
                  New activity will show up here.
                </p>
              </div>
            ) : (
              <div className="tw:max-h-[21rem] tw:overflow-y-auto tw:overscroll-contain">
                <div className="tw:divide-y tw:divide-border/60">
                  {visible.map(({ event, href }) => {
                    const unread = unreadIds.has(event.id);
                    const visual = MODULE_VISUALS[event.module] ?? FALLBACK_VISUAL;
                    const Icon = visual.icon;
                    return (
                      <DropdownMenuItem
                        key={event.id}
                        render={<Link href={href} />}
                        className={cn(
                          "tw:group/notification tw:flex tw:min-h-11 tw:items-start tw:gap-3 tw:rounded-none tw:px-4 tw:py-3 tw:normal-case tw:outline-hidden tw:transition-colors tw:focus:bg-(--color-brand-soft) tw:focus:text-foreground",
                          unread ? "tw:bg-(--color-bg-unread)/50 tw:hover:bg-(--color-bg-unread)/70" : "tw:bg-transparent tw:hover:bg-muted/70",
                        )}
                      >
                        <span
                          className={cn(
                            "tw:relative tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:transition-transform tw:duration-150 tw:group-focus/notification:scale-[1.04]",
                            visual.tone,
                          )}
                        >
                          <Icon aria-hidden="true" className="tw:size-[17px]" />
                          {unread ? (
                            <span
                              aria-hidden="true"
                              className="tw:absolute tw:-top-1 tw:-right-1 tw:size-3 tw:rounded-full tw:border-2 tw:border-white tw:bg-destructive"
                            />
                          ) : null}
                        </span>
                        <span className="tw:min-w-0 tw:flex-1">
                          <span className="tw:flex tw:items-baseline tw:gap-2">
                            <span
                              className={cn(
                                "tw:min-w-0 tw:truncate tw:text-[15px] tw:leading-5 tw:tracking-[-0.01em] tw:text-foreground",
                                unread ? "tw:font-semibold" : "tw:font-medium",
                              )}
                            >
                              {unread ? <span className="tw:sr-only">Unread: </span> : null}
                              {event.actorName}
                            </span>
                            <time
                              dateTime={event.timestamp}
                              className="tw:ml-auto tw:shrink-0 tw:whitespace-nowrap tw:text-xs tw:font-medium tw:text-(--color-text-secondary) tw:tabular-nums"
                            >
                              {formatNotificationTime(event.timestamp)}
                            </time>
                          </span>
                          <span className="tw:mt-0.5 tw:block tw:truncate tw:text-[13px] tw:leading-5">
                            <span className={unread ? "tw:font-medium tw:text-foreground tw:capitalize" : "tw:font-normal tw:text-(--color-text-secondary) tw:capitalize"}>
                              {formatNotificationAction(event.action)}
                            </span>
                          </span>
                          <span className="tw:mt-1.5 tw:inline-flex tw:items-center tw:rounded-md tw:bg-foreground/5 tw:px-1.5 tw:py-0.5 tw:text-[11px] tw:font-medium tw:tracking-wide tw:text-(--color-text-secondary)">
                            {humanize(event.module)}
                          </span>
                        </span>
                      </DropdownMenuItem>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="tw:flex tw:shrink-0 tw:items-center tw:gap-2 tw:border-t tw:border-border/70 tw:bg-muted/60 tw:px-3 tw:py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  markAllRead();
                  setOpen(false);
                }}
                disabled={unreadTotal === 0}
                className="tw:h-9 tw:flex-1 tw:rounded-xl tw:bg-card tw:text-[13px] tw:shadow-xs"
              >
                <CheckCheck aria-hidden="true" />
                Mark all read
              </Button>
              <Link
                href={ACTIVITY_HREF}
                onClick={() => setOpen(false)}
                className={buttonVariants({ variant: "primary", size: "sm", className: "tw:h-9 tw:flex-1 tw:rounded-xl tw:text-[13px]" })}
              >
                View all activity
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
