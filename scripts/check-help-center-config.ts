// Pre-deploy check for the Help Center settings. Run it against the target environment:
//   npm run check:help-center
//   node --env-file=.env.staging node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/check-help-center-config.ts
// It prints only variable names and problems, never the configured values.
import { checkHelpCenterConfig } from "../src/modules/help-center/config";

const result = checkHelpCenterConfig({
  formUrl: process.env.NEXT_PUBLIC_HELP_CENTER_FORM_URL,
  reviewUrl: process.env.HELP_CENTER_REVIEW_URL,
  reviewerAccountId: process.env.HELP_CENTER_REVIEWER_ACCOUNT_ID,
});

if (result.ok) {
  console.log("Help Center configuration is valid.");
} else {
  console.error("Help Center configuration is not ready for release:");
  for (const issue of result.issues) console.error(`- ${issue.variable}: ${issue.message}`);
  process.exitCode = 1;
}
