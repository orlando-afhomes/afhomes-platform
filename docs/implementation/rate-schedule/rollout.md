# Commission Rate Schedule rollout notes

Status: prepared 2026-12-17. This is local rollout preparation only. No production migration, connector deploy, production data change, smoke check, deployment evidence update, Git write, or deployment has been performed. Every production step below waits for the project owner's direct command.

## Scope

The release replaces fixed VIP position rates with dated commission rate periods:

- Add `CommissionRatePeriod` with inclusive `effectiveFrom` / optional `effectiveUntil` dates (Asia/Manila), `rateBp`, optimistic `version`, and a `sample` flag for sample cleanup.
- Add `CommissionRateLock` to serialize rate-period saves per product/position/commission type so overlap checks cannot race.
- Keep `CommissionRateSetting` for seller-specific overrides only; add an optimistic `version` column so concurrent override saves record a continuous old-to-new audit chain, and remove its `standardRateBp` column. Seller overrides can now be removed with an audited action so a seller returns to the dated schedule.
- Add `VipIssuanceRecheck` as a durable retry queue for VIP Number rechecks whose post-commit discovery or issuance attempt failed.
- Remove `VipPositionRate` and its `approvalReference`.
- Keep the existing audit, payment, sale and commission tables unchanged.

`dataconnect-production/schema/schema.gql` was updated with these commission-rate changes only. Existing intentional schema differences are preserved:

- Production copy still has the four retired import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`); dropping them is Phase 7 and needs its own direct owner command after every issued IGP Series Number is reserved.
- Local schema has the local-only `HistoryBatch` and `HistoryBatchRow` tables; they stay out of production until their separate phase is authorized.
- Local role-table comments differ; no role table structure changes are part of this release.

Because of these deliberate differences, the deployment evidence header will continue to report the production schema copy as out of sync with `dataconnect/schema`. Review the production diff for this release and stop on anything beyond the expected statements below.

## Expected production schema diff

The reviewed diff from `dataconnect-production/schema/schema.gql` should contain only:

1. New table `public.commission_rate_period`:

   | Column | Type | Null | Default |
   | --- | --- | --- | --- |
   | `id` | `uuid` | no | `uuid_generate_v4()` (primary key) |
   | `product` | `text` | no | |
   | `designation` | `text` | no | |
   | `role` | `text` | no | |
   | `rate_bp` | `integer` | no | |
   | `effective_from` | `date` | no | |
   | `effective_until` | `date` | yes | |
   | `version` | `integer` | no | `1` |
   | `sample` | `boolean` | no | `false` |
   | `updated_at` | `timestamp with time zone` | no | |

2. Unique index on `(product, designation, role, effective_from)`. The local emulator generated name is `commission_rate_period_product_designatirole_effectiveFrom_uidx`; use the generated CLI name from the reviewed diff.
3. New table `public.commission_rate_lock` for the per-key save lock (from `CommissionRateLock`; `schedule_key text not null`, `version integer not null default 0`, primary key on `schedule_key`; use the generated CLI name/columns from the reviewed diff). No data is migrated into it.
4. New table `public.vip_issuance_recheck` for the durable VIP Number recheck retry queue (from `VipIssuanceRecheck`; `contract_id text not null`, `reason text not null`, `last_error text`, `updated_at timestamp with time zone not null`, primary key on `contract_id`; use the generated CLI name/columns from the reviewed diff). No data is migrated into it.
5. `alter table commission_rate_setting add column version integer not null default 1;` and `alter table commission_rate_setting drop column standard_rate_bp;`
6. `drop table vip_position_rate;` (the old table has composite primary key `(designation, role)` and columns `rate_bp`, `approval_reference`, `details`, `updated_at`).

The Data Connect CLI generates the authoritative SQL. Reference shape matching the local emulator schema:

```sql
create table public.commission_rate_period (
  id uuid primary key default uuid_generate_v4(),
  product text not null,
  designation text not null,
  role text not null,
  rate_bp integer not null,
  effective_from date not null,
  effective_until date,
  version integer not null default 1,
  sample boolean not null default false,
  updated_at timestamp with time zone not null
);

