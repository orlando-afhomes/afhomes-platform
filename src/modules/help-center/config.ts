import { parseGoogleFormsUrl } from "./links";

export type HelpCenterConfigVariable =
  | "NEXT_PUBLIC_HELP_CENTER_FORM_URL"
  | "HELP_CENTER_REVIEW_URL"
  | "HELP_CENTER_REVIEWER_ACCOUNT_ID";

export type HelpCenterConfigIssue = {
  variable: HelpCenterConfigVariable;
  message: string;
};

/**
 * Pre-deploy check for the three Help Center settings. The result never contains the
 * configured values, so it is safe to print in a release log. The runtime keeps its own
 * fallbacks: a missing form link shows /contact, and a missing review link hides Review Tickets.
 */
export function checkHelpCenterConfig(input: {
  formUrl?: string | null;
  reviewUrl?: string | null;
  reviewerAccountId?: string | null;
}): { ok: boolean; issues: HelpCenterConfigIssue[] } {
  const issues: HelpCenterConfigIssue[] = [];

  if (!parseGoogleFormsUrl(input.formUrl)) {
    issues.push({
      variable: "NEXT_PUBLIC_HELP_CENTER_FORM_URL",
      message: "must be a published https://docs.google.com/forms/... or https://forms.gle/... link.",
    });
  }

  if (!parseGoogleFormsUrl(input.reviewUrl)) {
    issues.push({
      variable: "HELP_CENTER_REVIEW_URL",
      message: "must be the private https://docs.google.com/forms/... Responses link.",
    });
  }

  const accountId = input.reviewerAccountId?.trim() ?? "";
  if (!/^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(accountId)) {
    issues.push({
      variable: "HELP_CENTER_REVIEWER_ACCOUNT_ID",
      message: "must be the AFHomes account ID (UUID), not an email address or a Firebase UID.",
    });
  }

  return { ok: issues.length === 0, issues };
}
