import { describe, expect, it } from "vitest";
import { checkHelpCenterConfig } from "./config";

const FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSexample/viewform";
const REVIEW_URL = "https://docs.google.com/forms/d/e/1FAIpQLSexample/edit#responses";
const ACCOUNT_ID = "0123456789abcdef0123456789abcdef";

function check(overrides: Partial<Parameters<typeof checkHelpCenterConfig>[0]> = {}) {
  return checkHelpCenterConfig({ formUrl: FORM_URL, reviewUrl: REVIEW_URL, reviewerAccountId: ACCOUNT_ID, ...overrides });
}

describe("Help Center pre-deploy configuration", () => {
  it("accepts the three valid settings", () => {
    expect(check()).toEqual({ ok: true, issues: [] });
    expect(check({ reviewerAccountId: "01234567-89ab-cdef-0123-456789abcdef" }).ok).toBe(true);
    expect(check({ formUrl: ` ${FORM_URL} `, reviewerAccountId: ` ${ACCOUNT_ID} ` }).ok).toBe(true);
  });

  it("rejects a missing or non-Google form link", () => {
    for (const formUrl of [undefined, null, "", "https://example.com/forms/not-google", "http://docs.google.com/forms/x"]) {
      const result = check({ formUrl });
      expect(result.ok).toBe(false);
      expect(result.issues.map((issue) => issue.variable)).toContain("NEXT_PUBLIC_HELP_CENTER_FORM_URL");
    }
  });

  it("rejects a missing or non-Google review link", () => {
    for (const reviewUrl of [undefined, null, "", "https://docs.google.com/document/d/not-a-form"]) {
      const result = check({ reviewUrl });
      expect(result.ok).toBe(false);
      expect(result.issues.map((issue) => issue.variable)).toContain("HELP_CENTER_REVIEW_URL");
    }
  });

  it("rejects an email address or Firebase UID as the reviewer account", () => {
    for (const reviewerAccountId of [undefined, null, "", "orlando@example.com", "abc123firebaseuid", "not-a-uuid"]) {
      const result = check({ reviewerAccountId });
      expect(result.ok).toBe(false);
      expect(result.issues.map((issue) => issue.variable)).toContain("HELP_CENTER_REVIEWER_ACCOUNT_ID");
    }
  });

  it("never returns the configured values", () => {
    const result = check({ formUrl: "https://example.com/leak", reviewUrl: "https://example.com/leak", reviewerAccountId: "orlando@example.com" });
    const text = JSON.stringify(result);
    expect(text).not.toContain("example.com/leak");
    expect(text).not.toContain("orlando@example.com");
  });
});
