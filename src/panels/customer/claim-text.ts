import type { PortalTextKey } from "@/modules/customer-portal/text";

/** The words of the claim page that the phone needs. */
export const CLAIM_KEYS = [
  "claimTitle", "claimArrived", "claimSafe", "claimNow", "claimForYou", "claimAuto", "saved", "pointsWord", "split", "myPoints", "goHome",
  "noInternet", "serverError", "signedOut", "tooMany", "counterStopped",
] as const satisfies readonly PortalTextKey[];
export type ClaimText = Record<(typeof CLAIM_KEYS)[number] | "done" | "years", string>;
