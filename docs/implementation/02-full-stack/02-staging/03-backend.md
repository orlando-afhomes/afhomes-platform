# 03 · Staging v1.0 Backend, Hosting, and File Storage

> Historical pilot procedure. Use the [production hosting guide](../03-production/03-backend.md) for current setup and the [operations guide](../03-production/06-operations.md#retire-the-vercel-and-supabase-pilot) for retirement.

[Staging v1.0](v1.0/README.md) · Previous: [Staff access](02-access.md) · Current: [Release rehearsal](05-rehearsal.md)

## Start when

The [local pilot](../01-localhost/04-integration.md), staging schema, test identities, and server configuration pass their entry checks. Obtain owner approval for testing against the hosted staging database.

## Tools and steps

1. Run the verified Next.js server locally using a dedicated staging-pilot configuration and the approved staging credentials. It connects to hosted staging Firebase Auth and PostgreSQL through SQL Connect. Keep this configuration separate from the local emulator and mock configurations. Use sample data and test cases that can proceed without attachments under existing rules.
2. Walk through customer, contract, receipt approval, and collections. Submit two authorized approvals simultaneously for the same receipt. Separately inject a controlled test failure within the multi-step approval and check the database, audit record, and report before and after.
3. After the owner approves billing and deployment, deploy the same Next.js app to a restricted Vercel staging preview on Pro or another plan eligible for company use. Keep Firebase Auth and SQL Connect in the dedicated staging project. Configure the approved sign-in domain and use staging-only server credentials. Review the open access and security findings before granting preview access. [Vercel Fair Use Guidelines](https://vercel.com/docs/limits/fair-use-guidelines#commercial-usage)
4. Use a private Supabase Storage bucket for synthetic files. The AFHomes server must check the user's role and access to the related record before handling uploads and downloads. Keep storage credentials server-side. Verify an allowed upload and download and denial for a signed-out user or staff member outside the record's scope. [Supabase private buckets](https://supabase.com/docs/guides/storage/serving/downloads)
5. Verify hosted sign-in, record access, and the main sales flow on Vercel. Record the tested revision, hosting and storage results, and any blockers. The [pilot verification record](v1.0/verification-record.md) preserves the results.

[SQL Connect transactions](https://firebase.google.com/docs/sql-connect/mutations-guide)

## Test receipt files from localhost first

Use the dedicated Supabase Free staging project and the private `afhomes-staging-receipts` bucket. Set the bucket limit to 5 MB and allow JPEG, PNG and PDF. Keep access closed to browser clients. AFHomes already checks sign-in and payment record access before it calls storage.

Add these settings to the ignored `.env.staging` file. Enter the actual Supabase secret locally and keep it out of `NEXT_PUBLIC_` settings, logs and source control.

```dotenv
AFHOMES_RECEIPT_STORAGE=supabase
SUPABASE_URL=https://<staging-project-ref>.supabase.co
SUPABASE_RECEIPT_BUCKET=afhomes-staging-receipts
SUPABASE_SECRET_KEY=<server-only-sb_secret-key>
```

Run `npm run dev:staging` and use only synthetic records and sample files. Upload a sample receipt, reload, download it, and compare its bytes with the original. Try the same link while signed out and as a staff user outside the record's scope. Replace the file and verify that the old AFHomes URL returns 404. Receipt metadata identifies the storage provider so older Firebase files still resolve through Firebase. Keep the staging credentials available as long as stored file references use Supabase.

## Verify staff profile photos

Staging staff photos use the separate private `afhomes-staging-avatars` bucket, with a 2 MiB limit and JPEG, PNG and WebP enabled. The app uses the existing server-only `SUPABASE_URL` and `SUPABASE_SECRET_KEY` settings for the same staging Supabase project. Keep direct browser access closed. Existing Firebase photos keep their original references. Local emulators and production continue using Firebase for staff photos.

After deploying the update to staging, save a sample photo with a middle name and suffix in My Account. Reload and confirm all three appear. Verify the photo URL is denied while signed out. Replace or remove the photo and verify the old URL returns 404.

## Verify customer ID images

Staging customer ID images use the separate private `afhomes-staging-customer-ids` bucket, with a 5 MB limit and JPEG and PNG enabled. The app uses the same server-only `SUPABASE_URL` and `SUPABASE_SECRET_KEY` settings. Keep direct browser access closed. Customer records store only the server metadata and an authenticated AFHomes URL. Legacy Firebase references remain readable, and local emulators and production continue using Firebase.

This bucket was added on 2026-12-02 because the staging Firebase Storage bucket did not exist. The same incident showed that an exhausted SQL Connect free-day quota surfaced as a generic 500; the API now reports that state as a 503.

After deploying the update, create one customer draft with a small PNG ID image and save. Reload and confirm the image preview, download it, and verify the URL is denied while signed out. Replace the image and confirm the old URL returns 404. Discard the draft and confirm the object is removed.

## Verify

The approved receipt counts once with one set of financial and audit effects. The forced failure leaves no partial financial or audit changes. A restricted staff account cannot retrieve another record. If a critical transaction cannot guarantee the approved behavior, document the failing case and obtain an architecture decision before expanding financial workflows.
