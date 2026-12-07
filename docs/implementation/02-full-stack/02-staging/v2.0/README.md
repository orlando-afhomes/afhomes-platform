# Staging v2.0 — Previous hosted release proposal

> Superseded. This proposal is retained for context. Follow the [current release rehearsal](../05-rehearsal.md) and [production plan](../../03-production/README.md).

[Staging index](../README.md) · [Previous version](../v1.0/README.md)

Start after v1.0 is finalized and the owner approves costs, provisioning and deployment in the existing `afhomes-platform` Blaze project. [Firebase Storage billing requirements](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)

1. [Create the staging database and deploy the staging app](../04-hosting.md). Copy the approved staging schema only to its own Cloud SQL server in `afhomes-platform`. Verify Firebase App Hosting first, with Cloud Run as the fallback.
2. Upload and download sample payment evidence, customer ID images, and staff photos. Confirm an authorized account can retrieve the file and a user without access is denied. Verify that each file stays linked to the correct record.
3. [Rehearse the release](../05-rehearsal.md). Cover all approved workflows, sample imports, isolated database and file recovery, and switching back to the previous compatible release.
4. Record the tested app revision, host, results, and outstanding risks for owner sign-off. Production launch requires separate approval.
