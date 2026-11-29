# Staging v1.0 — Online database pilot

[Staging index](../README.md) · [Next version](../v2.0/README.md)

Start after the localhost pilot passes and the owner approves staging provisioning.

1. [Create the staging project and database](../01-firebase-project-and-database-trial.md). Verify trial eligibility, record the start and expiry dates, and apply the reviewed schema with sample data.
2. [Set up staff access](../02-staff-access-and-server-credentials.md). Use staging-only credentials and test accounts with different permissions, including a disabled account.
3. [Run the pilot from your computer](../03-backend-api-and-file-storage.md). Connect the local Next.js server to staging Firebase Auth and SQL Connect. Test customer creation, contracts, receipt entry and approval, and collections. Use cases that can proceed without attachments under the existing rules.
4. Record the tested app revision, environment, results, and any issues blocking v2.0. Finalize v1.0 when the access and transaction checks pass and the owner signs off. Cloud file checks belong to v2.0.

The receipt must count once when approval requests overlap. A forced failure must leave the financial records and audit history as they were before the request.
