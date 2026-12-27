import type { PortalTextKey } from "@/modules/customer-portal/text";

/** Words both member forms show when a submit fails. */
export const FAILURE_KEYS = ["tooMany", "robotFailed", "robotWait", "robotLabel", "robotDown", "noInternet", "serverError"] as const satisfies readonly PortalTextKey[];
export type FailureText = Record<(typeof FAILURE_KEYS)[number], string>;
