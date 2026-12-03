# Staging recovery rehearsal

On 2026-12-02, the owner authorized removal of verified staging samples and their test audit events while keeping Orlando Dela Cruz as Super Admin. The live checks confirmed `afhomes-staging`, SQL Connect service `afhomes` in `asia-east1`, Orlando's linked sign-in and staff record, and the private `afhomes-staging-receipts` bucket.

## Removal list

- The [exact list](04a-staging-removal-review.csv) contains 1,989 entries eligible after preflight, including 783 test audit events. Six audit events are held. One sample customer is already absent.
- The owner discarded that sample customer between the first inventory and the export. Its related audit entry and duplicate-request record are included in the refreshed list.
- The removal list SHA-256 is `2769DA8D0079EF2FB31720ACAF9A058982627E043B2D9877EC883536F40BD6FF`.

## Backup and recovery

- The logical export is encrypted for the current Windows account and stored outside the repository in `%LOCALAPPDATA%\AFHomes\StagingRecovery\afhomes-staging-448d94917a56498e8c0153889a27789b.dpapi`. Its SHA-256 is `926BA5B61AB23E698A77B9632D558E9FF5A6B2177701060FE788E82F0EAEC385`.
- Restore to `demo-afhomes-recovery` matched all 2,034 rows across 51 tables, including 789 audit events. The row comparison included values and relationships. All 18 Firebase account IDs and their database links matched. The restored Supabase receipt had the same SHA-256 as the source.
- The local sign-ins used temporary passwords. Recovery of original credentials remains unverified. The export contains the password hashes and salts returned for 17 sign-ins.
- Cloud SQL backup listing returned HTTP 403 with the current service account. Firebase Storage listing returned HTTP 404, and the database backup showed no Firebase receipt, customer-ID image, or staff avatar references. Supabase receipt storage was exported separately.

## Local deletion rehearsal

- Restored the encrypted snapshot into the dedicated recovery emulators and applied the exact removal list there. The database transaction removed 1,971 rows. The Auth and storage checks removed 17 test sign-ins and one receipt file. Orlando's local test sign-in returned HTTP 200.
- Verified one owner account, one linked staff profile, one protected department role, ten departments, six retained audit events, and 48 AA/VIP reservations. Customer, sale, payment, and membership tables were empty. Relationship checks passed at transaction commit.
- The first deletion attempt rolled back because a parent deletion also removed its listed children. The passing attempt deleted dependent rows first and verified one deletion per listed database key.
- This rehearsal used the local PostgreSQL maintenance connection. It did not verify the hosted audit trigger or a hosted maintenance path. The storage test used the isolated Firebase Storage emulator with the backed-up Supabase receipt bytes.

## Open items at rehearsal time

- Verify sign-in recovery with original credentials or obtain the owner's documented acceptance that affected sample accounts would require password resets after recovery. Orlando's account is excluded from removal in either case.
- Apply and verify the prepared reservation schema and compatible application, then backfill the current AA and VIP numbers. Verify an authorized staging maintenance path that preserves the normal audit protections. Refresh the manifest against staging immediately before the write.
- This rehearsal queried staging and wrote the recovery copy to an isolated local emulator. See the [staging cleanup result](04c-result.md) for the later deletion and browser checks.
