# Staging v1.0 — Hosted pilot

[Staging index](../README.md) · [Current release rehearsal](../05-rehearsal.md)

> Historical pilot procedure and evidence. The Vercel and Supabase pilot was retired on 2026-12-08; the current launch uses local emulators and one Firebase production deployment.

Start after the localhost pilot passes and the owner approves staging provisioning.

1. [Create the staging project and database](../01-database.md). Verify trial eligibility, record the start and expiry dates, and apply the reviewed schema with sample data.
2. [Set up staff access](../02-access.md). Use staging-only credentials and test accounts with different permissions, including a disabled account.
3. [Run the pilot from your computer](../03-backend.md). Connect the local Next.js server to staging Firebase Auth and SQL Connect. Test customer creation, contracts, receipt entry and approval, and collections. Use cases that can proceed without attachments under the existing rules.
4. [Host the pilot on Vercel and connect private Supabase Storage](../03-backend.md). After owner approval for hosting, billing, and external access, verify the hosted app and private uploads with sample files.
5. Record the tested app revision, environments, results, and any unresolved pilot issues. Preserve that evidence for the launch and cutover review.

The receipt must count once when approval requests overlap. A forced failure must leave the financial records and audit history as they were before the request.

The tested revision, environment and results are in the [verification record](verification-record.md).
