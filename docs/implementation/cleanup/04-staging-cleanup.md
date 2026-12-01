# Phase 4 — Staging cleanup

## Goal

Remove only the owner-approved sample data from `afhomes-staging`, leaving Orlando's Super Admin access and the clean organization baseline.

## Preflight

- Use the [removal list](04a-staging-removal-review.csv) and the [recovery rehearsal record](04b-staging-recovery-rehearsal.md) for the owner-approved cleanup of verified samples and test audit events.
- Confirm the Firebase project ID is exactly `afhomes-staging`, and confirm SQL Connect service `afhomes` in `asia-east1`.
- Confirm which Vercel URL or local staging runner is connected to that database. Do not infer database identity from a deployment label alone.
- Verify that the Phase 1 export can be restored in a separate environment. Confirm the retention decision and AA and VIP number reservations before removing the active sample records.
- Generate and review a fresh dry-run inventory. Match all proposed record IDs to the Phase 1 approval. Stop if staging contains new or changed records outside the approved set.
- Record the exact list used for cleanup. The owner approved removal of verified staging samples and test audit events on 2026-12-02. Hold records outside that scope for review.

## Procedure

- Apply the same cleanup behavior rehearsed in Phase 3, with a staging-specific confirmation token and explicit project guard. Do not use the fixture reseed command as a shortcut because it replaces seed accounts and repopulates sample data.
- Preserve Orlando's existing Firebase Auth user, Firebase UID, SQL UserAccount, linked StaffMember, protected Super Admin role, and account status.
- Remove every reviewed sample account in SQL and Firebase Auth, including manually created sample logins. Remove the related staff profiles, members, active accreditation entries, business transactions, and test files. Match Auth accounts by exact UID and private files by exact bucket and path. Preserve objects referenced by retained records.
- Remove the verified test audit events listed in the manifest. Preserve genuine account, security, and configuration events, and hold events whose purpose cannot be verified. Preserve financial period records when their removal would rewrite retained history.

## Acceptance

- The post-cleanup dry-run finds zero remaining approved sample records.
- Orlando can sign in through the staging app and retains Super Admin access. His account and staff profile are the only ones remaining.
- The customer, sales, and active accreditation lists are empty. The AA and VIP reservations still prevent reuse. Leave staging ready for Orlando to enter the next customer manually.
- Finance and Membership have no remaining active test records. Confirm the dashboard and reports show zero sales, collections, and memberships before manual testing resumes.
- All ten approved departments and required configuration load in the app.
- No retained record has a broken customer, member, contract, payment, file, or audit reference.
- The verification record includes before and after counts, tested app revision, skipped records, and recovery limitations. No cleanup is reported as complete without observed results.
