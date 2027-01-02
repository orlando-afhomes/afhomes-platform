# AFHomes Production Deployment Runbook

## 1. Step-by-step production deployment

1. **Confirm the release target.** Use Firebase project `afhomes-platform`, App Hosting backend `afhomes-platform` in Singapore (`asia-southeast1`), and Node 24. The GitHub source is `orlando-afhomes/afhomes-platform` with `release/v1.0` as the production branch (force-push and deletion blocked; since 2026-12-08 the owner may command a direct push without a pull request). The live Firebase URL is [AFHomes production](https://afhomes-platform--afhomes-platform.asia-southeast1.hosted.app). Follow the owner authorization rules before changing Git, production resources, or data. [Agent operating rules](../../AGENTS.md)
2. **Rehearse on `develop`.** Run `npx tsc --noEmit`, `npm run lint`, `npm run build`, and the client and module suites with `npm test -- --exclude "src/server/**" --exclude "src/app/api/**"`. Start the disposable Auth, SQL Connect, and Storage emulators with `npm run emulators:test`, load test fixtures with `npm run db:seed:test`, then run `npm run test:emulators` to run the server and API suites serially. Check the affected workflows, sign-in, role boundaries, and private files. Record the tested revision and actual results. [Testing guide](../development/testing.md)
3. **Check database and Storage changes if the release needs them.** The production SQL Connect service is `afhomes`, backed by database `afhomes` on Cloud SQL instance `afhomes-prod`. Keep `dataconnect-production/` schema and connectors aligned with the reviewed `dataconnect/` sources while preserving each environment's configuration. Compile and preview the production schema diff using `--config firebase-production.json --project afhomes-platform`. Review the diff, verify the recovery point, and apply any approved migration and connector deploy as separate operations. After applying the audit SQL, verify the app role can delete audit rows for the permanent-delete cleanup path: `select has_table_privilege('<app_role>', 'audit_event', 'DELETE');` must return `true`, while the trigger still refuses every update. For Storage rules, verify the deploy target is the private `afhomes-platform-private` bucket. Preserve server-only object access and bucket-scoped runtime permissions. [Production database guide](../implementation/02-full-stack/03-production/01-database.md)
4. **Verify hosting, sign-in, and secrets.** Check Firebase Auth, Cloudflare Turnstile, SQL Connect, and the Storage bucket settings against `apphosting.yaml` and `apphosting-release.yaml`. Set public build-time values before App Hosting builds the app. Store private values in Secret Manager and confirm the runtime can read the approved secret references. For an initial setup or a replacement backend, connect GitHub, select the protected live branch and `release` environment, then validate the deployment with `RESTRICTED_ACCESS=1` before opening public pages. Keep the existing database and Auth when replacing App Hosting. For a new database, verify the approved initial admin setup, append-only audit protection, automatic backups, and recovery settings before opening access. [Deployment design](../development/deployment.md)
5. **Approve and merge the release.** Open a pull request from the tested changes into `release/v1.0` and wait for the **Verify release** check, or, when the owner commands "merge it without PR", push the tested commit directly to `release/v1.0`. The owner-approved merge or push authorizes the app rollout. The configured Firebase App Hosting backend builds the merged commit automatically. After merging, match the full GitHub commit ID to the Firebase **Rollouts** entry and wait until it becomes **Current**. The approved merge of PR #2 verified this flow with release `103908c`.
6. **Run production smoke checks.** On the live URL, expect 200 on `/` and `/login`, a redirect to login on signed-out `/admin`, and 401 on the signed-out `/api/v1/customers` endpoint. Sign in with an approved account and check the affected area and SQL Connect reads. If the release changes private file handling, use an authorized disposable draft and synthetic file. Verify the signed-in upload and read, confirm the same URL is denied while signed out, then verify removal of the test draft and file. Record the commit, rollout result, and smoke checks. [Generated deployment evidence](deployment-evidence.md)
7. **Handle a failed release.** Check App Hosting **Rollouts** for the build status, then open its Cloud Build logs. For a runtime failure, use the backend's **Logs** tab or Cloud Logging. If live checks fail, use **Rollouts** to restore a previously verified app build that uses `afhomes-platform-private`. Rebuild from the known GitHub commit if the earlier build has expired. For database recovery, restore an approved backup into an isolated Cloud SQL instance and verify it with a read-only query before any decision about production.

## 2. Errors encountered, checks, and solutions

| Symptom | What to check | Solution or next action |
| --- | --- | --- |
| SQL Connect deploy reported a `serviceusage` permission error during first setup | Confirm whether Cloud SQL is still provisioning. | Wait for the instance to become runnable, then retry once. Inspect IAM only if the error remains after provisioning. |
| SQL Connect reported an incompatible database schema | Inspect the production `dataconnect:sql:diff` output and check whether the schema is missing or behind. | Review the required changes, apply the authorized migration, and deploy the connectors with the same production config. |
| SQL Connect compile could not read `..\dataconnect\connector\connector.yaml` | Check the source paths relative to the project directory. | Use the production copy under `dataconnect-production/` instead of parent-directory references, and compile again. |
| Initial browser ZIP upload exceeded the browser tool's size limit | Confirm the deployment source and size. | The initial setup used a CLI source upload. Routine releases use the GitHub connection and build the approved commit. |
| Cloud Run rejected a duplicate `VERIFY_QUOTA_SECRET` environment variable | Look for two entries in `apphosting.yaml`. Firebase CLI may add a secret reference automatically. | Keep one Secret Manager reference per variable and rebuild. |
| “The robot check is not available right now” in a local build | Check if the Turnstile public build-time key was present during the build. | Use Cloudflare test keys for local testing and rebuild. Use the authorized production widget and secret in production. |
| Cloudflare cleared a hostname entry without adding it | Look for the **Add … as a custom hostname** suggestion. | Wait for the suggestion, click it, save, and verify the hostname appears on the widget. |
| Sign-in returned “This request did not come from this site” | Compare the browser's public origin with the trusted forwarded host and protocol in App Hosting. | Keep the existing public-origin handling in `src/server/api/origin.ts` and re-run the login check. |
| Sign-in succeeded but restricted pages redirected back to login | Check whether `GET /api/v1/session` returns 200 and whether the proxy calls the public App Hosting address. | Use the public address through `selfOrigin` in `src/proxy.ts`. Keep server session verification active. |
| **Save Draft** reported “Sign in to continue” after the form was left open | Check the session and look for a saved record before retrying. | Sign in again if the session expired. If a draft exists, resume it. A successful create returns 201. Verify the file separately. |
| Private upload could not proceed because the customer wizard showed no cards | Check for active, approved products and payment schemes in the production catalog. | Load or activate only approved company configurations. Reopen the wizard and verify the choices before testing the upload. |
| Automated Chrome file selection was blocked | Check the upload permission prompt and whether the extension can access local files. | Ask the operator to select the synthetic test file manually. Resume the draft and verify both signed-in and signed-out access after submission. |
| The App Hosting runtime only had Storage Object Viewer | Check the active bucket and the App Hosting service account's permissions on it. A viewer role cannot upload objects. | Apply the approved bucket-scoped **Storage Object User** grant on the correct private bucket. Keep anonymous access denied. |
| `firebase dataconnect:execute` printed `UV_HANDLE_CLOSING` on Windows | Check the structured output and read back the target records. The CLI can exit nonzero after the operation succeeds. | Verify state before retrying a write. For a partial catalog check, compare the exact keys and counts before taking further action. |
| Firebase rollout command rejected `--location` | Check the installed Firebase CLI help. | Use `firebase apphosting:rollouts:create afhomes-platform --project afhomes-platform --git-commit <commit> --non-interactive` for a manual rollout when authorized, or use Firebase Console. Normal releases roll out automatically. |
| GitHub said the protected release PR was not mergeable after the check passed | Check the release rulesets, PR head commit, and whether the merge identity is authorized for the administrator-only rule. | Have the authorized administrator merge the approved PR after confirming the required check passed. The successful setup used the administrator merge for the update rule while the independent release-check ruleset remained in force. |
| The test emulator ports were already in use, or a second `next dev` instance failed to start | Check which project and ports are running and whether the test emulator already has fixtures. | Reuse the verified disposable test emulators, or start isolated ones. Verify the project and ports before seeding. For a second Next.js instance, use the built app on another port. |
| Initial Super Admin credentials needed replacement | Verify who owns the account and confirm the current sign-in state before opening production. | Have the owner set an approved strong password through Firebase Auth, then verify sign-in. Keep passwords and reset details out of logs. |

## 3. Remaining deployment tasks

1. **Complete `portal.afhomes.com.ph` (Pending DNS setup).**
   Firebase App Hosting shows **Needs setup** (2026-12-15). The table below uses the values shown under **Connect new domain**. Hostinger records have not been changed; HTTPS and sign-in are not verified.

   The live backend is `afhomes-platform`. The DNS records must be generated for this backend; do not reuse the A, TXT, or CNAME values recorded for the retired `afhomes` backend in the [launch checklist run log](../implementation/02-full-stack/03-production/launch-checklist.md#run-log).

   Procedure:

   1. **Owner: submit the domain.** Firebase Console, project `afhomes-platform`, App Hosting, backend `afhomes-platform`, Settings, Domains, **Add custom domain**. Enter `portal.afhomes.com.ph`, leave **Redirect** unchecked, and click **Continue setup**.
   2. **Copy these records into Hostinger.** In the `afhomes.com.ph` DNS zone, use the relative **Name** shown below. Leave unrelated records in place.

      | Type | Hostinger Name | Value to paste | Action |
      | --- | --- | --- | --- |
      | A | `portal` | `35.219.201.38` | Replace the existing `portal` A value `178.128.218.216`. |
      | TXT | `portal` | `fah-claim=00b-02-f974d22d-39c6-4056-ba2d-7416ec24bcd0` | Add. |
      | CNAME | `_acme-challenge_ch5bz3kz2inxyfdc.portal` | `e3a5e2e0-a0bc-4077-b856-05ba9f062e4d.4.authorize.certificatemanager.goog.` | Add. |

   3. **Owner: save the DNS changes in Hostinger.** Replacing the A record redirects traffic from the old server to Firebase. If the old portal must stay available until cutover, stop and use Firebase's **Migrate domain** flow instead.
   4. **Check DNS.** In PowerShell, run `Resolve-DnsName` with each full name and record type shown by Firebase. Compare the returned values against Firebase before verifying.
   5. **Verify in Firebase.** Click **Verify records** and wait until the domain shows **Connected** and HTTPS is issued. Certificate issuance can take a while after DNS propagates.
   6. **Owner: authorize the domain for sign-in.** Firebase Console, Authentication, Settings, Authorized domains, **Add domain**: `portal.afhomes.com.ph`.
   7. **Check Turnstile.** Confirm the widget "AFHomes Production" in Cloudflare lists `portal.afhomes.com.ph`. If it is missing, get owner approval before changing the widget.
   8. **Smoke test (copy-paste, PowerShell).** Expected: 200, 200, 307, 401.
      - `curl.exe -s -o NUL -w "%{http_code}\n" https://portal.afhomes.com.ph/`
      - `curl.exe -s -o NUL -w "%{http_code}\n" https://portal.afhomes.com.ph/login`
      - `curl.exe -s -o NUL -w "%{http_code}\n" https://portal.afhomes.com.ph/admin`
      - `curl.exe -s -o NUL -w "%{http_code}\n" https://portal.afhomes.com.ph/api/v1/customers`
   9. **Sign in on the new domain** with an approved account. The login page must show the Cloudflare check, and the session must survive a refresh.
   10. **Record it.** `npm run deployment:record -- --note "Custom domain portal.afhomes.com.ph connected and verified"`. Then move this item out of "Remaining deployment tasks" and mention the live domain in section 1, step 1.
2. **Rehearse and reconcile approved real-data imports.** Obtain the approved files, scope, field mapping, and expected counts and totals. Rehearse locally and verify the recovery point. Apply the authorized import and reconcile the written records before sign-off. The approved VIP catalog and payment schemes are already loaded. [Production import guide](../implementation/02-full-stack/03-production/04-imports.md)
3. **Business workflow testing (finished 2026-12-08).** Browser checks as every role, receipts, month close, payouts, Allowance Review, PDF printing, keyboard focus and unsaved changes passed on the test emulators. Report totals match hand-worked cases and the company's Training Exercises answers. Hosted checks on production passed: concurrent requests were served without errors and forged or other-project session tokens were refused. One bug (bulk Record Payouts) was found and fixed in `develop`; it goes live with the next release. [Release rehearsal](../implementation/02-full-stack/02-staging/05-rehearsal.md)
4. **Production operations (confirmed 2026-12-08).** Owners, the Cloud SQL maintenance window (Sunday 1:00 to 2:00 AM Manila), budget alerts and 30-day file recovery are set and recorded in the operations guide. Owner decision: Dan Coner and Ruben Coner do not need their own Cloud SQL maintenance email. The isolated Cloud SQL restore and readback passed earlier. [Operations guide](../implementation/02-full-stack/03-production/06-operations.md)
5. **Close the remaining legacy and test resources.** On 2026-12-08 the owner directed deletion of the Vercel project `afhomes-platform`, the Supabase project `afhomes-platform` (empty database and three staging file buckets of test files), and the Firebase project `afhomes-staging`. Google can restore `afhomes-staging` for about 30 days. Still open: verify whether the original Storage bucket and the isolated restore instance are still needed, and retire each on the owner's direct instruction. The code that still handles the old pilot (Supabase storage and `afhomes-staging` branches) is not yet removed. [Pilot retirement procedure](../implementation/02-full-stack/03-production/06-operations.md#retire-the-vercel-and-supabase-pilot)

## Sample data on the live database

Sample records use `@sample.afhomes.test` emails and "Sample" in names. They add no sign-in, rate, AA number, reservation, payout list or closed month. Every add or removal needs the owner's direct command and a signed-in Firebase CLI.

1. Confirm a recent Cloud SQL backup.
2. Preview: `npm run live:sample -- --project afhomes-platform` (add) or `npm run live:sample -- --project afhomes-platform --remove` (remove).
3. After the owner approves the preview, run the same command with `--apply` added. Adding takes a few minutes and removes what it wrote if a batch fails.
4. **Remove the samples before the first real month close, payout list or payroll.** Removal stops when a real record depends on a sample one, including a real seller on a sample customer. Move or delete that record first.
5. Files uploaded to a sample record in the app are not deleted by this script.

## VIP phases 3 to 13: release notes (built locally 2026-12-27, not released)

**Database changes (additive only):** table `VipServiceRequest`, table `VipRecord`, columns `Membership.lateReview` and `Membership.cardState`. No existing column changes or deletions.

**Rollback:** redeploy the previous app release. Leave the new tables and columns in place; the old app ignores them. Do not drop them: they hold approvals, slips and audit references. A card stopped or a gift held by the new app is not known to the old one, so tell the counters before rolling back.

**Switches (all off on the live site until set to `true`):**

| Variable | Turns on | Waits for |
|---|---|---|
| `AFHOMES_POS_LIST_LIVE` | POS card list export | Test import on the real POS |
| `AFHOMES_POS_UPLOAD_LIVE` | POS bill upload | A real POS export to confirm columns |
| `AFHOMES_EXTRA_YEARS_LIVE` | Extra card years | Signed notice |
| `AFHOMES_EMAIL_LIVE` | Sending member emails | EmailJS account and approved Privacy Policy wording |
| `AFHOMES_HOTEL_LIVE` | Hotel stays with points | Terms of Use v4 and the counter controls |
| `AFHOMES_ENTRANCE_LIVE` | Entrance desk | Entrance fees and Terms of Use v4 |
| `AFHOMES_MISUSE_LIVE` | Misuse cases | Terms of Use v4 |
| `AFHOMES_TERMINATION_LIVE` | Ending a card for misuse | A Grant or Terms of Use that allows it |
| `AFHOMES_COUNTER_LIVE` | Counter slips and daily check | List of counters and POS setup |
| `AFHOMES_UPGRADE_CREDIT_LIVE` | Upgrade points | Approved Upgrade Agreement |

**Email keys (set by the owner, never committed):** `AFHOMES_EMAILJS_SERVICE`, `AFHOMES_EMAILJS_TEMPLATE`, `AFHOMES_EMAILJS_PUBLIC`, `AFHOMES_EMAILJS_PRIVATE`. The template uses `to_email`, `to_name`, `subject`, `message` and, for points codes, `qr`.

**Daily schedule:** `POST /api/v1/scheduled/vip` with header `x-schedule-secret` equal to `AFHOMES_SCHEDULE_SECRET`. Creating the Google schedule is a separate owner command. Without the secret every call is refused.

## Added on 2027-01-02 (built locally, not released)

**Order: update the database schema first, then release the app.** The new app reads the new columns; the old app ignores them.

**Database changes (additive only):** tables `CollectionFollowUp`, `PortalFamilyAccess`, `PortalFamilySession`; columns `CommissionClawback.refundPaid`, four columns on `IssuedNumberReservation` (`source`, `note`, `reservedByUser`, `reservedAt`) and five on `HistoryBatchRow` (`openKey`, `enteredByUser`, `savedAt`, `lastError`, `followUp`).

| Variable | Turns on | Waits for |
|---|---|---|
| `AFHOMES_FAMILY_APP_LIVE` | Member app of the second cardholder of a Gold card | Owner approval; end old family access first when turning it on again |
| `AFHOMES_BOOKING_EMAIL_LIVE` | Emails about room and table requests (also needs `AFHOMES_EMAIL_LIVE`) | Approved email wording |
| `AFHOMES_IGP_COMMISSION_LIVE` | Property (IGP) seller commission | Company rates, and a check of property sales already paid outside the system |
| `AFHOMES_OLD_RECORDS_LIVE` | Typing old sellers and old VIP sales | Written totals from the official records |

The follow-up notes, duplicate warning, paid refunds and downloads have no switch.

Once old records are saved, do not use an older app release: it does not know the kept numbers. While Old Records is switched off, do not permanently delete an account that entered a batch.

`GET /api/v1/health` answers only whether the site reaches its database, for an uptime monitor.
