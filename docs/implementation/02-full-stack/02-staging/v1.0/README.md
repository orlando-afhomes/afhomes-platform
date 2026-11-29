# Staging v1.0 — Hosted pilot

[Staging index](../README.md) · [Next version](../v2.0/README.md)

Start after the localhost pilot passes and the owner approves staging provisioning.

1. [Create the staging project and database](../01-firebase-project-and-database-trial.md). Verify trial eligibility, record the start and expiry dates, and apply the reviewed schema with sample data.
2. [Set up staff access](../02-staff-access-and-server-credentials.md). Use staging-only credentials and test accounts with different permissions, including a disabled account.
3. [Run the pilot from your computer](../03-backend-api-and-file-storage.md). Connect the local Next.js server to staging Firebase Auth and SQL Connect. Test customer creation, contracts, receipt entry and approval, and collections. Use cases that can proceed without attachments under the existing rules.
4. [Host the pilot on Vercel and connect private Supabase Storage](../03-backend-api-and-file-storage.md). After owner approval for hosting, billing, and external access, verify the hosted app and private uploads with sample files.
5. Record the tested app revision, environments, results, and any issues blocking v2.0. Finalize v1.0 after the database, hosted app, and private file checks pass and the owner signs off. v2.0 rehearses Firebase App Hosting and private Cloud Storage for Firebase.

The receipt must count once when approval requests overlap. A forced failure must leave the financial records and audit history as they were before the request.

The tested revision, environment and results are in the [verification record](verification-record.md).
