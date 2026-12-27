# AFHomes Platform — Deployment, Infrastructure, and Production Operations

> This guide defines the target deployment. The current repository contains the local full-stack build. The [Full-stack implementation roadmap](../implementation/02-full-stack/README.md) gives the approved sequence and verification steps. Provisioning, billing, imports, and deployments each require owner authorization.

## 1. Environment and hosting decisions

| Environment | Application | Identity, database, and files |
| --- | --- | --- |
| Local full stack | Same Next.js app and `/api/v1` | Firebase Auth, SQL Connect, and Storage emulators using a dedicated demo project ID |
| Production | One Firebase App Hosting deployment if restricted launch checks pass, otherwise the verified Cloud Run setup | One SQL Connect and Cloud SQL for PostgreSQL database in `afhomes-platform`, with production sign-in and private Firebase Storage. |

The site and REST API remain one Next.js runtime. The browser may sign in through Firebase Auth. App permissions and protected record access go through the AFHomes server. The runtime uses a dedicated service identity to access SQL Connect and private files. Firebase Console and Google Cloud Console can display the same project. Firebase is the routine dashboard when using App Hosting. Google Cloud Console provides detailed database, recovery, logs, and infrastructure controls.

[Firebase and Google Cloud projects](https://firebase.google.com/docs/projects/learn-more) · [Vercel Fair Use](https://vercel.com/docs/limits/fair-use-guidelines#commercial-usage)

## 2. Hosting and runtime qualification

1. Compare the lockfile's Next.js version and the proposed Node.js runtime with the current [App Hosting support schedule](https://firebase.google.com/docs/app-hosting/frameworks-tooling). Use a reproducible build from the existing package scripts and lockfile.
2. Test on the local emulators first, then verify the exact approved build on Firebase App Hosting under restricted production access. Exercise routing, server rendering, `/api/v1`, sessions, SQL Connect, private files, static assets, health, and safe errors. Static export cannot serve the full application.
3. If App Hosting fails the compatibility check, document the failure and rehearse the same build on Cloud Run. Verify supported runtime packaging, required assets, its assigned listening port, startup and graceful shutdown, health, and correct runtime identity.
4. Compare the approved region, provider quotas, CPU/memory, concurrency, connection behavior, image handling, request duration, and file sizes against local workload tests and any approved hosted measurements. SQL Connect and its Cloud SQL instance need a compatible shared location. Choose the approved capacity and cost settings before production provisioning.

[App Hosting setup](https://firebase.google.com/docs/app-hosting/get-started) · [Next.js on Cloud Run](https://docs.cloud.google.com/run/docs/quickstarts/frameworks/deploy-nextjs-service) · [SQL Connect locations](https://firebase.google.com/docs/sql-connect/manage-services-and-databases)

## 3. Domain, HTTPS, and trust boundaries

Verify domain ownership, correct DNS, HTTPS and certificate renewal for the selected host. Use the approved production hostname, Firebase Auth domain, and origin settings. Verify pre-launch access controls on both the custom and default hostnames. The Admin and public panels share the app with separate route and permission boundaries.

Restrict the production deployment to approved testers and operators before launch. Use trusted forwarding information, request-size and timeout behavior verified on the selected host, response security headers, and approved request limits. Prevent caching of authenticated or private responses by shared intermediaries. Keep APIs and database operations that require privileges behind application checks. Review direct access to protected routes and file URLs.

## 4. Deployment configuration and server credentials

- Use one repository on `develop`, local emulator settings, and a separate production runtime configuration for `afhomes-platform`. Set `DATA_CONNECT_SERVICE_ID` and `DATA_CONNECT_LOCATION` explicitly in production. Keep production Auth, bucket, secrets, and runtime credentials out of local testing. Fail safely on missing or mismatched configuration. The browser Firebase API key identifies the sign-in project and does not select a SQL Connect service.
- Use separate runtime and migration permissions. Verify local testing cannot reach production. Provision a temporary isolated hosted test environment only with owner approval for a release risk local testing cannot cover.
- Use the approved runtime service identity and Secret Manager for required hosted secrets. Public Firebase client configuration is different from privileged service credentials. Keep private values out of source control, build artifacts, frontend configuration, and logs.
- Verify Firebase Auth sessions and authorization on the deployed host, including cookie behavior, expiry, revocation, disabled accounts, role changes, and direct API calls. Instance restarts and scaling must preserve these checks.
- Production will use the approved service boundaries for Redemption, Services, and any separately authorized modules. Direct API calls must enforce the same restrictions as the UI.

[Cloud Run secret configuration](https://docs.cloud.google.com/run/docs/configuring/services/secrets) · [Firebase Auth server sessions](https://firebase.google.com/docs/auth/admin/manage-cookies) · [Security guide](security.md)

### Help Center links

The public Help Center at `/help` uses three separate settings:

- `NEXT_PUBLIC_HELP_CENTER_FORM_URL` is the published Google Form responders open. It is public by design; an invalid or missing value shows the official `/contact` link instead of **Submit a Ticket**.
- `HELP_CENTER_REVIEW_URL` is the private Google Forms Responses tab. Keep it server-only; never give it a `NEXT_PUBLIC_` name.
- `HELP_CENTER_REVIEWER_ACCOUNT_ID` is the AFHomes user account ID allowed to open that review link. The account must also hold an active Super Administrator role.

The public seller check and every sign-in use Cloudflare Turnstile and a per-device search limit. Three values are needed (owner action: create the Turnstile widget in the company Cloudflare account for the production host and `localhost`):

- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is the public widget key.
- `TURNSTILE_SECRET_KEY` is the server-only secret. Keep it off any `NEXT_PUBLIC_` name. Without it, sign-in, the seller check and OST applications answer 503 (they fail closed).
- `VERIFY_QUOTA_SECRET` is a long random server-only value used to hash device and internet-address keys. Required in production; changing it resets every device's count.

The VIP member app needs one more server-only secret. Create it in Secret Manager first, then add this entry to `apphosting.yaml` in the same release (owner action; an entry for a secret that does not exist breaks the rollout):

```yaml
  - variable: MEMBER_PORTAL_SECRET
    secret: member-portal-secret
```

`MEMBER_PORTAL_SECRET` is a long random value that protects every member PIN and one-time code. Without it, member sign-in, activation and **Give App Code** answer 503 (they fail closed). Changing it makes every PIN and code useless, so each member then needs a new code.

For local work use Cloudflare's published test keys (site key `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`). The limit's tries and reset time are set in Settings, Public Verify, not in the environment. The two new tables (`PublicSecuritySettings`, `VerifySearchQuota`) need the hosted database schema deployed before this release. Done for `afhomes-staging` on 2026-12-02 with `firebase dataconnect:sql:migrate` then `firebase deploy --only dataconnect`, both with `--config firebase.staging.json --project afhomes-staging`; `dataconnect:sql:diff` then reported an exact match.

When you set these values on Vercel from PowerShell, do not pipe them (`$value | vercel env add`): PowerShell prepends an invisible byte-order mark, which breaks the site key and the secret. Write the value to a file with UTF-8 without a BOM and redirect it (`vercel env add NAME production < file`), then confirm the stored length. Sensitive values cannot be read back, so test the secret with Cloudflare's `siteverify` endpoint and a fake response: `invalid-input-response` means the secret is valid, `invalid-input-secret` means it is not.

Only `https://docs.google.com/forms/...` and `https://forms.gle/...` links are accepted. The review link is not included in page code or the session response; `/api/v1/help/review` re-checks the signed-in account and role on every open. Google Forms holds the tickets, so the application stores no ticket records. Creating the forms, enabling response notifications, disabling the public response summary, and approving production use remain owner actions.

Run `npm run check:help-center` against the target environment before release. It checks all three settings, prints only variable names and problems, and exits 1 when one is missing or invalid. Support tickets are kept for one year after the last reply. Setup, triage, retention, monitoring and rollback are in the [Help Center runbook](../implementation/help-center/runbook.md).

## 5. Schema releases, imports, and storage

Rehearse reviewed SQL Connect schema and connector changes on localhost first. After approval, check the production schema diff, backups, and compatibility with the running app, then apply the same reviewed change and deploy the same Git revision to production. Keep schema and business-data changes independently authorized. Disable automatic production rollouts. App deployment must not trigger a destructive migration.

Use approved import paths only. Rehearse validation, duplicate handling, rejection reporting, reconciliation, source-write handling, and cutover. Keep historical identifiers, relationships, and approved totals. Promote the reviewed schema and release artifact across environments. Load production business records only from approved source inputs and preserve the earlier Supabase system outside the automatic rollout path.

Use private Cloud Storage for Firebase for production files with authorized upload/download, type and size checks, metadata, object retention and recovery, and restricted access. Keep file references in PostgreSQL and durable files out of application instance storage. Use the Storage Emulator locally. Verify private Firebase Storage during restricted production checks. Inventory the pilot files, migrate only approved files that must be kept, verify readability and record links, then retire Vercel and the pilot Supabase Storage only on the owner's direct command.

[Database guide](database.md) · [Release and import rehearsal](../implementation/02-full-stack/02-staging/05-rehearsal.md) · [Firebase Storage billing](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)

## 6. Release and operations

1. Record the owner-approved scope, source revision, build logs, schema and connector versions, environment, rollback target, and approval trail. Preview and staging deployments must stay isolated from production. CI may run checks in an authorized setup. Release automation may not bypass the owner's production approval.
2. Finish local release testing, restricted hosted checks, and approved import reconciliation before opening production. Confirm security, business accuracy, backups, restore evidence, health and readiness, HTTPS, authorized configuration, and the correct audit and log destinations.
3. Let the owner publish the approved revision. Confirm the intended domain, public route availability, allowed and denied access, reporting reads, authorized file access, and no credential exposure. Use local emulators for business write tests and separate owner approval for any restricted production test.
4. Monitor availability, startup and health, request latency, errors, sign-in failures, CPU/memory and instance load, SQL Connect and Cloud SQL performance, storage, failed tasks, and backup health. Store service logs with limited access and avoid logging secrets and private documents. AFHomes business audit history supplements platform diagnostics.
5. Assign release, access, billing, backup, and incident owners. Review actual hosted spend, including app hosting, Cloud SQL, SQL Connect activity, file storage and transfer, build artifacts, logs, backups, and domain charges. Set budget alerts. Approve scaling and recovery expectations based on real measurements, not guessed capacity.
6. Schedule jobs only if approved. Document the execution identity, timing, retry behavior, monitoring, and duplicate protection. A restart or retry must not repeat a financial effect or activate deferred services.

[App Hosting releases](https://firebase.google.com/docs/app-hosting/rollouts) · [Cloud Run release controls](https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration) · [Production launch guide](../implementation/02-full-stack/03-production/05-launch.md)

## 7. Recovery and maintenance

Maintain a previous compatible app release and the configuration needed to restore service. An app rollback does not undo a schema change or a committed transaction. Check compatibility and recent writes before switching versions. If database recovery is required, restore to an isolated destination, verify counts, balances, official identifiers, history, file references, and app compatibility, then obtain owner approval before cutover.

Protect Cloud SQL backups, private file recovery, configuration, keys, and build artifacts separately. Define recovery objectives, approved retention, restoration authority, and test frequency with the owner. Rehearse data and app recovery in isolation before release. Use a temporary hosted environment if needed and approved. On a failed deploy, compromised credential, connectivity issue, or data incident, contain the impact, preserve safe diagnostic evidence, escalate, and reopen only after checks pass. Review dependency and runtime updates locally and run approved hosted checks when needed.

[Cloud SQL backups](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/backups) · [Production recovery guide](../implementation/02-full-stack/03-production/06-operations.md) · [Cloud Billing budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets)

## 8. Exit criteria and outstanding decisions

Use the [release sign-off checklist](../implementation/02-full-stack/02-staging/05-rehearsal.md) and the [production index](../implementation/02-full-stack/03-production/README.md). Business modules go live together after sign-off. Keep the domain, final approved location, measured sizing, recurring cost, alert ownership, backup settings, and recovery objectives pending until the responsible people approve them. App Hosting, Cloud Run, cloud provisioning, backup restoration, and deployment remain unverified until tested.

---

The release procedure is in the [production deployment runbook](../deployment/deployment-record.md). The 2026-12-07 rollout steps and fixes are in the [launch checklist run log](../implementation/02-full-stack/03-production/launch-checklist.md#run-log), and dated deployment activity is in the [deployment evidence log](../deployment/deployment-evidence.md).

## Historical Completion Report

> The report below records the earlier deployment documentation review. Its named stack and section references are historical. The Firebase deployment workflow above is the current plan.

### A. Repository Verification
- Actual repository: `afhomes-platform`; branch: `develop`; initial working tree held untracked docs/workflow files. At the time of writing this was a documentation-only repository; the current repository contains the local full-stack build.

### B. Deployment Document Updated
- `docs/development/deployment.md` (comprehensively rewritten/expanded).

### C. Production Architecture
DigitalOcean Droplet, Linux, Docker Compose, single Next.js application container, reverse proxy, HTTPS, MongoDB Atlas.

### D. Local Development and Database Strategy
Local MongoDB, Atlas staging, Atlas production, environment separation, migration capability.

### E. Security and Connectivity
Firewalls, SSH, TLS, secrets, Atlas connectivity, internal Docker networking, infrastructure access restrictions.

### F. Deployment and CI/CD
Image build, release artifact, deployment, CI/CD, migration controls, health checks, rollback.

### G. Monitoring and Operations
Logs, monitoring, alerts, operational runbooks, maintenance, capacity planning.

### H. Backup and Recovery
Atlas backups, Droplet recovery, file/media backups, restore validation, disaster recovery, incident response.

### I. Cross-Document Consistency
Aligned with architecture, frontend, database, backend, security, testing, implementation. No material mismatches.

### J. Critical Remaining Decisions
Listed in Section 50.

### K. Validation
Markdown validation, diagram validation, link validation, cross-document consistency, git diff scope performed.

### L. Execution Safety
- Application code modified: No.
- Dockerfile created: No.
- Docker Compose modified: No.
- Droplet provisioned: No.
- Reverse proxy configured: No.
- Domain configured: No.
- Certificate issued: No.
- MongoDB Atlas modified: No.
- Database migrated: No.
- Production records modified: No.
- CI/CD implemented: No.
- Other documentation modified: No.
- Git commit: No.
- Git push: No.
- Git merge: No.
- Deployment: No.
- Redemption live use enabled: No; staff prototype retired 2026-11-26.
- Services enabled: No.

Historical note: this stop point applied before the frontend prototype. Infrastructure setup, cloud configuration, database migration and deployment still require authorization.
