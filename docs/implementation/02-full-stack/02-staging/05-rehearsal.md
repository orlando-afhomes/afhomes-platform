# 05 · Release Rehearsal and Sign-Off

[Local verification](../01-localhost/06-verification.md) · [Production](../03-production/README.md)

## Start when

The release candidate runs against local Firebase Auth, SQL Connect, and Storage emulators. Review the [testing guide](../../../development/testing.md).

## Rehearse in order

1. Walk through **all approved modules** using representative test roles. Include public accreditation verification, denied actions, failed requests, duplicate requests, private files, and month-close behavior. Compare collections, payouts, and other authoritative reports with the approved source calculations.
2. Rehearse schema changes and approved imports locally. Validate mappings and references, reconcile counts and exact totals, and verify that retries do not count records twice. Production test records, files, or accounts require explicit owner approval and verified cleanup before real records are loaded.
3. Identify hosted behavior the emulators cannot cover. With separate approval, verify hosting, sign-in, SQL Connect and private file access on the restricted production deployment, including its default URL. If a release needs hosted write, load or recovery tests that cannot run safely there, obtain approval for a temporary isolated environment.
4. Record the exact Git revision, schema and connector changes, results and recovery plan. Rehearse any required cloud restore in isolation. Verify that local settings cannot use production. Once live, use production for quick checks after a release and keep routine business write tests local.

## Exit check

Each approved module has local test evidence and required hosted checks are recorded. Import and recovery evidence is signed off. Production stays restricted until the owner separately approves opening access.

## Rehearsal status (2026-12-07)

Revision `63b0ca4` on `develop`, with 38 uncommitted documentation edits. Environment: disposable test emulators (`demo-afhomes`, Auth 9296, SQL Connect 9596, Storage 9297), freshly seeded with `npm run db:seed:test`. No Git writes and no cloud changes.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | Pass |
| `npm run lint` (with architecture check) | Pass |
| `npm run build` | Pass |
| Client and module suites (`vitest run`, server and API route folders excluded) | 172 files, 1340 tests passed |
| `npm run test:emulators` (serial) | 39 files, 215 tests passed, none skipped |
| Browser walkthrough against the built app (test emulators) | Super Administrator: Dashboard, Customer Search, Customers, Sales, Finance, Commissions, Membership, Stay Points, Sales Network, Organization, Settings, Reports and Audit Logs all load with data. Signed-out `/admin/*` redirects to `/login`. An OST seller sees only team records (15 of 50 customers, 21 payments) and gets 403 on Finance, Organization, Audit Logs, `/api/v1/audit` and `/api/v1/reconciliation/totals`. Public pages return 200. Sign-in with the robot check worked. |
| Bugs found | None. No code was changed. |

Not covered by this pass, so still **open**:

- Approved import rehearsal: **Blocked** until the owner supplies the approved source files and scope.
- Browser pass of 2026-12-08 (test emulators, production-mode build): sign-in and role limits for Finance, Administrator, Super Admin, Clerk, HR, GSD, two OST sellers and a deactivated account all behaved as expected. Receipt verify raised Verified by exactly PHP 5,000. Month close for November 2026 locked Sales PHP 870,000 and Net Collections PHP 560,000, the same as independent sums from the lists. Allowance Review for an SM matched hand-worked figures (PHP 15,000 BA; PHP 9,677.42 for 20 of 31 days), saved, and showed locked for a closed month. Report PDF preview rendered (3 pages). Keyboard focus returned to the trigger after menus and dialogs closed, and forms asked "Discard this form?" with Cancel keeping the entries. Later the same day: the payout flow was clicked through with seeded commissions (approve list, record payouts, confirm; PHP 7,000 = 5,000 + 2,000) and exposed a bug in bulk Record Payouts (it sent extra fields and always failed); fixed in `develop`. SVD, SSM and SM sign-ins showed nested team scopes (24, 20 and 17 contracts), and the multi-role account matched the SM. The report PDF preview also works on production. The September exercises of the company's Training Exercises workbook (v1.2) reproduce exactly: payouts 64,000, 50,000 and 25,000, and payroll BA 90,000, PA 40,000, PB 25,000. Production database checks: 60 simultaneous reads all returned 200; 20 simultaneous identical-key writes returned 7 validation errors and 13 "request in progress" refusals (no 5xx); five forged or other-project session cookies were all refused with 401. Findings are listed in `docs/tasks/todo.md`.
- Report totals compared against the company source calculations. Collections on the Finance page and Reports Summary differ because they use different period filters; compare them for one agreed period.

Cloud-only gaps for the restricted production checks:

- The append-only audit trigger (`dataconnect/security/audit-append-only.sql`) is not applied by the emulator.
- Hosted SQL Connect transaction and race behavior.
- Firebase App Hosting build, or the Cloud Run fallback.
- Private Cloud Storage rules on real Firebase.
- Session cookie over HTTPS on the production domain.
- Wrong-project token rejection.
- Restricted access on the default URL and the production domain: **no restricted mode exists in code today.** `src/proxy.ts` gates only `/admin` by cookie presence, and the public pages and `/api/v1/public/*` stay open. See the [launch checklist](../03-production/launch-checklist.md).
