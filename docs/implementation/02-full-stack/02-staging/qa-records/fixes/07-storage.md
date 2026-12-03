# Staging customer ID image storage — post-run fix (2026-12-02)

This is a post-run finding from owner use of the QA1202 staging deployment, not part of the original eleven major findings.

## What happened

Saving a customer draft with a government ID image failed with:

> The draft was saved, but its ID image could not be uploaded: Something went wrong. Try again.

Two independent staging causes were confirmed:

1. The SQL Connect free-day quota was exhausted (8,200 operations; every database-backed API returned 429, which the app reported as a generic 500). Login failed for the same reason.
2. The configured Firebase Storage bucket `afhomes-staging.firebasestorage.app` does not exist, so customer ID images had nowhere to go. Receipts and staff photos already use private Supabase buckets.

The failed image upload also left the newly saved draft unknown to the wizard. Each retry created another draft; three drafts were observed.

## Fix

- Customer ID images now use the private `afhomes-staging-customer-ids` Supabase bucket on staging, with a 5 MB limit and JPEG/PNG only. Local emulators and production keep using Firebase. Older Firebase references remain readable.
- SQL Connect quota exhaustion now returns `503 service_busy` with "The service reached its daily limit. Try again later." instead of a generic 500, and the server log records the quota message.
- The customer wizard now receives the saved draft id when only the image fails, shows "Draft saved; image not uploaded", and continues from `/admin/customers/{id}/edit` so a retry cannot create a duplicate.
- The ID picker accepts JPEG and PNG only, matching the server.

## Verification

- New storage and quota tests pass (20 tests in the two targeted files).
- `npx tsc --noEmit`, `npm run lint` (three pre-existing local script warnings) and `npm run build` pass.
- A private-bucket smoke upload, download and delete against `afhomes-staging-customer-ids` passed.
- Staging sign-in and the full ID-image flow remain unverified until the SQL Connect quota resets at 16:00 Manila on 2026-12-02 and the updated app is deployed.
