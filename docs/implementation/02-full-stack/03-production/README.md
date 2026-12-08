# 03 · Production

[Roadmap](../README.md) · Previous: [Local release evidence](../02-staging/05-rehearsal.md)

Set up one production deployment and database in the company-owned `afhomes-platform` Blaze project. Test on localhost first, then check the same revision under restricted production access before opening AFHomes. All approved modules launch together.

## Work in order

| Step | Guide | Finish before advancing |
| --- | --- | --- |
| 01 | [Project and database](01-database.md) | Production database, reviewed schema, backups, and cost controls are ready. |
| 02 | [Staff access and credentials](02-access.md) | Approved staff identities and server credentials are configured. |
| 03 | [Backend, API, and storage](03-backend.md) | The owner has verified the release under restricted access for authorized readiness checks and imports. |
| 04 | [Approved imports and readiness](04-imports.md) | Import totals, checks, and recovery plan are signed off. |
| 05 | [Deployment and launch](05-launch.md) | The owner has opened that same checked release to its intended users. |
| 06 | [Operations and pilot retirement](06-operations.md) | The operators can verify monitoring and recovery, and record the pilot retirement (completed 2026-12-08). |

Read the [release rehearsal](../02-staging/05-rehearsal.md) first. The owner approves production provisioning, billing, import execution, and launch. Keep local emulator settings, accounts, and data isolated from production credentials, access and files. Maintain the authorized boundaries for deferred services after launch.
