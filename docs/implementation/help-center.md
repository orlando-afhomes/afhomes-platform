# AFHomes Help Center

Implementation plan for public and Staff Panel support tickets. This document records the plan. Project-owner authorization is required before implementation and production rollout.

Production operations are in the [Help Center runbook](help-center-runbook.md).

## What people will see

- Create one **Help Center** at `/help`. Link to it from **Explore** and the public website footer, and from the account menu in the Staff Panel. Anyone can open it; submitting needs a Google sign-in (not an AFHomes sign-in) because the form requires screenshots.
- Give the page one main action, **Submit a Ticket**, which opens the company’s Google Form in a new tab. Include a link to the existing FAQ and a short explanation that the form is for help with the AFHomes website or Staff Panel.
- If the form link is missing or invalid, show the official AFHomes contact link in place of the submit button.

## How tickets work

- Create **AFHomes Platform Support** in Google Forms under Orlando Dela Cruz’s company Google account. Publish it with responder access set to anyone with the link. Ask for a reply email, request type, short title, and description. Make the affected page or feature optional. Accept app problems, how-to questions, and suggestions. [Google Forms responder access](https://support.google.com/docs/answer/2839588)
- Owner change 2026-12-01: add a required **Screenshots** upload (images only, up to 10 files, 10 MB each, stored in the owner's Google Drive). Use text fields for the rest and ask people to leave out passwords, customer details, IDs, and payment information. Show a confirmation after submission and keep the public response summary disabled. Orlando receives new-ticket emails and replies directly. [Google Forms response settings](https://support.google.com/docs/answer/139706)
- Add **Review Tickets** to Orlando’s Staff Panel account menu. It opens the private Google Forms Responses tab. For the shortcut, AFHomes checks that the signed-in account matches Orlando’s configured account ID and still has the active Super Administrator role. Google separately keeps responses private to Orlando’s company account, including when someone tries the Google link directly. [Google Forms sharing controls](https://support.google.com/docs/answer/2917111)
- Configure the submit and review links separately. Keep the review link on the server and check access again whenever the shortcut is opened. Google Forms holds the tickets, so the app needs no new ticket database.

## Production readiness (owner decision, 2026-12-01)

- Google Forms remains the production intake. An in-app ticketing module is not authorized; tickets stay in Google Forms and the app stores no ticket records.
- Support tickets are kept for one year after the last reply, then deleted by the reviewer. The period is recorded in doc 12 (2026-12-01 amendment), `src/modules/audit/retention.ts`, and the public `/privacy` retention table. The `/help` page links the Privacy Policy and states the period.
- Run `npm run check:help-center` against the target environment before release. It checks the form URL, the private review URL and the reviewer account ID, prints no values, and exits 1 when the configuration is not ready.
- Setup, triage, retention, monitoring, incident and go-live steps are in the [runbook](help-center-runbook.md).
- Creating the forms, enabling response notifications, disabling the public response summary, setting the environment values and approving production use remain owner actions. Legal and the Data Protection Officer should review the privacy wording before go-live.

## Verification and rollout

- On desktop and mobile, check that a signed-out visitor and a signed-in staff user can reach the same Help Center and open the form. Verify keyboard access and the contact fallback.
- Submit a test ticket while signed out of Google. Confirm it appears in Orlando’s Responses tab, he receives an email alert, and the submitter cannot view responses.
- Verify the review shortcut works for Orlando and stays hidden for everyone else. Try opening it directly while signed out, as ordinary staff, and as a different Super Administrator. Confirm access is denied in all three cases.
- Run `npm run check:help-center` in the target environment, then the relevant automated tests, type check, lint, and build. Live setup requires access to Orlando’s company Google account and separate approval to enable the feature in production.
