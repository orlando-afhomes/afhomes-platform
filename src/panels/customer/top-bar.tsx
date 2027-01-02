"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type MouseEvent } from "react";
import { ArrowLeft, Coins, CreditCard, House, Phone, UserRound } from "lucide-react";
import { Pill, useGlide } from "./glide";

const HOME = "/customer";
const TABS = [
  { href: HOME, key: "home", icon: House },
  { href: "/customer/points", key: "points", icon: Coins },
  { href: "/customer/card", key: "card", icon: CreditCard },
  { href: "/customer/profile", key: "profile", icon: UserRound },
] as const;
/** Pages inside a tab. Their Back button goes to `up` when the page was opened directly. */
const INSIDE: Record<string, { tab: (typeof TABS)[number]["key"]; up: string }> = {
  "/customer/years": { tab: "points", up: "/customer/points" },
  "/customer/history": { tab: "points", up: "/customer/points" },
  "/customer/purchases": { tab: "points", up: "/customer/points" },
  "/customer/claim": { tab: "points", up: "/customer/points" },
  "/customer/receipt": { tab: "points", up: "/customer/purchases" },
  "/customer/buy": { tab: "card", up: "/customer/card" },
  "/customer/messages": { tab: "home", up: HOME },
  "/customer/places": { tab: "home", up: HOME },
  "/customer/tour": { tab: "home", up: "/customer/places" },
  "/customer/plan": { tab: "home", up: HOME },
  "/customer/bookings": { tab: "home", up: HOME },
  "/customer/bookings/room": { tab: "home", up: "/customer/bookings" },
  "/customer/bookings/table": { tab: "home", up: "/customer/bookings" },
};

type Text = Record<(typeof TABS)[number]["key"] | "back" | "menu" | "call" | "callShort" | "appName", string>;

/** A page the browser kept from before a sign-out must ask the server again. */
export function useFreshPage() {
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
}

/** The top bar and the four tabs. Back is always at the top left of every page except Home. */
export function TopBar({ text, phoneHref }: { text: Text; phoneHref: string }) {
  const path = usePathname();
  const router = useRouter();
  const trail = useRef<string[]>([]);
  const inside = INSIDE[path];
  const parent = inside?.up ?? HOME;
  const tabs = useGlide<HTMLElement>(TABS.find(({ href }) => href === path)?.key ?? inside?.tab);

  useEffect(() => {
    const visited = trail.current;
    if (visited.at(-1) === path) return;
    if (visited.at(-2) === path) visited.pop();
    else visited.push(path);
  }, [path]);

  useFreshPage();

  function goBack(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (trail.current.length < 2) {
      // Opened directly or reloaded: the link goes up to the parent, which takes this page's place in the trail.
      trail.current = [];
      return;
    }
    event.preventDefault();
    router.back();
  }

  return (
    <header className="member-bar">
      <div className="member-bar__start">
        {path === HOME ? (
          <span className="member-bar__brand">
            <Image src="/images/logo.png" alt="" width={2249} height={2560} sizes="44px" className="member-bar__logo" />
            <span>{text.appName}</span>
          </span>
        ) : (
          <Link href={parent} replace onClick={goBack} className="member-bar__back">
            <ArrowLeft aria-hidden="true" />
            {text.back}
          </Link>
        )}
      </div>
      <nav ref={tabs} aria-label={text.menu} className="member-tabs">
        {TABS.map(({ href, key, icon: Icon }) => {
          const current = path === href ? "page" : key === inside?.tab ? "true" : undefined;
          return (
            <Link key={href} href={href} aria-current={current} className="member-tabs__link">
              <Pill of={key} />
              <Icon aria-hidden="true" />
              <span>{text[key]}</span>
            </Link>
          );
        })}
      </nav>
      <a href={phoneHref} aria-label={text.call} className="member-bar__call">
        <Phone aria-hidden="true" />
        <span>{text.callShort}</span>
      </a>
    </header>
  );
}
