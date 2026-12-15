# Dynamic VIP Grant — Phase 6 Release Readiness Review

**Status: Owner approved the open release items on 2026-12-15 and directed continuation toward release. Production is unchanged; deployment and production print-access changes have not been executed.**

Prepared: 2026-12-15
Scope: Local dynamic VIP Grant implementation (Phases 1–5)
Next decision: Release execution steps and production print-access recipients

## 1. What is ready

- One dynamic Grant renderer uses the finalized contract snapshot for tier, price, validity, benefits, customer details, VIP Number, payment schedule, and due dates.
- Annex A lists the actual schedule rows from the contract and continues onto another page for long plans.
- Grant printing works locally for Bronze, Silver, and Gold; standard four-month plans, Spot Cash, Move A, Move B, Non-Standard, future approved plans, and a 40-installment example.
- Print access remains limited to authorized IMS/SMD staff with the explicit `vip-documents.print` permission.
- Print checks require a supported configured plan, a finalized contract, issued VIP Number, recorded signed Reservation Agreement, and verified coverage of the required initial amount. Replaced contracts, pending cancellations, insufficient payment, reversal below threshold, and schedules that do not add up to the contract price are blocked.
- The PDF header/footer uses standalone artwork; text extraction no longer leaks old template prices or placeholders.

## 2. Local verification evidence

### Automated checks

- TypeScript: `node node_modules/typescript/bin/tsc --noEmit` — passed.
- Lint: `npm run lint` — passed; `check-names` no violations; architecture boundaries and static runtime import cycles passed (960 files).
- Targeted Grant/print suite: 85 tests passed across 9 files, including all current plan types, one future plan, a 40-month Annex A continuation, Spot Cash eligibility, IMS access, and reversal-blocked reprint.
- Full test suite, sequential on a fresh disposable emulator: all 291 test files in `src/` passed. The first sequential batch reached the 15-minute command limit after 221 files (1,832 tests) with no failures; the remaining test files were run separately and passed (227 tests).
- Earlier parallel-run failures in sales network, customer lists, and pilot API did not reproduce one file at a time.
- Production build: `npm run build` — passed with exit code 0 on Next.js 16.4.5 (Turbopack). The PDF asset loader in `src/server/services/vip-documents.ts` was changed to statically scoped asset folders to remove the whole-project file tracing warning; the focused print/document tests (37 tests) and TypeScript passed again afterward. Running the build without runtime environment variables logs two demo-project configuration errors during static generation but does not fail the build; production build settings must provide the required runtime identity/database configuration.

### Browser and PDF checks

- Localhost headed Chrome: a built-in Administrator had no Grant button and the Grant endpoint returned HTTP 403. Authorized IMS/SMD staff opened the seven-page Gold Spot Cash Grant. Restoring the Clerk's assignment returned HTTP 403 again. Temporary test roles were removed.
- Gold Spot Cash preview showed the saved VIP Number on page 1 and Annex A, ₱10,000 reservation fee, ₱302,000 balance, ₱312,000 total, and saved dates.
- The preview's extracted text contained no old ₱390,000/₱380,000/₱95,000 amounts or `[INSERT DATE]` placeholders.
- Native Chrome download saved `afhomes-grant.pdf`; it matched the preview byte-for-byte and page text on all seven pages.

### Sample previews

