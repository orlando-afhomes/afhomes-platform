import Link from "next/link";
import { ChevronRight } from "lucide-react";

/** `badge` is a short word such as "2 new". */
export function PageLink({ href, badge, children }: { href: string; badge?: string; children: string }) {
  return (
    <Link href={href} className="member-more">
      <span>{children}</span>{" "}
      {badge ? <strong className="member-tag member-tag--current">{badge}</strong> : null}
      <ChevronRight aria-hidden="true" />
    </Link>
  );
}