create unique index commission_rate_period_product_designatirole_effectiveFrom_uidx
  on public.commission_rate_period (product, designation, role, effective_from);

create table public.commission_rate_lock (
  schedule_key text primary key,
  version integer not null default 0
);

create table public.vip_issuance_recheck (
  contract_id text primary key,
  reason text not null,
  last_error text,
  updated_at timestamp with time zone not null
);

alter table public.commission_rate_setting
  add column version integer not null default 1,
  drop column standard_rate_bp;
drop table public.vip_position_rate;
```

Training note for the operator: the two drops are destructive. Do not use the SQL above as a replacement for the reviewed `dataconnect:sql:diff` output or run any production command without the owner's direct instruction.

## Pre-migration requirements (owner command required)

1. **Direct command and window.** Get the owner's explicit command for production migration, connector deploy, app release, and deployment-record update. Choose a short controlled release window. Pause VIP/IGP issuance and commission-rate edits and tell staff the change window.
2. **Recovery point.** Confirm the latest Cloud SQL automated backup succeeded and point-in-time recovery is enabled. Record the backup timestamp and chosen recovery point. Do not proceed without a verified recovery point.
3. **Capture old rate tables first.** Before any drop, run read-only exports and keep them in an approved restricted location outside Git:

   ```sql
   select member_id, product, role, rate_bp, standard_rate_bp, details, updated_at
   from public.commission_rate_setting
   order by member_id, product, role;

   select designation, role, rate_bp, approval_reference, details, updated_at
   from public.vip_position_rate
   order by designation, role;
   ```

   Record row counts and a checksum. `commission_rate_setting` rows are retained by the migration; only `standard_rate_bp` is dropped. `vip_position_rate` rows disappear from the database and exist only in this export unless the owner approves mapping them to dated periods. Do not auto-convert them into active schedule periods; rates and effective dates must be supplied/approved by the owner.
4. **Classify existing seller rate rows before go-live.** The old seller-onboarding and Apply position standard flows copied the position standard into `commission_rate_setting` (`standard_rate_bp = rate_bp`). Under the new rule every retained row is a seller-specific override and takes precedence over the schedule, so copied standards must not remain as overrides. Before resuming issuance, preview and have the owner classify the exported rows:

   ```sql
   select count(*) as total_rows,
          count(*) filter (where standard_rate_bp = rate_bp) as copied_standard_rows,
          count(*) filter (where standard_rate_bp is distinct from rate_bp) as differing_rows
   from public.commission_rate_setting;

   select member_id, product, role, rate_bp, standard_rate_bp, details, updated_at
   from public.commission_rate_setting
   where standard_rate_bp is not distinct from rate_bp
   order by member_id, product, role;
   ```

   Cross-check `COMMISSION_POSITION_RATE_APPLIED` audit history. Genuine owner-approved exceptions stay. Because saving a VIP rate period or setting/removing a VIP override automatically rechecks pending contracts and can issue a VIP Number, do **not** use Admin → Commissions → Rates to prepare or clean up data while issuance is paused. Remove copied-standard rows with the owner's approval through a reviewed data-only SQL cleanup during the controlled window, before the new app is exposed, and record the removed row count and checksum. Confirm the remaining override list contains only approved exceptions. The audited Remove Override action is for later changes after go-live.
5. **Review the production diff.** Run the read-only preview with the production config and project:

   ```powershell
   firebase dataconnect:sql:diff --config firebase-production.json --project afhomes-platform
   ```

   Confirm the output contains only the expected new tables/index/column and the two destructive drops. Stop and report if any other table, column, index, or destructive change appears. The owner approves that exact diff before migration.
6. **Prepare the active schedule values (data-only during the pause).** There are 16 schedule keys (2 products VIP/IGP × 4 positions SVD/SSM/SM/OST × 2 commission types DSC/DRI). Prepare the owner-approved active period for each key as reviewed data-only SQL during the controlled window, before the new app is deployed; do not use the Rates screen for setup while issuance is paused:
   - rate in percent converted exactly to basis points (0 to 100%; an approved zero is valid);
   - `effectiveFrom` on or before the go-live date in Asia/Manila;
   - optional `effectiveUntil` (open-ended allowed), no overlaps, no date inversion;
   - no invented or sample rates in production. Seller-specific overrides remain separate and take precedence.
   - **Legacy IGP sales:** existing IGP sales stored an empty `commissionRates` list before this release. A later correction resolves missing or changed DSC and DRI rates for the sale's original issuance date (`sale.date`). A Series Number reissue is a replacement, not a correction: it resolves both rates for the requested replacement issuance date shown by the new Series Number, not the old number's date. Both block with `rate_missing` if no period or override covers the applicable date; the owner must decide whether to enter historical periods or overrides before correcting or reissuing those sales. IGP commission release is not built yet.

## Release sequence (only on the owner's direct command)

Compatibility note: the previous app revision expects `vip_position_rate` and `commission_rate_setting.standard_rate_bp`; the new revision expects `commission_rate_period`. Applying the drops while the old app is serving can break old rate screens/issuance, while deploying the new app before the new table exists can break new rate reads. Use one controlled window, or an owner-approved expand/contract sequence that creates the new table first, verifies the new app, and removes the old objects afterward.

Controlled-window sequence (data-only setup before the new app is exposed):

1. Confirm the recovery point and pause issuance/rate edits. Record the VIP Number baseline before any data setup:
   ```sql
   select
     (select count(*) from public.contract where vip_number is not null) as numbered_contracts,
     (select count(*) from public.issued_number_reservation where number_type = 'VIP') as vip_reservations,
     (select md5(coalesce(string_agg(vip_number, ',' order by vip_number), '')) from public.contract where vip_number is not null) as vip_numbers_checksum;
   ```
2. Apply the owner-approved migration with the production config:

   ```powershell
   firebase dataconnect:sql:migrate --config firebase-production.json --project afhomes-platform
   ```

   Use `--force` only when the owner explicitly approves the reviewed destructive diff and the CLI requires it. Stop on any unexpected statement or failure.
3. Deploy the matching SQL Connect schema/connector separately:

   ```powershell
   firebase deploy --only dataconnect --config firebase-production.json --project afhomes-platform
   ```
4. While issuance is paused and before deploying the new app revision, run the reviewed data-only SQL cleanup of owner-approved copied-standard override rows (from pre-migration requirement 4) and insert the 16 owner-approved active schedule periods (from pre-migration requirement 6). Do not use Admin → Commissions → Rates for this setup: each VIP rate period save or override change rechecks pending contracts and can issue a VIP Number.
5. Verify the prepared data before the new app is exposed:

   ```sql
   select product, designation, role, rate_bp, effective_from, effective_until
   from public.commission_rate_period
   where effective_from <= (now() at time zone 'Asia/Manila')::date
     and (effective_until is null or effective_until >= (now() at time zone 'Asia/Manila')::date)
   order by product, designation, role;
   ```

   Expect exactly 16 rows (one for each product/position/commission type), with no missing key, no overlapping period for the same key, and no `sample = true` rows:

   ```sql
   select count(*) as sample_rows from public.commission_rate_period where sample;
   ```

   Also confirm the seller-override list contains only owner-approved exceptions and no copied legacy standards, and record the row counts/checksum of the cleanup.
6. Verify no VIP Numbers were issued during setup. Re-run the baseline query from step 1; `numbered_contracts`, `vip_reservations` and `vip_numbers_checksum` must match exactly. If any value changed, stop, identify the contracts/numbers issued during the pause before doing anything else, and get the owner's decision before resuming issuance.
7. Deploy the matching app revision through the normal owner-approved release path for the same commit/revision.
8. Verify schema reconciliation and schema shape:

   ```powershell
   firebase dataconnect:sql:diff --config firebase-production.json --project afhomes-platform
   ```

   Expect an exact match. Also confirm `commission_rate_period` (including `sample`), `commission_rate_lock` and `vip_issuance_recheck` exist, `commission_rate_setting.standard_rate_bp` is gone while its `version` exists, and `vip_position_rate` is gone. Confirm the append-only audit trigger still exists and was not touched by this migration.
9. Run production smoke checks: `/` 200, `/login` 200, signed-out `/admin` 307 to login, signed-out `/api/v1/customers` and `/api/v1/audit` and `/api/v1/commissions/rates` return 401; sign in with an approved account and confirm the Commission Rates screen loads with Active periods for all 16 keys, no missing-rate notice, only approved seller overrides, and a spot check that a seller without an override resolves from the schedule. Check Cloud Logging for errors. Do not create production test records without separate owner approval.
   After the owner authorizes resuming issuance, an authorized administrator must explicitly POST to `/api/v1/commissions/rate-reconciliation` with the normal same-origin and Idempotency-Key protections. This scans all pending contracts, including those created before the migration. Record issued, remaining and failed counts. Investigate failures and repeat with a new key as needed. Opening the Rates screen performs no issuance.
10. Record the release, migration diff, recovery point, setup verification, smoke results, and revision in the deployment evidence using the deployment-record process (`node scripts/deployment-record.mjs --note "..."` after the release; only on the owner's direct instruction).

## Rollback notes

1. Stop issuance/rate edits and capture evidence before changing anything. Export any new `commission_rate_period` rows first if the new schedule was used; audit rows stay append-only and are not deleted.
2. **App-only rollback is not enough.** The previous app expects the dropped `vip_position_rate` table and `standard_rate_bp` column. Roll back the app and schema together to the previous verified revision, or apply a reviewed forward fix. If a new sale was already issued while the new schedule was live, keep its frozen rates and audit history; get the owner's decision before any rollback that touches them.
3. **Schema rollback after the drops** (use the pre-migration export; do not invent values). The cutover may have deleted copied-standard rows, so restoring only column values on surviving rows is not enough: reconcile the full pre-migration key set and reinsert missing rows, then restore each surviving row's original values:

   ```sql
   alter table public.commission_rate_setting
     add column if not exists standard_rate_bp integer;

   -- Recreate every exported commission_rate_setting row, including rows deleted by the cutover cleanup,
   -- and restore original values on surviving rows. Example shape (values come from the pre-migration export):
   -- create temp table rollback_rate_setting_export (
   --   member_id uuid, product text, role text, rate_bp integer, standard_rate_bp integer, details jsonb, updated_at timestamp with time zone
   -- ) on commit drop;
   -- insert into rollback_rate_setting_export (member_id, product, role, rate_bp, standard_rate_bp, details, updated_at)
   -- values (...); -- full pre-migration export rows
   --
   -- insert into public.commission_rate_setting (member_id, product, role, rate_bp, standard_rate_bp, details, updated_at)
   -- select member_id, product, role, rate_bp, standard_rate_bp, details, updated_at
   -- from rollback_rate_setting_export
   -- on conflict (member_id, product, role) do update set
   --   rate_bp = excluded.rate_bp,
   --   standard_rate_bp = excluded.standard_rate_bp,
   --   details = excluded.details,
   --   updated_at = excluded.updated_at;

   -- Verify counts and a deterministic checksum of the restored table match the pre-migration export:
   -- select
   --   (select count(*) from public.commission_rate_setting) as actual_rows,
   --   (select count(*) from rollback_rate_setting_export) as expected_rows,
   --   (select md5(coalesce(string_agg(concat_ws('|', member_id, product, role, rate_bp, coalesce(standard_rate_bp::text, '')), E'\n' order by member_id, product, role), ''))
   --      from public.commission_rate_setting) as actual_checksum,
   --   (select md5(coalesce(string_agg(concat_ws('|', member_id, product, role, rate_bp, coalesce(standard_rate_bp::text, '')), E'\n' order by member_id, product, role), ''))
   --      from rollback_rate_setting_export) as expected_checksum;

   alter table public.commission_rate_setting drop column if exists version;

   create table if not exists public.vip_position_rate (
     designation text not null,
     role text not null,
     rate_bp integer not null,
     approval_reference text not null,
     details jsonb,
     updated_at timestamp with time zone not null,
     primary key (designation, role)
   );

   -- Insert the exported vip_position_rate rows with their original values.

   -- After exporting any new schedule rows and confirming with the owner:
   drop table if exists public.vip_issuance_recheck;
   drop table if exists public.commission_rate_lock;
   drop table if exists public.commission_rate_period;
   ```

   Rehearse this rollback on disposable data before production: start from an exported copy, simulate the cutover cleanup (including deleted seller-rate rows), run the restore statements, and confirm row counts, checksum, restored values and the previous app's seller-rate lookup all match. Then restore/deploy the previous verified connector/schema revision and app release from the prior release commit; rerun `dataconnect:sql:diff` and the previous smoke checks.
4. **If the rollback data is incomplete or corruption is suspected:** restore the approved Cloud SQL backup or point-in-time recovery point to an isolated instance first. Verify counts, official identifiers, rate values, audit continuity, and app compatibility in isolation; only the owner approves any production cutover. Do not restore directly over production or run a data reset.
5. Record the rollback action, reason, verified recovery point, revision, and follow-up in the deployment record.

## Local preparation checks completed

- `dataconnect-production/schema/schema.gql` now matches the local schema for `CommissionRateSetting` (with `version`, without `standardRateBp`), `CommissionRatePeriod` (with `sample`), `CommissionRateLock` and `VipIssuanceRecheck`. Type comparison confirms the only remaining differences are the intentional pre-existing ones listed under Scope.
- Local disposable emulator schema introspection confirmed the `commission_rate_period` columns, primary key, and unique index name shown above, and confirmed the current `commission_rate_setting` columns and override primary key.
- Phase 5 local verification passed: full emulator suite 449 tests, targeted commission/UI tests, typecheck, lint, naming/architecture checks, build, and Super Admin browser QA. No production migration or production query was run for this preparation.
- Rate-schedule review fixes (2026-12-17): full emulator suite 453 tests passed (none skipped), including new tests for audited override removal, atomic overlap concurrency, edit-to-expired rejection, legacy IGP rate resolution, VIP issue-date fallback, trailing gaps and schedule UI. On the disposable test emulators, `db:sample:clear:test` dry run previewed 16 sample rate periods, `--apply` deleted them, and a second dry run showed zero. Typecheck, `npx eslint src scripts`, naming/architecture checks and `npm run build` passed. `npm run lint` as a whole is blocked by the pre-existing ignored `.firebase/turbo-probe-qRhwv6` generated folder; a broader non-emulator run passed 1,757 tests with 2 unrelated failures in untouched files (`data-cleanup.test.tsx` label wording and `print-link.test.tsx` revision label). No production migration, production query, Git write or deployment was performed.
- Rate-schedule review follow-up (2026-12-18): added a guarded `CommissionRateSetting.version` for continuous concurrent override audit history, a durable `VipIssuanceRecheck` retry queue and post-commit receipt/rate rechecks, the data-only cutover sequence and full-key rollback restore statements above. Local verification passed: full emulator suite 458 tests (none skipped) including concurrent first-time and existing override audit chains, post-commit discovery failure/retry tests and the crossed receipt/rate ordering test; targeted rate-schedule/UI tests 33 tests; typecheck, `npx eslint src scripts`, naming/architecture checks and `npm run build`. The rollback restore SQL was rehearsed on a disposable in-memory PostgreSQL instance with a synthetic pre-migration export: a deleted copied-standard row and a changed surviving row were restored, row counts and checksum matched, and the restored table shape matched the previous schema. No production migration, production query, Git write or deployment was performed.
