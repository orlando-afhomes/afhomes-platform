# Staging v2.0 — Hosted release rehearsal

[Staging index](../README.md) · [Previous version](../v1.0/README.md)

Start after v1.0 is finalized and the owner approves billing and deployment. Cloud Storage for Firebase requires the Blaze billing plan. [Firebase Storage billing requirements](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)

1. [Host the full app and connect private storage](../04-hosting-and-deployment.md). Verify Firebase App Hosting first. Rehearse Cloud Run in the same staging project if App Hosting fails the compatibility checks.
2. Upload and download sample payment evidence, customer ID images, and staff photos. Confirm an authorized account can retrieve the file and a user without access is denied. Verify that each file stays linked to the correct record.
3. [Rehearse the release](../05-release-rehearsal-and-sign-off.md). Cover all approved workflows, sample imports, isolated database and file recovery, and switching back to the previous compatible release.
4. Record the tested app revision, host, results, and outstanding risks for owner sign-off. Production launch requires separate approval.
