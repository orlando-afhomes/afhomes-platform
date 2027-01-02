"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { portalCall } from "./portal-call";

export type MessageItem = { id: string; day: string; text: string; more?: string; href: string; unread: boolean };

/** Showing the page is reading it: the new ones are marked as seen, but keep their "New" sign until the member leaves. */
export function MessageList({ items, newWord }: { items: MessageItem[]; newWord: string }) {
  const router = useRouter();
  const [fresh, setFresh] = useState<readonly string[]>([]);
  const unread = items.filter((item) => item.unread).map((item) => item.id).join(" ");

  useEffect(() => {
    if (!unread) return;
    let left = false;
    const seen = unread.split(" ");
    void portalCall("messages", { json: { seen } }).then((reply) => {
      // When this fails they simply stay new for the next visit.
      if (!reply.ok) return;
      // An answer that comes after the member left must not bring the signs back.
      if (!left) setFresh((now) => [...now, ...seen]);
      router.refresh();
    });
    return () => { left = true; };
  }, [unread, router]);
  // Next.js keeps a page it left in memory; the next visit starts without the old signs.
  useEffect(() => () => setFresh([]), []);

  return (
    <ul>
      {items.map(({ id, day, text, more, href, unread: isUnread }) => {
        const isNew = isUnread || fresh.includes(id);
        return (
          <li key={id}>
            <Link href={href} className="member-message" data-new={isNew || undefined}>
              <div>
                <p className="member-message__day">{isNew ? <strong className="member-tag member-tag--current">{newWord}</strong> : null}<span>{day}</span></p>
                <p className="member-message__text">{text}</p>
                {more ? <p>{more}</p> : null}
              </div>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