Local Preview PDFs generated from the contract-driven tests are in `C:\Users\SSD-ORLANDO\AppData\Local\Temp\opencode\grant-qa\`:

- `grant-scheme-installment-4m-26112300001B1T04S.pdf` — Bronze standard four-month
- `grant-scheme-installment-4m-26112300001S1T04S.pdf` — Silver standard four-month
- `grant-scheme-installment-4m-26112300001G1T04S.pdf` — Gold standard four-month
- `grant-scheme-spot-cash-26112300001G1C01S.pdf` — Gold Spot Cash
- `grant-scheme-move-a-26112300001G1T04S.pdf` — Gold Move A
- `grant-scheme-move-b-26112300001G1T12S.pdf` — Gold Move B
- `grant-scheme-installment-4m-26112300001B1T05N.pdf` — Bronze Non-Standard
- `grant-scheme-installment-6m-26112300001G1T06S.pdf` — future approved six-month plan example
- `grant-scheme-installment-40m-26112300001G1T40S.pdf` — 40-installment continuation example

The confirmed browser preview and downloaded copy are `grant-native-preview.pdf` and `grant-native-download\afhomes-grant.pdf` in the same temp root.

## 3. Open release items

### A. Official Grant wording approval — requires Legal or Document Control sign-off

The owner approved the local wording on 2026-12-15. The official company forms still carry the earlier wording. Sign-off should confirm the dynamic Grant text now used locally:

- Section II refers to Annex A for the payment schedule and states no interest is charged.
- The reservation-fee sentence appears only when a reservation fee exists.
- Centavo amounts are written out in words and figures.
- Section III late-payment conditions apply only to installments with due dates in Annex A; an undated down payment and Spot Cash are excluded from those delay counts.
- Section IV requires complete settlement as officially acknowledged by AFhomes and does not claim payment was received merely because the Grant can print.

### B. Validity-date conflict — Legal clarification required (F7)

The Grant's Section I-B(a) says validity starts on the **Card Claim Date**. `docs/business-rules/06-issuance.md` §4.3 records the owner decision that membership validity starts on the **Membership Activation Date**, while Card Claim Date anchors Stay Points. The business rule itself says the signed Grant template wording has not been changed and Legal should confirm. The dynamic Grant currently keeps the approved template wording, so this must be resolved before release.

### C. Unified Grant document reference — Document Control decision (F6)

The supplied tiers use different footer references (`AFH-CARD-2026-BRONZE v6.8`; Silver and Gold `v1.6`, September 2026). The dynamic template currently keeps per-tier references. Document Control should decide whether one reference/revision is required for the unified template.

### D. Stale business-rule print restriction — update required (F9)

`docs/business-rules/06-issuance.md` §8 step 5 still says official Grant printing is limited to the existing standard four-month Bronze, Silver, and Gold templates. The local implementation now enables all approved configured plans. The official rule and the local implementation need to agree before production release.

### E. Numbering guide alignment — Document Control review

The Phase 5 draft in [numbering-guide.md](numbering-guide.md) proposes updating NUM v6.2 §2 and §6 to match the platform issuance trigger: one VIP Number after sale approval and verification of the full scheduled reservation fee, with signed Reservation Agreement recording kept separate. The official guide is untouched.

### F. Legacy template assets/catalog

The old `grant-bronze.pdf`, `grant-silver.pdf`, and `grant-gold.pdf` assets and their print-template catalog entries remain in the repository for reference and metadata. The dynamic Grant renderer no longer fills them, and the Grant header/footer uses standalone artwork. Decide whether to remove or archive the old Grant catalog entries before release.

## 4. Not verified in this phase

- Physical printing on a printer was not tested.
- Browser flow was exercised end-to-end for Gold Spot Cash only; other plans were verified by PDF/unit/integration tests and sample previews.
- Hosted/restricted production checks were not run.
- Production deployment, production print-access changes, and production data checks were not performed.
- Git staging, commit, push, and release-branch actions were not performed.

## 5. Decision requested

The owner can:

1. **Hold release for approvals (recommended):** keep production unchanged while Legal/Document Control confirms the Grant wording, validity clause, document reference, business-rule update, and numbering-guide draft.
2. **Authorize preparation for release:** approve moving toward a controlled production release after the open approvals and production build checks are completed; deployment still requires a separate explicit command.
3. **Request wording changes:** send any changes to the local Grant wording before release consideration.

Production print access remains unchanged until the owner decides who needs it after release.
