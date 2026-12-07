# 04 · Previous Staging Hosting Proposal

> Superseded. This is the previous two-server proposal. Follow the [current release rehearsal](05-rehearsal.md) and the [production hosting guide](../03-production/03-backend.md).

[Staging index](README.md) · Previous: [Backend, API, and storage](03-backend.md) · Next: [Release rehearsal](05-rehearsal.md)

## Start when

The owner has signed off on [Staging v1.0](v1.0/README.md), all approved modules have passed their local checks, and the owner authorizes rehearsal costs, provisioning and deployment. Use the existing `afhomes-platform` Blaze project.

## Tools and steps

1. Make a dedicated staging Cloud SQL server, the `afhomes-staging` database, and its own SQL Connect service inside `afhomes-platform`. Compare the existing pilot schema with the approved Git revision. Review the proposed changes against the new target, apply the schema and connector, check for schema differences, and verify the new business tables are empty. Copy structure only. Load test records only with explicit owner approval.
2. Check the production-candidate Next.js and Node.js versions against the current [App Hosting support schedule](https://firebase.google.com/docs/app-hosting/frameworks-tooling). Verify the actual build on **Firebase App Hosting**, including routing, server rendering, `/api/v1`, Firebase sign-in, private Firebase Storage, and SQL Connect.
3. If App Hosting fails the compatibility checks, document the failure and rehearse **Cloud Run** in `afhomes-platform` using the same application. Keep a staging URL, separate sign-in and private file access, a dedicated runtime identity, and explicit staging SQL Connect settings. Keep the current pilot connected until the new setup passes. Prove staging runtime and deployment credentials cannot access or migrate production. If that fails, keep the existing pilot and bring the access issue to the owner.
4. With owner approval, deploy the identified Git revision to staging. Record the revision, migration and connector versions, project, service ID and location, and prior known-good release. Disable automatic production rollouts and release only the owner-approved revision.
5. Run smoke checks for public entry, staff sign-in, permissions, the receipt workflow, reporting, and private upload and download for payment evidence, customer ID images, and staff photos. Verify that an account without access cannot retrieve each file type. Check that production-mode UI has no mock identity controls or temporary developer links.

[App Hosting setup](https://firebase.google.com/docs/app-hosting/get-started) · [Next.js on Cloud Run](https://docs.cloud.google.com/run/docs/quickstarts/frameworks/deploy-nextjs-service)

## Verify

Record the successful hosting target, the failed check if a fallback was used, and the exact release and configuration to rehearse. Treat the App Hosting and Cloud Run alternatives as planned until an actual deployment passes.
