# AFHomes Help Center production runbook

Operating instructions for the Google Forms Help Center. The plan is in [Help Center plan](README.md); environment settings are in [deployment.md](../../development/deployment.md). Owner decision 2026-12-01: Google Forms remains the production intake, an in-app ticketing module is not authorized, and support tickets are kept for one year after the last reply.

## Scope and access

- Anyone with a Google account can submit a ticket from `/help`; no AFHomes sign-in is needed. Owner decision 2026-12-01: a screenshot is required (images only, up to 10 files of 10 MB each). Google requires the submitter to sign in to Google for uploads, and records their name and email with the file. The app stores no ticket content; the images are stored in the owner's Google Drive.
- The **Review Tickets** shortcut opens the private Google Forms Responses tab. It requires the configured account ID and an active Super Administrator role, re-checked on every open.
- Only the reviewer and the owner should have access to the form, its responses and the linked sheet.

## One-time owner setup

1. Create **AFHomes Platform Support** in Google Forms under the company Google account.
2. Ask for a reply email (required, email format), request type (app problem, how-to question, suggestion), a short title, a description, and an optional affected page or feature. Add a required **Screenshots** file-upload question (image type only, up to 10 files, 10 MB each). Use text fields for everything else.
3. Put this notice in the form description, with the published `/privacy` address:
   > AFHomes uses your reply email only to answer this ticket. We keep tickets for one year after the last reply. Do not include passwords, customer details, ID numbers, or payment information. Read our Privacy Policy: `<published /privacy URL>`.
4. Set responder access to anyone with the link. Enable email notifications for new responses. Disable the public response summary. Restrict the linked responses sheet to the reviewer and the owner.
5. Copy the published form link to `NEXT_PUBLIC_HELP_CENTER_FORM_URL`.
6. Copy the private Responses tab link to `HELP_CENTER_REVIEW_URL`. Keep it server-only; never give it a `NEXT_PUBLIC_` name.
7. Set `HELP_CENTER_REVIEWER_ACCOUNT_ID` to the reviewer's AFHomes `userAccounts.id` (a UUID), not an email address or Firebase UID. Use the account that holds the active Super Administrator role.
8. Run the configuration check (below), then complete the go-live checklist.

## Pre-deploy configuration check

Run against the target environment before every release that touches the Help Center:

```bash
# Host or shell with the environment variables already set
npm run check:help-center

# Local run from an environment file
node --env-file=.env.staging node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/check-help-center-config.ts
```

It prints `Help Center configuration is valid.` and exits 0, or lists the failing variable names and exits 1. It never prints the configured values. The runtime fallbacks remain: a missing form link shows **Contact AFhomes**, and a missing review link hides **Review Tickets**.

## Triage

- Check new responses at least once each business day, or at the frequency the owner sets.
- Track status in the responses sheet: **New**, **In progress**, **Waiting on requester**, **Resolved**, **Closed**.
- Reply from the company mailbox. Ask only for what is needed to reproduce or answer the issue.
- Never ask for passwords, full government IDs, card numbers or payment evidence. If sensitive content arrives, do not copy it into the sheet; ask the requester to resend without it and remove it where possible.
- Escalate security, privacy or financial incidents to the owner and the Data Protection Officer immediately; preserve evidence.
- Mark duplicate or spam submissions and close them. If spam persists, follow the incident steps.
- Close a ticket when it is resolved. The **last reply** is the latest message in the thread from either side; record that date.

## Retention

- Keep the Google Forms response, the uploaded screenshots and the email thread for **one year after the last reply**, then delete them.
- Run a retention sweep quarterly. Delete the response in Google Forms, the images in the form's Drive folder (**View folder** in the Screenshots question), and the email thread. If the form has a linked sheet, check it separately and remove any remaining copy of the response. [Google Forms response storage](https://support.google.com/docs/answer/2917686)
- A legal hold pauses deletion. Do not delete earlier or without authorization.
- Keep a minimal deletion log outside the ticket system: date, ticket reference (not its content), and who deleted it. This log is an operations record, not a ticket archive.
- No automatic deletion exists. The period is recorded in doc 12 (2026-12-01 amendment), `src/modules/audit/retention.ts`, and the public Privacy Policy.

## Monitoring

- Before each release: run the configuration check.
- Monthly: open the form signed out, submit a test ticket from a test address, confirm the email alert arrives, confirm no response summary is public, confirm **Review Tickets** opens for the reviewer and is denied for another administrator, and confirm the form still accepts responses.
- Quarterly: retention sweep, Google account access review, and two-step verification check.
- Record each check (date, result, who ran it) in the owner's operations log.

## Incident and rollback

- **Form link missing or wrong:** leave or set `NEXT_PUBLIC_HELP_CENTER_FORM_URL` empty or invalid; `/help` shows **Contact AFhomes**. Fix the value and redeploy, then rerun the configuration check.
- **Review link exposed:** change the Google sharing settings, replace the responses link if needed, update `HELP_CENTER_REVIEW_URL`, rerun the check, and review who opened the form.
- **Spam flood:** restrict responder access or close the form temporarily; the `/contact` fallback stays available. Reopen after the mitigation.
- **Reviewer unavailable:** the code supports one reviewer account ID. The owner can point it at another account that holds the active Super Administrator role. A standing backup reviewer is an open decision.
- **Google outage:** the Help Center page still loads; the form may not. The `/contact` fallback remains the route.

## Go-live checklist

After the owner creates the form and sets the environment values:

- [ ] Form published; response notifications on; public response summary off; responses restricted.
- [ ] All three environment values set in the target environment; `npm run check:help-center` passes.
- [ ] Reviewer account holds the active Super Administrator role; **Review Tickets** is visible only to that account.
- [ ] Submission with a Google sign-in and two screenshots works on desktop and mobile; the screenshots appear in the Drive folder and the owner receives the email alert.
- [ ] Direct open of `/api/v1/help/review` is denied when signed out, as ordinary staff, and as another Super Administrator.
- [ ] `/help` links the Privacy Policy and states the one-year retention period.
- [ ] Relevant tests, type check, lint and build pass; browser QA results are recorded.
- [ ] Legal and the Data Protection Officer review the privacy wording and effective date.
- [ ] Owner approves production use.

## Open decisions and limits

- Response-time target or SLA: not approved; the owner must set one if it is required.
- Backup reviewer: not supported by the current single-account configuration.
- Google Workspace or Drive retention holds may outlast the one-year rule; confirm they agree.
- The app cannot audit or delete ticket contents; Google Forms and the company mailbox hold them.
- Visitors without a Google account cannot submit a ticket because of the required screenshot upload; they use the `/contact` fallback.
- No in-app status, assignment or SLA reporting. Those belong to the unapproved in-app ticketing option.
