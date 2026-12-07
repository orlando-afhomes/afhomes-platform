# 02 · Staging

[Full-stack roadmap](../README.md) · [Localhost](../01-localhost/README.md) · [Production](../03-production/README.md)

The Vercel pilot has run and all 20 recorded findings passed. The pilot is historical release evidence. Routine release testing now uses localhost Firebase emulators. [Staging QA results](qa-records/errors.md)

| Version | What runs | Finish before advancing |
| --- | --- | --- |
| [Staging v1.0](v1.0/README.md) | Historical Vercel pilot with a separate Firebase database and private Supabase Storage. | Retained as evidence and a source for the approved cutover inventory. |
| [Current release rehearsal](05-rehearsal.md) | Local emulator tests, followed by restricted checks on the production deployment. | Verify workflows, files, imports, and recovery before launch. |

The original pilot uses its own project. Keep it available only through the approved cutover, then retire Vercel and the pilot Supabase Storage after verifying any files retained. The [separate hosted staging proposal](v2.0/README.md) is superseded.
