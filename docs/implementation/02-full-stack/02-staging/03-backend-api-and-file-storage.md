# 03 · Staging v1.0 Backend and API

[Staging v1.0](v1.0/README.md) · Previous: [Staff access](02-staff-access-and-server-credentials.md) · Next: [Staging v2.0](v2.0/README.md)

## Start when

The [local pilot](../01-localhost/04-frontend-and-file-storage.md), staging schema, test identities, and server configuration pass their entry checks. Obtain owner approval for testing against the hosted staging database.

## Tools and steps

1. Run the verified Next.js server locally using a dedicated staging-pilot configuration and the approved staging credentials. It connects to hosted staging Firebase Auth and PostgreSQL through SQL Connect. Keep this configuration separate from the local emulator and mock configurations. Use sample data and test cases that can proceed without attachments under existing rules.
2. Walk through customer, contract, receipt approval, and collections. Submit two authorized approvals simultaneously for the same receipt. Separately inject a controlled test failure within the multi-step approval and check the database, audit record, and report before and after.
3. Record the tested revision, access and transaction results, and v2.0 blockers. Obtain owner sign-off before starting [Staging v2.0](v2.0/README.md). Private file verification takes place in v2.0.

[SQL Connect transactions](https://firebase.google.com/docs/sql-connect/mutations-guide)

## Verify

The approved receipt counts once with one set of financial and audit effects. The forced failure leaves no partial financial or audit changes. A restricted staff account cannot retrieve another record. If a critical transaction cannot guarantee the approved behavior, document the failing case and obtain an architecture decision before expanding financial workflows.
