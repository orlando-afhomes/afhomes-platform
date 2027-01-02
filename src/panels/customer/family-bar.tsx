"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Phone } from "lucide-react";
import { useFreshPage } from "./top-bar";

const HOME = "/customer/family";

export function FamilyBar({ text, phoneHref }: { text: Record<"back" | "call" | "callShort" | "appName", string>; phoneHref: string }) {
  const path = usePathname();
  useFreshPage();
  return (
    <header className="member-bar">
      <div className="member-bar__start">
        {path === HOME ? (
          <span className="member-bar__brand">
            <Image src="/images/logo.png" alt="" width={2249} height={2560} sizes="44px" className="member-bar__logo" />
            <span>{text.appName}</span>
          </span>
        ) : (
          <Link href={HOME} replace className="member-bar__back">
            <ArrowLeft aria-hidden="true" />
            {text.back}
          </Link>
        )}
      </div>
      <a href={phoneHref} aria-label={text.call} className="member-bar__call">
        <Phone aria-hidden="true" />
        <span>{text.callShort}</span>
      </a>
    </header>
  );
}
