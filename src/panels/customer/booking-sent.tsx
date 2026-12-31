"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CircleCheck } from "lucide-react";
import { fillText } from "@/modules/customer-portal/fill-text";

/** It is only a request: nothing here may say that the booking is confirmed. */
export function BookingSent({ reference, text }: { reference: string; text: Record<"bookSent" | "bookSentText" | "bookRequestOnly" | "bookSee" | "goHome", string> }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <div className="member-form member-thanks">
      <CircleCheck aria-hidden="true" />
      <h2 ref={title} tabIndex={-1}>{text.bookSent}</h2>
      <p>{text.bookRequestOnly}</p>
      <p>{fillText(text.bookSentText, [reference])}</p>
      <Link href="/customer/bookings" className="member-button">{text.bookSee}</Link>
      <Link href="/customer" className="member-button member-button--plain">{text.goHome}</Link>
    </div>
  );
}
