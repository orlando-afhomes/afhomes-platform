# 01 · Production Project and Database

[Production index](README.md) · Next: [Staff access and credentials](02-access.md)

## Start when

The local rehearsal is signed off and the owner authorizes production provisioning, costs, and database work. Read the [deployment guide](../../../development/deployment.md).

## Tools and steps

1. Use the existing company-owned `afhomes-platform` **Blaze** project. Confirm authorized owners, approved region, billing account, budget alerts, and the cost of the production database server before provisioning.
2. Create one production SQL Connect service and the `afhomes-platform` database on Cloud SQL. Confirm the exact project, instance, service ID, location, and database before reviewing the schema diff. Check compatibility with the currently running app and confirm backup and recovery before any live change. Stop for review if the diff includes an unexpected or destructive change. Apply the same reviewed schema and connector revision that passed local emulator checks. Use separate migration and runtime permissions. Verify local configuration cannot reach production.
3. Enable Cloud SQL backups and any separately approved point-in-time recovery before importing records. Record the backup and retention settings that were approved. Verify the rehearsed restore procedure can be followed by the assigned operator.
4. Record project, service, server and database identifiers, schema version, backup status, and billing alert recipients. Keep staging records, demo credentials, and test files out of production. Import only approved real records.

[SQL Connect service and database management](https://firebase.google.com/docs/sql-connect/manage-services-and-databases) · [Cloud SQL backups](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/backups) · [Google Cloud budget alerts](https://docs.cloud.google.com/billing/docs/how-to/budgets)

## Verify

The schema and connector revision match the release verified locally. Required constraints and indexes exist, backups are enabled, and project ownership and billing alerts are confirmed. Save evidence without including credentials.
