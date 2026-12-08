# 02 · Staging

[Full-stack roadmap](../README.md) · [Localhost](../01-localhost/README.md) · [Production](../03-production/README.md)

The Vercel pilot has run and all 20 recorded findings passed. The pilot is historical release evidence. Routine release testing now uses localhost Firebase emulators. [Staging QA results](qa-records/errors.md)

| Version | What runs | Finish before advancing |
| --- | --- | --- |
| [Staging v1.0](v1.0/README.md) | Historical Vercel pilot with a separate Firebase database and private Supabase Storage. | Retained as evidence; the pilot was retired on 2026-12-08. |
| [Current release rehearsal](05-rehearsal.md) | Local emulator tests, followed by restricted checks on the production deployment. | Verify workflows, files, imports, and recovery before launch. |

The original pilot used its own project. Vercel, the pilot Supabase Storage and the `afhomes-staging` Firebase project were retired on 2026-12-08. The [separate hosted staging proposal](v2.0/README.md) is superseded.
