import "server-only";
import { activeRoles } from "@/modules/identity/active-roles";
import { parseGoogleFormsUrl } from "@/modules/help-center/links";
import type { Actor } from "@/server/auth/actor";

/**
 * Private help-ticket review. The review link is server-only; the client learns only
 * whether this account may review, and every open re-checks the account and role.
 */
function reviewerAccountId(): string | null {
  return process.env.HELP_CENTER_REVIEWER_ACCOUNT_ID?.trim() || null;
}

/** A UUID may be configured with or without hyphens; compare the same form. */
function normalizeAccountId(value: string): string {
  return value.replaceAll("-", "").toLowerCase();
}

function reviewUrl(): string | null {
  return parseGoogleFormsUrl(process.env.HELP_CENTER_REVIEW_URL);
}

export function canReviewHelpTickets(actor: Actor): boolean {
  const accountId = reviewerAccountId();
  return Boolean(accountId && reviewUrl() && normalizeAccountId(actor.userId) === normalizeAccountId(accountId) && activeRoles(actor.identity).includes("super_admin"));
}

export function helpReviewUrlFor(actor: Actor): string | null {
  return canReviewHelpTickets(actor) ? reviewUrl() : null;
}
