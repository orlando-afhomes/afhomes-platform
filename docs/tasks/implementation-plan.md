# Leader Allowances Report — Implementation Plan

Status (2026-12-22): Phases 1 to 4 are built and not committed. Browser QA passed on 2026-12-22 (draft months). Still open: a sample-month comparison (the company allowance workbook holds no monthly data; its position figures match the platform's).

## Goal

Add a read-only **Leader Allowances** report under **Reports** with two tables for the selected payroll month:

1. **By Position** — one row each for SVD, SSM and SM.
2. **By Individual Leader** — one row for each eligible leader.

Both tables show: **Position, Effective Date, BA, PA, PB, Others, Target, Collected**. The individual table also identifies the leader.

The figures reuse the existing leader payroll calculation and stored payroll snapshots. This report does not create a second payroll calculation, change how payroll is computed, or record payments.

## Source rules and references

- `docs/business-rules/08-commissions.md` section 15 (Leader Allowances)
- `docs/business-rules/11-reports.md` (reports and exports)
- `src/modules/commissions/payroll-calc.ts` and `src/server/services/leader-payroll.ts`
- `src/panels/admin/pages/allowances-report.tsx` and `src/panels/admin/pages/leader-payroll.tsx`

## Phase 1 — Confirm and expose the report data

- Reuse existing payroll rows for each leader: position, BA, PA and PB amounts, Team TCP, credited collections and assumed inherited-account credit.
- For prepared or closed payroll, read the saved snapshot. For an open draft month, use the existing draft calculation and label the figures as draft.
- Do not alter payroll calculations, payment states, or saved payroll history.
- Confirm where applied position terms and the rate effective date can come from. If an older month has no verified stored date or applied target, show **Not recorded** rather than substituting today's settings.
- Verification: check that report data matches the existing Leader Payroll figures for the same month and leader.

## Phase 2 — Build the two report tables

- Add **Reports → Leader Allowances** with a shared payroll-month picker.
- **By Position:** aggregate the displayed individual rows for SVD, SSM and SM; show position allowance totals and targets. Do not sum credited collections across positions as a company-wide collections total because one receipt can be credited at more than one level.
- **By Individual Leader:** show Leader, Position, Effective Date, BA, PA, PB, Others, Target and Collected.
- **Target:** show the three separate BA, PA and PB thresholds; do not combine them into one number.
- **Collected:** show credited collections for allowances, including eligible assumed credit. Clearly distinguish it from cash received by the company.
- **Effective Date:** show the verified effective date of the rate actually applied to that payroll. For a position summary, show **Multiple dates** when rows differ, and **Not recorded** when no verified date exists.
- **Others:** show a dash until approved special-offer rules exist. Do not place deductions, clawbacks, or generic corrections in this column.
- Follow the approved UI patterns (`AGENTS.md` section 8): shadcn/Base UI components, Tailwind utilities, accessible labels and responsive tables.
- Verification: component and API tests for empty states, draft versus saved months, position aggregation, multiple effective dates, and missing dates.

## Phase 3 — Resolve dates and special offers

- Record the effective date alongside approved position allowance terms going forward, without rewriting closed months.
- Confirm with the owner how a rate change that takes effect in the middle of a month should apply to allowances before it changes what anyone earns.
- Obtain approved special-offer rules before populating **Others**; until then, keep it blank.
- Verification: tests proving historical closed payroll is unchanged and newly recorded terms show their effective date correctly.

## Phase 4 — Exports and final verification

- Make CSV/Excel exports match both on-screen tables, including headers, labels, totals and **Not recorded** or **Multiple dates** values.
- Compare sample months against the company allowance workbook and check that the By Position allowance totals match the By Individual Leader rows.
- Verify draft months are clearly marked, prepared payroll figures come from saved snapshots, and closed payroll stays unchanged.
- Run targeted Vitest tests, typecheck, lint, name and architecture checks, and browser QA with an approved local test account.
- No production migration or deployment is included in this phase; either requires a separate owner command.

## Open decisions

Decided on 2026-12-22:

1. **Effective date:** a change starts on the 1st of the next month.
2. **Others:** stays a dash until special-offer rules are given.
3. **Historical dates:** the baseline figures show January 1, 2027; earlier months show Not recorded.
