import type { PortalTier } from "@/modules/customer-portal/types";

/** The member's picture in a ring of their card's color, over their initials, which show until it has loaded. Always beside the name, so it is not read out. */
export function Face({ name, tier, photoUrl, size = "small" }: { name: string; tier: PortalTier; photoUrl: string | null; size?: "small" | "large" }) {
  const words = name.split(/\s+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => word?.[0] ?? "").join("").toUpperCase();
  return (
    <span aria-hidden="true" className={`member-face member-face--${tier} member-face--${size}`}>
      <span translate="no">{initials}</span>
      {/* eslint-disable-next-line @next/next/no-img-element -- private picture: the image optimizer does not send the member's cookie */}
      {photoUrl ? <img src={photoUrl} alt="" /> : null}
    </span>
  );
}
