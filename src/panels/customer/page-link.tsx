import Link from "next/link";
import { ChevronRight } from "lucide-react";

export function PageLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="member-more">
      <span>{children}</span>
      <ChevronRight aria-hidden="true" />
    </Link>
  );
}
