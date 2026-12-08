# AFHomes Full-Stack Implementation Roadmap

The local full-stack build is complete (F0–F9). All 20 recorded findings passed on Vercel staging, with the final retest at `d165d6b`. Production is live on Firebase App Hosting (`afhomes-platform`) since 2026-12-08. Each build, database, billing, import, and deployment milestone needs separate owner authorization. [Staging QA results](02-staging/qa-records/errors.md) · [Agent operating rules](../../../AGENTS.md)

## Read in order

| Step | Start here | What it produces |
| --- | --- | --- |
| 01 | [Localhost](01-localhost/README.md) | Local database, backend, API, and tested application workflows |
| 02 | [Release rehearsal](02-staging/05-rehearsal.md) | Local emulator results, the selected Git revision, and a checklist for the restricted hosted checks |
| 03 | [Production](03-production/README.md) | Provision the database and access, verify the restricted deployment, reconcile approved imports, open access, and retire the pilot (completed 2026-12-08) |

[Staging v1.0](02-staging/v1.0/README.md) records the Vercel and Supabase Storage pilot. The pilot was retired on 2026-12-08; the [retirement checklist](03-production/06-operations.md#retire-the-vercel-and-supabase-pilot) records what remains. [The previous hosted staging proposal](02-staging/v2.0/README.md) is superseded.

Develop on `develop` in one repository. Test the app and database changes on localhost with Firebase emulators. The existing `afhomes-platform` Blaze project gets one production app deployment and one production database. Verify the same approved revision on restricted production before launch. A temporary hosted test environment is an exception requiring approval when local tests cannot cover a release risk.

The [delivery plan](delivery-plan.md) and [full-stack phase plan](phase-plan.md) record the build sequence and current full-stack status.

## Tools by environment

| Area | Local testing | Production (`afhomes-platform`) |
| --- | --- | --- |
| App and API | Next.js and `/api/v1` using emulator settings. | Same approved app revision using production settings. |
| Database | Firebase SQL Connect Emulator. | SQL Connect and one Cloud SQL for PostgreSQL database. |
| Sign-in and files | Firebase Auth and Storage emulators with test accounts and files. | Approved staff accounts and private Cloud Storage for Firebase. |
| Hosting | Local Next.js server. | Firebase App Hosting if restricted launch checks pass, otherwise the verified Cloud Run fallback. |

[Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite) · [SQL Connect pricing and trial](https://firebase.google.com/docs/sql-connect/pricing) · [App Hosting support schedule](https://firebase.google.com/docs/app-hosting/frameworks-tooling)

## Authority and evidence

- Use the [business rules](../../business-rules/01-roles.md) and [feature index](../README.md) for what the app must do. Use the [decision register](../decision-register.md) to verify open issues. A prototype behavior or a sample value does not approve a production rule.
- Follow the [technical roadmap](../../development/implementation.md) for phase and approval boundaries. The guides here give the execution order within each environment. Existing FP1–FP16 files remain the feature checklists.
- For each task, record its starting revision, environment, approved scope, checks run, actual results, and next approval. Use **Planned**, **Ready**, **Verified**, or **Blocked** so a written procedure cannot be mistaken for a completed setup.
- The owner controls repository writes that stage or publish changes, cloud billing, and deployments. Use separate accounts and data per environment. The frozen `prototype` branch keeps mock records in browser memory; do not add them to `develop`.
