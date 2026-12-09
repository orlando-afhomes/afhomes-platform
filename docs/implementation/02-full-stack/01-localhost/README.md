# 01 · Localhost

[Roadmap](../README.md) · Next: [Release rehearsal](../02-staging/05-rehearsal.md)

Build and test on your computer with Firebase emulators and synthetic records.

## Work in order

| Step | Guide | Finish before advancing |
| --- | --- | --- |
| 01 | [Database and emulators](01-database.md) | The local schema and fake data can be recreated. |
| 02 | [Backend, authentication, and permissions](02-access.md) | Staff identity resolves to approved application permissions. |
| 03 | [API](03-api.md) | Endpoints enforce validation, record access, and atomic approval. |
| 04 | [Frontend and file storage](04-integration.md) | The first workflow works in the existing screens. |
| 05 | [Approved business modules](05-modules.md) | Every approved module has an implemented and tested local workflow. |
| 06 | [Local verification](06-verification.md) | The local checks are recorded for production preparation. |

Obtain owner authorization for the local backend/database foundation and for each module before implementation. The earlier Vercel pilot was retired on 2026-12-08. For new releases, complete local workflow and schema checks, then follow the [release rehearsal](../02-staging/05-rehearsal.md) for any required hosted checks.
