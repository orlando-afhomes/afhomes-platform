# Phase 1 — Inventory and approval

## Goal

Produce a read-only list of seeded and manually created samples to remove from staging and regular localhost. Inventory the prototype's in-memory mock seed separately.

## Inventory

- List every SQL Connect table, Firebase Auth account, and Supabase or Firebase Storage object used by the application. Inspect seed scripts, fixture builders, setup records, the staging verification record, and QA records to identify sample provenance.
- Use the owner's confirmation as provenance for people in scope. Orlando is the only real person. All other customers, staff profiles, login accounts, sales-network members, and accreditation records are samples. This includes the Gmail account, Sales Manager, and AA number flagged in the original report. Include the separately uploaded sample receipt and its verified file in the updated inventory.
- The owner also confirmed that every customer, finance, membership, and sales record in scope was created for testing. Include all contracts, sales, receipts, adjustments, and membership activity in the sample inventory. Verify the underlying records that feed each dashboard and report total during preflight.
- Classify records using the owner's confirmation, seed data, or documented QA runs. Flag any unverified record or dependency for review. Refresh the report and exact record list because the original inventory predates the revised scope.
- For each verified sample, record its environment, entity type, stable ID, provenance, links to parent and child records, linked files, and proposed action. Include dependent receipts, payments, adjustments, commissions, payouts, memberships, points, imports, registrations, IGP records, month-close records, and audit events.
- Identify records tied to the retained Orlando account or required department baseline. Flag any dependency that would prevent removal or break the retained account.

## Retention and recovery

- Document how the audit events, required records, and their references will be preserved. Flag covered records for owner and Legal review. Record the retention decision before any removal that affects them.
- Inventory every previously issued AA and VIP number, including older VIP records that lack sequence metadata. Link each issued number to the existing number or allocation record before cleaning up its sample owner.
- Prepare a restorable staging export of the affected records and files. Record environment and schema identifiers and verify the restore in a separate environment before deleting from staging.
- Produce a dry-run report with proposed counts and record IDs, grouped by environment and dependency order. Never include credentials or unnecessary personal information in the report.

## Approval gate

The owner reviews the dry-run report and approves the exact environment and record set. Any record whose origin or retention status is unclear stays in place and is listed for follow-up. Staging and regular localhost approvals are separate because they are different data stores.

## Acceptance

- Every proposed deletion has documented sample provenance and dependencies.
- Retained records and audit-history conflicts are explicit.
- Staging recovery is verified before any deletion.
- No data is changed in this phase.
