# Allowance Rates — Implementation Plan

Status (2026-12-22): Approved. Phases 1 to 4 are done and not committed; production migration is still to be done. Deletes use a form dialog, because a reason is required. No existing rate data needed carrying over.

## Goal

Give allowances the same structure as commissions: one tab for what people earn, one tab for the rates, with add, edit and delete.

Commissions area tabs after this change: Seller Commissions, Commission Rates, Commission Paybacks, **Leader Allowances**, **Allowance Rates**.

| Tab | What it holds |
|---|---|
| Leader Allowances | The monthly payroll register, as today. No rate settings. |
| Allowance Rates | **Position rates** (SVD, SSM, SM: three targets, BA, PA, PB rate) and **Leader overrides** (a leader's own BA, PA or PB rate). |

Appointment date, engagement end and suspensions stay in each leader's Payroll Settings. They are facts about the person, not rates.

The payroll calculation and the Reports → Leader Allowances tables keep their formulas and columns.

## Owner decisions (2026-12-22)

1. A period has a start month only. It ends when the next one starts, so there are no gaps or overlaps.
2. Current and future periods can be edited or deleted. Ended periods are read-only.
3. Leader overrides move to the Allowance Rates tab and are dated.

## Rules

- Status is Active, Scheduled or Expired, from the Asia/Manila current month.
- A new period starts in the current month or later. One period per position (or per leader) per start month.
- Prepared and closed months keep their saved snapshot. No add, edit or delete changes them.
- The baseline position period cannot be deleted. It shows January 1, 2027.
- A leader override ends by adding a period with all three fields blank, which returns the leader to the position rate.
- Every add, edit and delete needs a reason, is audited, and is refused if someone else changed the record first.
- Permission: `commission.rates.manage`.
- The report's Effective Date is the later of the position period and the leader's override period.

**This changes a rule made earlier on 2026-12-22.** That rule said a saved change always starts next month. With decision 2, editing the Active period changes this month, and also any earlier month inside the same period that has not been prepared. The edit dialog must say so before saving. Business rule 08 section 15 and the decision register need the amendment.

## Change (owner, 2026-12-22)

Leader overrides moved from the Allowance Rates tab to Leader Allowances: one Override button, an Override badge on the row, and the history in the leader's details. Allowance Rates holds position rates only. This replaces the two-table layout described above.

## Phase 1 — Rules and domain logic

- Amend business rule 08 section 15 and the decision register.
- Pure functions: the period covering a month, status, and which periods can be edited or deleted.
- Tests: month boundaries, year rollover, months before 2027, blank override, expired periods.

## Phase 2 — Data and API

- New tables `AllowanceRatePeriod` (position, start month, six figures, version) and `AllowanceOverride` (member, start month, BA, PA, PB rate, version), unique on position or member plus start month.
- Carry over existing local data: `PayrollPositionTerms` and its `schedule` into periods, and the override fields of `PayrollProfile` into overrides.
- List, add, edit and delete services and routes. Payroll and the report read the new tables.
- Stop writing the old fields. Removing them is a later cleanup.
- Tests: permissions, validation, stale version, audit, and prepared and closed months unchanged.

## Phase 3 — Screens

- Add the Allowance Rates tab, built like Commission Rates: two tables, filters, Add, Edit and Delete dialogs, status badges.
- Remove the position terms buttons from Leader Allowances and the override fields from Payroll Settings.
- Follow `AGENTS.md` section 8. Deletes use the shared confirmation dialog.
- Component tests for both tables, locked rows and the Active-period warning.

## Phase 4 — Verification

- Before and after the data move, the same month gives the same figures for every leader.
- Targeted Vitest tests, typecheck, lint, name and architecture checks, browser check on local sample data.

## Not included

Production migration, deployment and commits each need the owner's separate command. Before go-live, production needs the new tables and the same data carry-over.
