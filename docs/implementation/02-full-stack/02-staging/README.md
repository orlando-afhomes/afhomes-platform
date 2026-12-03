# 02 · Staging

[Full-stack roadmap](../README.md) · [Localhost](../01-localhost/README.md) · [Production](../03-production/README.md)

The Vercel pilot has run and all 20 recorded findings passed. The Firebase hosting rehearsal still requires owner authorization. [Staging QA results](qa-records/errors.md)

| Version | What runs | Finish before advancing |
| --- | --- | --- |
| [Staging v1.0](v1.0/README.md) | Start on your computer with staging Firebase Auth and SQL Connect, then host the pilot on Vercel with private Supabase Storage. | Verify the online database, hosted app, and private file access before owner sign-off. |
| [Staging v2.0](v2.0/README.md) | The complete app on Firebase App Hosting, with private Cloud Storage for Firebase. | Verify all approved workflows, file access, imports, and recovery before staging sign-off. |

Use a dedicated staging project, test accounts, and sample data. Obtain owner approval for provisioning, billing, and deployment. Production launch requires separate approval.
