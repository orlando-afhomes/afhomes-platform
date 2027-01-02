import { TriangleAlert } from "lucide-react";
import type { PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalCardNotice } from "@/modules/customer-portal/types";
import { CallLink } from "./call-link";

const WORDS = {
  hold: ["holdTitle", "holdText"],
  suspended: ["suspendedTitle", "suspendedText"],
  expired: ["expiredTitle", "expiredText"],
  stopped: ["stoppedTitle", "stoppedText"],
} as const;

/** At the top of every page when the card cannot be used today. */
export function NoticeBand({ notice, t }: { notice: PortalCardNotice; t: PortalTranslate }) {
  if (!notice) return null;
  const [title, text] = WORDS[notice];
  return (
    <section className="member-notice" aria-labelledby="member-notice-title">
      <TriangleAlert aria-hidden="true" />
      <div>
        <h2 id="member-notice-title">{t(title)}</h2>
        <p>{t(text)}</p>
      </div>
      <CallLink t={t} />
    </section>
  );
}
