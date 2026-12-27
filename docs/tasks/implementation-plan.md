# Report Graphs: Implementation Plan

Status (2026-12-23): **Phase 1 done. The owner approved the corrected mock-up (2026-12-23); the President has not reviewed it yet. Phases 2 to 5 (server totals, graph components, screens, PDF and print) are built, and Phase 6 verification is done, not committed (2026-12-23).** Phase 7 (referrer from another team) is built, not committed; commit it apart from the graphs. A go signal does not authorize a commit, push, deployment or production change.

## Goal

Give management automatic, customizable bar, line and pie graphs for teams, commissions and leader allowances, on screen and optionally in the PDF or print.

Visual reference: [mock-up](https://claude.ai/artifact/5LG9RmAJ59urtnTzVqNcFQ) (sample data). Its terms and percentage are corrected in Phase 1.

## Decisions by the owner (2026-12-23)

| Topic | Decision |
|---|---|
| Primary rule | The company rulebook governs. Owner decisions fill only what it does not cover |
| Seller and referrer | May be in different SVD teams, as the rulebook allows. The same-team limit on the forms will be removed |
| Location | New **Teams** tab in Reports, plus graphs inside the Commissions and Leader Allowances tabs |
| Team figures | Closed Deal TCP, Collections and Reservations, shown separately |
| Commission figures | Approved and Paid, never added together |
| Reservation | Counts once, on the date approved receipts first cover the full reservation fee. It stays in that month after the sale becomes a Closed Deal |
| Team | One team per SVD. Opening it shows the SSM and SM teams below |
| Team count | Each sale counts once, under the closing seller's team |
| Team transfer | A sale stays with the team recorded at the time of the sale |
| Graph contents | As listed under "Graphs". Commission graphs cover VIP only for now |
| Automation | Computed live by the server. Closed payroll months use their saved figures |
| Library | D3, only the packages needed |
| Reversed or cancelled reservation | A reversed fee payment removes the reservation. A later cancellation does not |
| IGP reservation | Counts on the reservation fee date in the Series Number. A sale that started directly at the Contract to Sell is not counted |
| Default view | January to the current month |
| Teams and commission graphs access | Super Administrator, Administrator and Finance. Sellers keep their current Commission report without graphs |
| Print | "Include graphs" switch (starts on), then a checkbox for each graph |
| Allowances PDF | Added, with the same graph choice |

## Rule check against the company files

Sources: IST service contracts v2.4, Upgrade Memorandum (AFhomes, 24 Sep 2026, Issue 3), User Manual v2.3 and Workbook 2 Rev Q. JAD was left out because it is a separate company.

| Term | Company rule | Platform today |
|---|---|---|
| Closed Deal | 25% (VIP) or 10% (IGP) approved collection, tested per sale and frozen on the sale | Matches |
| Closed Deal TCP | Full contract price, in the month the threshold is first reached | Matches. The Sales report calls it Confirmed Sales |
| Collections | Approved receipts, in the month they count, including installments on older sales | Matches in the Payments Received report and Leader Payroll |
| Collected to date, Collection % | Per sale: approved receipts divided by its TCP | Matches (`collectionPercent`) |
| Commission release | VIP 100% at 40%. IGP 40% at 40%, the rest at full payment | VIP matches. IGP commissions are not built |
| Allowance test | Team Closed Deal TCP plus credit, and collections plus credit of at least 40% of the target | Matches in Leader Payroll |
| Reservation count | No company rule | New rule, decided above |
| Graphs and team dashboard | No company rule | New, this plan |

Findings:

1. "TCP collected" is not a company term and will not be used.
2. `src/modules/commissions/allowance-assembly.ts` counts only collections of sales that closed in the same month, which differs from the company rule. Its review panel is not mounted on any page found, and Leader Payroll uses the correct calculation. Do not use it for graphs. Its removal is a separate task.
3. The forms limit the referrer to the seller's SVD team. The rulebook does not, so the limit will be removed in Phase 7.

## How the numbers are produced

- One server service reads approved records and returns ready totals per month and team. The browser only draws them.
- Reuse the existing rule functions in `src/modules/sales/rules.ts` and `src/modules/finance/rules.ts`. No second formula.
- **Closed Deal TCP** uses the sale's dated adjustments, as the Sales report does, for VIP and IGP.
- **Collections** are net of refunds and reversals. Money moved between contracts by a card level change is not new money.
- **Reservations** for VIP follow the decision above. IGP has a reservation fee too: its Series Number is issued when that fee is paid and carries the date (business rule 14, section 5). IGP sales that started directly at the Contract to Sell are not counted. A card level change is not a new reservation.
- **Team** on the Teams tab is the closing seller's team recorded at the time of the sale, as Workbook 2 records on the sale. Each sale counts once, so all teams add up to the company total. Label it "by seller's team". Do not call it "Team Closed Deal TCP", because that company term credits the leaders of both the seller and the referrer. That credit appears in the Leader Allowances graphs. Records without an SVD appear as "No team".
- **Allowance graphs** use the leader payroll results per leader, so they follow the current upline rule. Open months are labelled as estimates.
- The Allowances line graph needs several payroll months. Closed months read the snapshot; measure the cost of computing open months before setting its default range.
- `shortcut`: rows are read per request. Add saved totals only if the page becomes slow.

## Graphs

| Tab | Line | Bar | Pie |
|---|---|---|---|
| Teams | Monthly movement per team | Closed Deal TCP beside Collections, per team | Reservations per team |
| Commissions (VIP only) | Monthly Commissions | Approved vs Paid, by team, position or top 10 people | Commission Shares (Approved only), by team, or by DSC and DRI |
| Leader Allowances | Monthly total and BA, PA, PB | Each leader, split into BA, PA and PB | Share of BA, PA and PB |

Customizing (replaced 2026-12-23): every graph offers Bar, Line, Pie and Table, and only the chosen view is remembered on that browser. Every graph has a table view, keyboard access, reduced-motion support and a phone layout.

## Phases

Each phase starts only on the owner's yes.

### Phase 1: Rules and corrected mock-up
- Correct the mock-up: Closed Deal TCP, Collections, Reservations, drill-down to SSM and SM, no "TCP collected". Owner approves the look.
- Record the decisions in business rules 11 and 13, the decision register and the permission matrix.

### Phase 2: Server totals
- Add pure monthly team calculations, the service, its `/api/v1/reports` route, Zod contract and permission checks.
- Tests: 25% and 10% thresholds, reservation date, refund, reversal, cancelled sale, card level change, team transfer, "No team", month edges in Asia/Manila, and refused roles.

### Phase 3: Graph components
- Add the needed D3 packages, pinned: only `d3-scale` and `d3-shape` were needed (React draws the SVG; motion is CSS; months use the date filter).
- Build shared bar, line, pie and table views in `src/shared/components/dashboard/` using existing theme tokens.

### Phase 4: Screens
- Teams tab, then Commissions graphs, then Leader Allowances graphs, each with its graph views.

### Phase 5: PDF and print
- Draw selected graphs in the existing PDF builder (`report-pdf.ts`). Add the graph choice to PDF and Print, and add the Allowances PDF.
- Excel and CSV stay as data only. Exports stay in the audit log.

### Phase 6: Verification
- Teams totals must equal the Sales report and the Payments Received report for the same dates. Allowances must equal Leader Payroll. Commissions must equal the Commission report.
- Targeted tests, lint, typecheck, build, and browser checks by role, phone size and PDF, all on the local emulators.

### Phase 6 results (2026-12-23, local emulators)

- Passed: production build, type check, lint on `src` and `scripts`, architecture check. Full `npm run lint` fails only on files under `.firebase/`.
- Screen and unit tests: 1820 passed, 2 failed (data cleanup note removal, saved application reprint). Both also fail on the original code.
- Server tests: 473 passed, 16 failed (commissions, IGP, rate issuance and recheck). The same 16 failed on the original code in the Phase 2 check.
- Totals: Teams equals the Sales and Payments Received figures (server tests). Commission graphs equal the commission list and report cards. The December allowance total equals the Leader Payroll card.
- Browser: Administrator and Finance see the graphs; an SVD has no Teams tab and no commission graphs. Clerk, SVD and OST are refused by the server. Phone width has no sideways page scroll. Print preview opens.
- Not covered: IGP sales in the sample data, load time on realistic data, and the President's review.

### Review fixes (2026-12-23)

- All nine findings of the 2026-12-23 review are fixed; see `docs/review/implementation-review.md`.
- Hiding teams and leaders was removed with the Customize panel (graph views, below).
- Commissions keep the position they were earned in. The top 10 people are ranked by Approved.

### Sales Performance chart (2026-12-23, after the President's messages)

- Added: TCP, Collected Current Month and Collected Previous Month/s per team with amounts above the bars; Show by SVD, SSM or SM; This month and This year; the chart on the management Dashboard; Download image on report graphs. It replaces the "Closed Deal TCP and Collections" graph.
- **Before release:** the President to confirm (1) "Previous Month/s" means money collected this month for earlier sales, and (2) the TCP bar counts Closed Deals only.
- Not included: a real PowerPoint file and VIP loyalty points tracking.

### Graph views (2026-12-23)

- Every report graph has Bar, Line, Pie and Table. The Customize graphs panel is removed; only the chosen view is remembered.
- **Before release:** the President to confirm that "customizable" means this.

### Phase 7: Allow a referrer from another team
- Remove the same-team limit from the customer application, contract preparation, new IGP sale and Correct Commission screens. Keep every other seller and referrer check.
- Changing the seller or referrer must no longer clear the other person because of their team.
- Tests: SM, SSM and SVD on the sale come from the closing seller; DSC goes to the seller and DRI to the referrer; Leader Payroll credits both sides and counts a shared leader once.
- Built and released apart from the graphs, on its own go signal.
- Result (2026-12-23): the four forms offer every seller as referrer and no longer clear the other pick. Form tests and a payroll test (both uplines credited, shared leader once) pass. Not seen in the browser with two teams, because the sample data has one SVD team.

## Seller and referrer rule (decided 2026-12-23: follow the rulebook)

- **Allowed:** the "Design Decisions Memo - Capacity, File Rollover and Receipt Matching" (24 Sep 2026, Issue 3), D2, says a referrer "may sit under another SVD".
- **Upper management on the sale:** the closing seller's. Workbook 2 Rev Q copies the salesperson's SM, SSM and SVD when the number is issued (`TryIssue`, columns M to O). The platform already does the same (`sellerUpline` and `genealogyOf`).
- **Allowance credit:** ruling I1 of the Upgrade Memorandum, confirmed by management on 28 Sep 2026, counts a sale once for every leader above either person. Workbook 2 keeps both uplines on each receipt. Leader Payroll already does the same.
- **Known effect:** when the two teams have different leaders, both sides can earn allowances from one sale. This is the company rule, not an error.
- **Replaces:** the owner's same-team instruction of 2026-11-20, found only in a code comment.

## Still to check while building

These are not business decisions, except the first:

1. The President's approval of the corrected mock-up (Phase 1).
2. Answered in Phase 2: IGP sales record how they were issued (`entry`: reservation or Contract to Sell). An IGP reservation also needs an approved, unreversed reservation receipt.
3. Fixed after the review: the allowance line graph uses one request, and open months share one read of the records. Not measured on realistic data.

## Not included

IGP commission graphs, changes to payroll or commission calculations, seller access to team graphs, scheduled email reports, and any production release.

---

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
