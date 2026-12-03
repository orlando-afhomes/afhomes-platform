# AFHomes Platform — End-to-End QA Test Plan

Owner request (Dos, 2026-12-02): a complete, sequential, end-to-end QA test of the whole system, using fresh sample records and full create, read, update and delete (CRUD) work. Bugs and errors found go to [errors.md](../implementation/02-full-stack/02-staging/qa-records/errors.md).

This document is the plan. The run follows the **unattended loop** in section 3A: one sign-in checkpoint, then every phase in order without asking, logging to [run-log.md](../implementation/02-full-stack/02-staging/qa-records/run-log.md) and [errors.md](../implementation/02-full-stack/02-staging/qa-records/errors.md).

Owner decisions for this run (2026-12-02):
- **Target:** the live staging system at `https://afhomes-platform.vercel.app`, backed by Firebase project `afhomes-staging` (SQL Connect service `afhomes`, `asia-east1`). Sample records are created there and cleaned up afterwards.
- **How:** in the browser, signed in as each role, clicking through every screen, while watching the browser console and the network calls for errors.

Authoritative sources: the business rules in `docs/business-rules/01` to `14` (latest dated owner amendment wins), `docs/implementation/decision-register.md`, and `AGENTS.md`. Where this plan and a rule disagree, the rule wins and the difference is itself logged as a finding.

---

## Contents

1. [Scope](#1-scope)
2. [Environment, access and safety rules](#2-environment-access-and-safety-rules)
3. [How a test is run and recorded](#3-how-a-test-is-run-and-recorded)
4. [QA sample data catalogue](#4-qa-sample-data-catalogue)
5. [Phase 0 — Preflight and baseline](#phase-0--preflight-and-baseline)
6. [Phase 1 — Public website smoke](#phase-1--public-website-smoke)
7. [Phase 2 — Super Administrator settings](#phase-2--super-administrator-settings)
8. [Phase 3 — Organization: departments, roles, staff, accounts](#phase-3--organization-departments-roles-staff-and-accounts)
9. [Phase 4 — Catalog: card levels, products, payment plans, lists](#phase-4--catalog-card-levels-products-payment-plans-lists)
10. [Phase 5 — Commission rates](#phase-5--commission-rates)
11. [Phase 6 — Sales network and accreditation](#phase-6--sales-network-and-accreditation)
12. [Phase 7 — Public OST application](#phase-7--public-ost-application)
13. [Phase 8 — Public seller check (/verify)](#phase-8--public-seller-check-verify)
14. [Phase 9 — Customers](#phase-9--customers)
15. [Phase 10 — Contracts and sales](#phase-10--contracts-and-sales)
16. [Phase 11 — Receipts and payments](#phase-11--receipts-and-payments)
17. [Phase 12 — VIP Number issuance](#phase-12--vip-number-issuance)
18. [Phase 13 — Membership activation and card claim](#phase-13--membership-activation-and-card-claim)
19. [Phase 14 — Stay Points (Welcome Gift)](#phase-14--stay-points-welcome-gift)
20. [Phase 15 — Commissions, payouts and paybacks](#phase-15--commissions-payouts-and-paybacks)
21. [Phase 16 — Leader allowances](#phase-16--leader-allowances)
22. [Phase 17 — Reversals, refunds, holds, cancellations and defaults](#phase-17--reversals-refunds-holds-cancellations-and-defaults)
23. [Phase 18 — Month-end close, monthly check and receipt history](#phase-18--month-end-close-monthly-check-and-receipt-history)
24. [Phase 19 — Property sales (IGP)](#phase-19--property-sales-igp)
25. [Phase 20 — Customer import and export](#phase-20--customer-import-and-export)
26. [Phase 21 — Dashboard and reports](#phase-21--dashboard-and-reports)
27. [Phase 22 — Audit logs](#phase-22--audit-logs)
28. [Phase 23 — Role access matrix](#phase-23--role-access-matrix)
29. [Phase 24 — Retired and disabled features](#phase-24--retired-and-disabled-features)
30. [Phase 25 — Help Center](#phase-25--help-center)
31. [Phase 26 — Cross-cutting quality](#phase-26--cross-cutting-quality)
32. [Phase 27 — Cleanup and restore](#phase-27--cleanup-and-restore)
33. [Appendix A — Expected money figures](#appendix-a--expected-money-figures)
34. [Appendix B — Expected audit events](#appendix-b--expected-audit-events)
35. [Appendix C — Exit criteria and sign-off](#appendix-c--exit-criteria-and-sign-off)

---

## 1. Scope

### 1.1 In scope

Every live screen and every `/api/v1` operation reachable on the deployed system:
- Public website, `/verify`, `/help`, `/privacy`, `/register/ost` and its correction link, `/status/*`, not-found and error pages.
- Sign-in (`/login`, `/login/sales`), sign-out, session expiry, wrong-portal and inactive-account refusals, password reset.
- Admin areas: Dashboard, My Account, Customers, Customer Search, Sales, Payments, Commissions, Membership, Stay Points, Settings, Sales Network, Organization, Reports, Audit Logs.
- The full business chain: seller → customer → contract → receipts → VIP Number → membership → points → commissions → allowances → month close → reports → audit.
- Property sales (IGP) end to end.
- Role-based access for every role and record-level scoping for sellers.
- Robot check (Cloudflare Turnstile) and the public search limit.
- Retired and disabled features: they must stay unreachable or show an honest error state.

### 1.2 Out of scope

- Live Redemption, Services, Promo Points, member QR, restaurant reservations, the Customer Portal, the CMS and in-app ticketing. These are retired or not authorized; Phase 24 only checks that they stay unavailable.
- Load and penetration testing. Phase 26 records only basic response times and obvious security header gaps.
- Firebase password guessing (a known gap, recorded in `decision-register.md`).
- Production (there is no separate production environment yet; the Vercel "Production" address serves staging data).

### 1.3 Time-dependent rules that cannot be fully tested live

Some rules depend on the passage of time: accreditation expiry, 90-day default, overdue days, Points Activation Date, card validity, renewal labels and month boundaries. Live, the clock cannot be moved. The plan tests them in three ways, in this order:
1. **Backdating where the system allows it.** For example, accreditation dates and receipt dates are entered by hand.
2. **Boundary inputs.** Enter a date exactly on a boundary, for example an expiry date of yesterday.
3. **Marked "not testable live".** Anything left is listed in errors.md as a coverage gap (type `GAP`), with the local emulator suite named as where it should be covered.

---

## 2. Environment, access and safety rules

### 2.1 Systems

| Item | Value |
|---|---|
| App | `https://afhomes-platform.vercel.app` (Vercel staging pilot for `full-stack`, backed by the staging database) |
| Database | Firebase `afhomes-staging`, SQL Connect `afhomes`, `asia-east1`, Cloud SQL `afhomes-staging-instance` |
| Receipt files | Supabase private bucket `afhomes-staging-receipts` |
| Robot check | Cloudflare Turnstile widget "AFHomes Platform" (hostnames `afhomes-platform.vercel.app`, `localhost`) |
| Browser | The owner's Google Chrome (Turnstile passes automatically there) |
| Time zone | Asia/Manila for every business date |

Before each run, record the existing staff, departments, business records, closed months, audit history and issued-number reservations. Use the [cleanup closeout](../implementation/02-full-stack/02-staging/qa-records/baseline-cleanup/closeout.md#staging) as the last recorded baseline. That cleanup preserved the owner's draft, ten departments, audit history, issued-number reservations and the closed November 2026 month. If a case needs an empty list or an open month, use isolated QA records or an eligible month and record any blocked case.

### 2.2 Who does what

| Action | Who |
|---|---|
| Clicking through screens, filling forms with sample data, CRUD, reading console and network logs, writing errors.md | Claude, in the owner's Chrome |
| Typing any password, completing a sign-in, receiving reset emails, ticking a Cloudflare box if one ever appears | The owner (Dos). Claude never types passwords. |
| Approving anything outside this plan (for example, deleting records, changing production settings, touching non-QA records) | The owner, asked at the time |

**Role switching:** each role needs its own sign-in. Use one Chrome profile per role, or sign out and sign in again. Phase 3 creates the QA staff and seller accounts; the owner sets each password through the reset email and signs in when a phase needs that role. Each phase header names the role(s) it needs, so sign-ins can be batched.

**QA mailbox:** every QA account uses a mailbox the owner controls, through plus-addressing. For example, `<owner-gmail>+qa-clerk@gmail.com`. The exact base address is entered by the owner at the start of Phase 3 and is never written into this repository.

### 2.3 Safety rules (must hold for the whole run)

1. **Tag everything.** Choose a unique tag for this run and substitute it wherever this plan uses the example `QA1202`. Put the new tag in each test record's name, notes, reason, or reference. Use the exact created records when preparing cleanup.
2. **No real personal data.** Use made-up names, addresses, `example.com`-style emails on customer records, and obviously fake ID numbers. Mobile numbers use the `0917000xxxx` range.
3. **Never touch non-QA records.** Orlando's account, the ten departments and the reference data may be read. They may be edited only where a test needs an edit, and the change is reverted in the same test.
4. **Number reservations are permanent.** Every AA number, Customer ID, VIP Number and IGP Series Number issued during the run is reserved forever in `IssuedNumberReservation`. Phase 27 records the full list. Freeing them needs a separate owner-approved staging-only reset, like the one on 2026-12-02.
5. **Restore what you change.** Settings changed for a test (for example, the public search limit or the IGP threshold) are restored in the same phase, with a reason that names the test.
6. **Stop on data damage.** If any step corrupts or exposes non-QA data, stop the run, record it as `CRITICAL`, and ask the owner.
7. **No money leaves the system.** "Paid" payouts and refunds are only recorded; no real transfer happens. Use references starting `QA1202-`.

### 2.4 Tools watched during every step

- The browser console: any error or failed-hydration message is a finding.
- The network calls to `/api/v1/*`: any 5xx is at least `MAJOR`. Any unexpected 4xx on a valid action is a finding. Record the `correlationId` from the error body.
- The page: loading, empty and error states, toasts, and SweetAlert2 confirmation dialogs.

---

## 3A. The unattended loop (owner decision 2026-12-02)

Dos asked for Phases 1 to 27 to run without waiting for permission. Two things cannot be removed: Claude cannot type passwords, and a session lasts 8 hours. So the run has **one sign-in checkpoint** and then runs on its own.

1. **Phases 0, 1, 2 and S** run in the owner's existing Super Administrator Chrome.
2. **Sign-in checkpoint (after Phase S).** The owner creates one Chrome profile per role, named `QA-ADM`, `QA-HR`, `QA-CLK`, `QA-FIN`, `QA-SVD1`, `QA-SSM1`, `QA-SM1`, `QA-OST1`, `QA-OST2`, `QA-SUSP`, `QA-OSTT` (and optionally `QA-MULTI`, `QA-SA2`), installs the Claude extension in each, sets each password from its QA reset email, and signs in (staff at `/login`, sellers at `/login/sales`). Claude confirms every profile is connected and signed in as the right role, and notes the checkpoint time.
3. **Phases 3 to 26 run unattended.** For each case Claude switches to the profile the case's role needs, runs it, and writes the result to `run-log.md`. Every FAIL is written to `errors.md` immediately. After every phase, `run-log.md` records the last completed phase so the run resumes cleanly if the chat is compacted. A FAIL never stops the run; cases that depend on it become BLOCKED.
4. **Lifecycle tests use throwaway accounts.** Suspending, deactivating and wrong-status sign-in tests use `SUSP` (staff) and `OSTT` (OST seller), never the role accounts, so a role profile's session is never killed mid-run.
5. **Owner spot-check list.** Cases that need a typed password or a human action do not stop the run. They are collected in `run-log.md` for the owner to do in one sitting at the end: P3-16, P3-29, P6-11, P23-09 (sign-in refusals), P25-04 (Help Center ticket with screenshots), and the email-arrival confirmations in P2-09 and PS-03.
6. **The only pauses:** (a) fewer than 30 minutes left of the 8-hour session window, when Claude asks once for a batch re-sign-in; (b) a visible Cloudflare checkbox, which Claude never ticks; (c) CRITICAL data damage or a step that would touch non-QA records; (d) the single deletion approval in Phase 27.

## 3. How a test is run and recorded

### 3.1 Test case format

Each case has:
- **ID:** `P<phase>-<number>`, for example `P9-07`.
- **Role:** who is signed in.
- **Steps:** what to do.
- **Expected:** what must happen, quoting the business rule where it matters.

A case marked **(N)** is a negative test: the action must be refused, with a clear message and no data change.

### 3.2 Results

Each case ends as one of:
- **PASS:** the result matches Expected.
- **FAIL:** a bug. It is logged in errors.md.
- **BLOCKED:** it cannot run because an earlier step failed. Name the blocking case.
- **GAP:** it cannot be tested live (see 1.3).
- **N/A:** the feature is retired, as Expected.

### 3.3 Severity (used in errors.md)

| Severity | Meaning |
|---|---|
| CRITICAL | Data loss or corruption, wrong money, a security or privacy breach, a wrong official number, or the main flow fully blocked |
| MAJOR | A business rule broken, a workflow step that fails or needs a workaround, or a permission that is too loose or too strict |
| MINOR | Wrong text, a layout fault, a missing state, or a confusing message with a clear workaround |
| COSMETIC | Spelling, spacing or alignment only |

### 3.4 Evidence

For each FAIL, record: the case ID, the role, the URL, the exact steps, the expected and actual result, the console error text, the API path, status and `correlationId`, and a screenshot file name if one was taken. Never paste passwords, tokens, cookies or full personal data.

---

## 4. QA sample data catalogue

All names carry `QA1202`. The run creates these in the order of the phases.

### 4.1 Staff accounts (Phase 3)

| Key | Name | Role(s) | Portal | Purpose |
|---|---|---|---|---|
| ADM | QA1202 Admin Ana | Administrator | admin | Approvals, transfers, renewals, month close |
| HR | QA1202 HR Hugo | HR | staff | Office staff management limits |
| CLK | QA1202 Clerk Clara | Clerk | staff | Data entry, never approves |
| FIN | QA1202 Finance Fe | Finance | staff | Receipt approval, activation, payouts |
| SA2 | QA1202 Second Super | Super Administrator | admin | Help review denial, last-Super-Admin rules |
| MULTI | QA1202 Multi Role | Clerk + Finance | staff | Union of roles |

### 4.2 Sales network (Phase 6)

| Key | Name | Designation | Parent | Class | Notes |
|---|---|---|---|---|---|
| SVD1 | QA1202 SVD Victor | SVD | none | IST | Top of branch 1 |
| SSM1 | QA1202 SSM Sara | SSM | SVD1 | IST | |
| SM1 | QA1202 SM Miguel | SM | SSM1 | IST | |
| OST1 | QA1202 OST Olive | OST | SM1 | OST | Closing seller for the Silver sale |
| OST2 | QA1202 OST Oscar | OST | SM1 | OST | Must never see OST1's data |
| SVD2 | QA1202 SVD Vilma | SVD | none | IST | Second branch, transfer target |
| SM2 | QA1202 SM Marco | SM | (SSM under SVD2, created in P6) | IST | Used for transfer and vacancy |
| OSTX | QA1202 OST Applicant | — | — | — | Comes through the public application (Phase 7) |

### 4.3 Customers and deals (Phases 9 to 13)

| Key | Customer | Plan | Scheme | Price | Closing seller | Referrer | Purpose |
|---|---|---|---|---|---|---|---|
| C-B | QA1202 Bronze Buyer | B1 | Spot Cash (C01) | ₱54,000 | SM1 | none | Fastest path to full payment, activation and points |
| C-S | QA1202 Silver Buyer | S1 | 4-Month Installment (T04) | ₱240,000 | OST1 | SSM1 | Main installment path, commissions at 25% and 40% |
| C-G | QA1202 Gold Buyer | G1 | Move B (T12) | ₱390,000 | SVD1 | OST2 | Secondary holder, 40% down payment |
| C-N | QA1202 NonStd Buyer | S1 | Non-Standard, 6 months | ₱200,000 | SM1 | none | Two-step Non-Standard approval |
| C-R | QA1202 Reject Buyer | B1 | Spot Cash | ₱54,000 | OST2 | none | Send back, then reject |
| C-D | QA1202 Draft Only | — | — | — | OST1 | — | Blank seller draft, never submitted |
| C-X | QA1202 Cancel Buyer | B1 | Move A (T04) | ₱54,000 | OST1 | none | Cancellation and clawback |

### 4.4 Property sale (Phase 19)

| Key | Item | Value |
|---|---|---|
| PRJ | IGP project | QA1202 Project, location "QA City" |
| UNIT | IGP unit | QA1202 Lot 1, owner "QA1202 Owner" |
| IGP1 | IGP sale | TCP ₱1,800,000 (band 2), installment 12 months, closing seller SVD1, referrer SSM1 |

---

## Phase 0 — Preflight and baseline

**Role:** Super Administrator (owner's session).

| ID | Steps | Expected |
|---|---|---|
| P0-01 | Open the app. Note the deployment id from Vercel and the git commit it was built from. | Recorded in errors.md header. |
| P0-02 | Record the counts and kept records for Customers, Sales, Payments, Membership, Audit Logs, closed months, issued numbers and Organization. | The starting state is saved with the run per §2.1. Kept records are excluded from QA cleanup. |
| P0-03 | Settings → Public Verify: note the current search limit and reset window. | Both values are recorded as restore targets for Phase 8. |
| P0-04 | Settings → Property Sales threshold and grant tier rules (Sales → Property Sales → Sale Rules): note the current values. | Recorded as restore targets. |
| P0-05 | Commissions → Rates: note the position standard DSC and DRI rates for SVD, SSM, SM and OST, for VIP and IGP. | Recorded; Appendix A is completed from these. |
| P0-06 | Open the browser console and network panel; keep them open for the run. | No errors on the dashboard load. |
| P0-07 | Note today's Manila date and the current open month. | Recorded; month-end tests (Phase 18) depend on it. |

---

## Phase 1 — Public website smoke

**Role:** signed out (use a fresh Chrome profile or a private window for the signed-out cases).

| ID | Steps | Expected |
|---|---|---|
| P1-01 | Open `/`. | Home loads; header, Explore menu, footer; no console errors. |
| P1-02 | Open each page: `/about`, `/blog`, every `/blog/[slug]` linked from the list, `/compliance`, `/contact`, `/faq`, `/offers`, `/vip-privilege`, `/experiences/hotspring-ecofarm-resort`, `/experiences/smart-wellness-hotel`, `/experiences/alm-japanese-restaurant`, `/privacy`, `/help`. | Each loads with its own content; no broken images; no developer text. |
| P1-03 | Click every link in the header, the Explore menu, the mobile menu and the footer Access toggle. | Every link reaches an existing page; none 404s. |
| P1-04 | Open an unknown blog address, an unknown experience address, and an archived QA experience. Then open a published experience. Check each page's HTTP response in the browser's Network tab. | Unknown and archived pages show the standard not-found screen and return HTTP 404. The published experience loads and returns HTTP 200. |
| P1-05 | Open `/status/400`, `/status/401`, `/status/403`, `/status/500`. | The first three show their status page; `/status/500` shows not-found. |
| P1-06 | Open `/admin` signed out. | Redirect to `/login?next=/admin`. |
| P1-07 | `/offers`. | Honest content: no live Promo Points offers (retired 2026-11-26). Title and copy must not promise a retired feature. |
| P1-08 | `/privacy`: read the retention table and the "What we collect" list. | Includes support tickets (1 year after last reply) and the 2026-12-02 public-check wording (hashed device tag and internet address, Cloudflare robot check). Effective date shown. |
| P1-09 | `/help`. | Submit a Ticket opens the Google Form in a new tab; FAQ link works; Privacy link works; the screenshot requirement and sign-in note are shown. |
| P1-10 | `/contact`: check the phone, email and office hours badge. | Matches the support details; the open-status badge follows Manila office hours. |
| P1-11 | Resize to 375 px wide and repeat P1-01 and P1-03 on the mobile menu. | No horizontal scroll; menu usable by keyboard and touch. |
| P1-12 | `/login` and `/login/sales`: load only. | The Turnstile widget renders; "Back to Website" works; the Sales page offers "Register as OST". |

---

## Phase 2 — Super Administrator settings

**Role:** Super Administrator.

| ID | Steps | Expected |
|---|---|---|
| P2-01 | Settings → Public Verify. | Shows the current tries and reset time, the explanation, and the form. |
| P2-02 (N) | Save with no change. | Save is disabled. |
| P2-03 (N) | Enter 0 tries, then 21 tries, then a decimal; try to save. | Refused with "Enter a number of tries from 1 to 20." No change saved. |
| P2-04 (N) | Change the reset time with an empty reason. | Refused with "Enter the reason." |
| P2-05 | Set 20 tries, 24 hours, reason "QA1202 raise for testing". Confirm in the dialog. | Toast "Search limit saved"; the summary line updates; `/verify` hint shows "20 times every 24 hours". |
| P2-06 | Audit Logs: filter by the newest events. | `VERIFY_LIMIT_CHANGED` with the previous value, new value and reason. |
| P2-07 | My Account: open it. | Shows name, email, roles and department; the photo can be changed. |
| P2-08 | My Account: change the profile photo to a small QA image, then back. | Upload works; the image shows in the header; wrong file types are refused. |
| P2-09 | My Account: request a password reset for yourself. | A neutral confirmation; the owner confirms the email arrived. The audit records the request without any link or token. |
| P2-10 | Header: the notifications bell and account menu. | They open and close; Sign out is present. |

---

## Phase S — Provision and sign-in checkpoint

**Role:** Super Administrator (the owner's existing Chrome). Runs after Phase 2 and before Phase 3.

Creates, in one place, every account the unattended loop needs, so the loop never waits on a role switch.

| ID | Steps | Expected |
|---|---|---|
| PS-01 | Create staff ADM, HR, CLK, FIN, SA2, MULTI and the throwaway **SUSP** (§4.1) with QA mailbox addresses (plus-addressing on the owner's mailbox; the base address is entered at run time and never written to the repository). | Each starts **Pending**. |
| PS-02 | Approve each (Pending to Active) and assign roles. SUSP gets the Clerk role. | Active; the audit flags self-approval. |
| PS-03 | Request a password reset for each. | No password is shown or generated; the audit has no link or token. |
| PS-04 | Create and approve sellers SVD1, SSM1, SM1, OST1, OST2, SVD2 (and the throwaway **OSTT**, an OST under SM1) in the Super Administrator profile, with accreditation dates of today. The Clerk-entry check (P6-01) is repeated later with a fresh seller. | AA numbers follow one shared monthly sequence. |
| PS-05 | Request a password reset for each seller account. | Same as PS-03. |
| PS-06 | **Owner checkpoint.** Create the Chrome profiles in section 3A, set passwords, sign in, and confirm. | Claude lists every connected profile and its signed-in role; the checkpoint time is written to `run-log.md`. |

---

## Phase 3 — Organization: departments, roles, staff and accounts

**Roles:** Super Administrator, then HR and Administrator where named. The owner sets passwords for each new account through the reset email.

### 3.A Departments

| ID | Steps | Expected |
|---|---|---|
| P3-01 | Organization → Departments: list. | The ten approved departments. |
| P3-02 | Create "QA1202 Test Dept" with a code. | Created; appears in the list. |
| P3-03 (N) | Create another department with the same code or name. | Refused with a duplicate message. |
| P3-04 | Edit "QA1202 Test Dept": change the name. | Saved; audit event recorded. |
| P3-05 | Archive or delete "QA1202 Test Dept" while it has no staff. | Allowed; departments are archived, never hard-deleted where in use. |

### 3.B Roles (department roles)

| ID | Steps | Expected |
|---|---|---|
| P3-06 | Organization → Roles: create "QA1202 Viewer" in "QA1202 Test Dept" with the Reports module only. | Created. |
| P3-07 (N) | As Administrator later: try to give a role a module the Administrator does not hold. | The item is locked as "Not held" (delegation bound, 2026-11-24). |
| P3-08 | Edit the role's modules, then archive it. | Saved; an archived role grants nothing immediately. |

### 3.C Staff and accounts

| ID | Steps | Expected |
|---|---|---|
| P3-09 | **Done in Phase S.** Organization → Staff: create staff ADM, HR, CLK, FIN, SA2 and MULTI (§4.1) with the QA mailbox addresses, in an approved department. | Each new account starts **Pending**, even when created by the Super Administrator. |
| P3-10 (N) | Try to create a staff member with an email already used. | Refused; the form keeps the entered data. |
| P3-11 (N) | Create one with an invalid email and with a blank required field. | Field errors; nothing saved. |
| P3-12 | Approve each Pending account (Pending → Active). | Active; the audit records the approval and flags "same person entered and approved" where it applies. |
| P3-13 | Use "Return" (review rejection) on MULTI first, then fix and resubmit, then approve. | There is no "Rejected" status; the account goes back to its creator and then on to Active. |
| P3-14 | Assign roles: ADM → Administrator, HR → HR, CLK → Clerk, FIN → Finance, SA2 → Super Administrator, MULTI → Clerk + Finance. | Saved; effective access is the union of roles. |
| P3-15 | Request a password reset for each new account (Staff & Access). | Reset emails go to the QA mailbox; no password is shown or generated. |
| P3-16 | **Owner:** set each password and sign in once with each account, in its own Chrome profile. | Each reaches the admin dashboard with only its own menus. |
| P3-17 (N) | As HR: try to give a staff member the Administrator or Super Administrator role. | Refused. |
| P3-18 (N) | As HR: try to open or manage a seller account. | Not offered, and the API returns 403. |
| P3-19 | As HR: create an office staff member "QA1202 HR Made" and approve it. | HR may approve office-staff accounts only. |
| P3-20 (N) | As Administrator (ADM): try to assign or remove the Super Administrator role. | Refused (01 §3.7). |
| P3-21 (N) | As Super Administrator: try to archive or deactivate yourself while you are the only active Super Administrator, before SA2 exists. Run this before P3-14 if possible; otherwise deactivate SA2 first. | Refused by last-Super-Administrator protection. |
| P3-22 | Suspend **SUSP** (the throwaway staff account), never CLK. In SUSP's open Chrome profile, refresh the page. | The session is invalidated immediately; SUSP is sent to sign in, and sign-in is refused with the "suspended" message (the typed sign-in attempt itself is on the owner spot-check list). |
| P3-23 | Reactivate SUSP. | Active again; existing valid roles restored. |
| P3-24 (N) | As HR: try to reactivate an Administrator account. | Refused. |
| P3-25 | Deactivate "QA1202 HR Made". Then archive it. | Access removed; the record is kept. |
| P3-26 | Staff: open a staff record; upload a staff photo; view it. | Upload and view work. |
| P3-27 | Organization → Staff: search, filter and sort the list. | The QA staff appear and filter correctly. |
| P3-28 | Sign in as MULTI. | The menus show the union of Clerk and Finance. |
| P3-29 (N) | Sign in with an account on the wrong page: CLK at `/login/sales`, or a seller at `/login` with "Admin" chosen. | The portal message ("This account signs in through Staff.", or "Use the sales login at /login/sales."), with no session created. |

---

## Phase 4 — Catalog: card levels, products, payment plans, lists

**Roles:** Super Administrator, Administrator.

| ID | Steps | Expected |
|---|---|---|
| P4-01 | Settings → Card Levels: list. | Bronze, Silver and Gold, plus any historical levels. |
| P4-02 | Create "QA1202 Level" with a colour. Edit it. Deactivate it. | Works; a level in use can only be retired, never deleted. |
| P4-03 (N) | Try to delete a card level that a product uses. | Refused, with the reason. |
| P4-04 | Settings → Products: list. | B1, S1 and G1 active; historical B2, S2, P1 and R1 not active; G2, P2 and R2 reserved. |
| P4-05 | As Administrator: create Draft product "Q9" ("QA1202 Product"). | Saved as Draft. |
| P4-06 (N) | Create product codes "G2" (reserved), "B2" (historical), "QQ" (wrong format) and a duplicate "Q9". | Each is refused. |
| P4-07 (N) | As Administrator: try to approve "Q9". | Refused; only the Super Administrator approves products (`vip-products.approve`). |
| P4-08 | As Super Administrator: approve "Q9" when complete; then delete or retire it. | Approve works. Delete is blocked when the delete-blockers list is not empty; otherwise it is allowed. |
| P4-09 | Settings → Payment Plans: list. | C01 Spot Cash, T04 Move A and 4-Month, T08 and T12 Move B, with the amounts in Appendix A. |
| P4-10 | Create "QA1202 Plan" for Bronze with amounts that add up to the price. | Saved. |
| P4-11 (N) | Create a plan whose amounts do not add up to the tier price, one with a negative or fractional-centavo amount, and one whose scheme code conflicts with its tier code. | Each is refused. |
| P4-12 (N) | Try a Gold ₱780,000 price. | Refused. |
| P4-13 | Sales → Payment Plans (scheme guide): open as Super Administrator, Clerk and a seller. | Read-only guide visible to sellers and the Clerk. |
| P4-14 | Settings → Reference Lists: add "QA1202 Category" to program categories, add a bank "QA1202 Bank", add an outlet "QA1202 Outlet". Edit each. Deactivate each. | Works; inactive values disappear from new forms but stay on records that already use them. |
| P4-15 (N) | Add a duplicate list value. | Refused. |
| P4-16 | Settings → Experiences: create "QA1202 Experience", publish it, check the public page, then archive and restore it. | The public site shows it only while published. |
| P4-17 | Settings → Projects (IGP): skipped here, done in Phase 19. | — |

---

## Phase 5 — Commission rates

**Role:** Administrator; Clerk and a seller for the negatives.

| ID | Steps | Expected |
|---|---|---|
| P5-01 | Commissions → Rates: view position standard rates. | DSC and DRI per position, per product (VIP, IGP). |
| P5-02 | After Phase 6 creates the sellers: open each QA seller's rates. | Each defaults to the position standard. |
| P5-03 | Give SM1 a non-standard VIP DSC rate (for example 1 percentage point above standard), reason "QA1202". | Saved for future sales only; listed in the non-standard rate list; logged. |
| P5-04 | Set OSTX (later) to an approved 0 DRI rate. | 0 is accepted as a real rate (it does not pause issuance). |
| P5-05 (N) | As Clerk or a seller: open Rates. | Tab hidden; API 403. |
| P5-06 | Position rates "apply" action: apply a change to the position, then revert it. | Applies to people on the standard only; non-standard people keep theirs. Restore after. |

---

## Phase 6 — Sales network and accreditation

**Roles:** Clerk enters, Administrator or Super Administrator approves; sellers sign in at `/login/sales`.

### 6.A Create sellers (two-step)

| ID | Steps | Expected |
|---|---|---|
| P6-01 | As Clerk: Sales Network → add accredited seller SVD1, accreditation date entered by hand (use today), class IST. | Saved as Pending: no login, no final AA number yet. |
| P6-02 | As Administrator: approve SVD1. | Active; AA number `AAI` + current `YYMM` + `0001`-style sequence, 11 characters, no dash. |
| P6-03 (N) | As Clerk: try to create SSM1 under SVD1 before SVD1 is approved (repeat with a fresh Pending SVD). | Refused: the upline must be approved first. |
| P6-04 | Create and approve SSM1 (parent SVD1), SM1 (parent SSM1), OST1 and OST2 (parent SM1, class OST), SVD2 (no parent). | AA numbers follow one shared IST/OST monthly sequence, incrementing by 1; OST numbers start `AAO`. |
| P6-05 (N) | Hierarchy negatives: SSM with no parent; SM under an SVD; SVD with a parent; OST as a parent; a member as its own parent; a cycle (SVD1 under SM1). | Each is refused with a clear message. |
| P6-06 (N) | Parent eligibility: pick a Suspended member as parent. | Not offered in eligible parents; the API refuses it. |
| P6-07 | Backdated accreditation: create SM2 with accreditation date one year and fifteen days ago, under an SSM created under SVD2 ("QA1202 SSM Sol"). | AA number uses the accreditation month, not today's month. Expiry = date + 1 year, so SM2 shows **EXPIRED – GRACE**. |
| P6-08 | Create a member with an accreditation date 11 months and 10 days ago. | Label **RENEWAL DUE**. |
| P6-09 | Create a member with an accreditation date 2 years ago. | Label **CLOSED – NOT RENEWED**; nothing is blocked. |
| P6-10 | Owner: set passwords for SVD1, SSM1, SM1, OST1 and OST2 through the reset emails, and sign each in at `/login/sales`. | Each lands on the seller dashboard. |
| P6-11 (N) | Sign a seller in at `/login`. | Refused with "Use the sales login at /login/sales." |

### 6.B Genealogy and visibility

| ID | Steps | Expected |
|---|---|---|
| P6-12 | Sales Network → Team Tree as Super Administrator. | SVD1 → SSM1 → SM1 → OST1, OST2; SVD2 → SSM Sol → SM2. |
| P6-13 | As SVD1: Team Tree and Members. | Sees its own branch only. |
| P6-14 (N) | As OST1: Members and Team Tree. | Sees itself and its upline chain only; never OST2. |
| P6-15 (N) | As OST1: call `/api/v1/members/<OST2 id>`. | 403 or not found. |
| P6-16 | Member detail: history, accreditations, downline tabs. | Correct, with dates in Manila time. |
| P6-17 | Referral lookup: find SM1 by its referral code. | Found; public lookup returns only the safe fields. |

### 6.C Changes to the network

| ID | Steps | Expected |
|---|---|---|
| P6-18 | As Administrator: transfer SM2 (with any OST under it) from SSM Sol to SSM1. | Effective immediately; the whole branch moves with its internal tree; no backdating option. |
| P6-19 (N) | Try to backdate a transfer. | Not possible. |
| P6-20 | Convert OST2 to IST. | Atomic: AA prefix `AAO` → `AAI`, same digits; accreditation date, expiry and history kept. |
| P6-21 (N) | Convert an IST with a downline to OST without reassigning the downline. | Refused until the downline is reassigned. |
| P6-22 | Promote SM2 to SSM, then demote it back to SM (moving its SM branches if any). | Atomic; AA number kept. |
| P6-23 | Mark SM2 as leaving (end date today): vacancy. | The seat is vacant from the day after the end date; downline credit rolls up; no Acting leader option exists. |
| P6-24 | Fill the vacancy with another QA member. | The roll-up ends on the fill date. |
| P6-25 | Suspend **OSTT** (the throwaway OST), never OST2. | No login (session ends); cannot be picked as closing seller for new sales; downline unaffected. |
| P6-26 | Reactivate OSTT. | Works. |

### 6.D Renewal and date correction

| ID | Steps | Expected |
|---|---|---|
| P6-27 | As Administrator: renew SM2 (expired, in grace) with renewal date today. | New AA number for the current month; valid 1 year from today; history moved; old number resolves to the new one. |
| P6-28 (N) | Renew a member whose expiry month has not started (RENEWAL DUE more than one month out). | Refused: renewal is recorded only in the expiry month or later. |
| P6-29 (N) | Renew SM2 twice for the same period. | The second is refused as a duplicate. |
| P6-30 | Correct the accreditation date of a member with no renewal, with a reason. | Expiry recomputed; YYMM updated with collision handling; audit has old date, new date, reason and actor. |
| P6-31 | Correct the accreditation date of SM2 (already renewed). | AA number and expiry unchanged; audit only. |
| P6-32 | Suspend a member with today's effective date. | Sales dated today or later are blocked for that seller; earlier sales are not. |

---

## Phase 7 — Public OST application

**Roles:** signed out, then Administrator.

| ID | Steps | Expected |
|---|---|---|
| P7-01 | `/login/sales` → "Register as OST" → `/register/ost`. Enter SM1's referral code; verify the sponsor; confirm. | Sponsor shown with designation; "Verified eligible sponsor". |
| P7-02 (N) | Enter an unknown referral code, then a suspended sponsor's code. | "Referral code is invalid or currently unavailable." |
| P7-03 | Fill personal and address details (OSTX, QA mailbox email, `0917000xxxx` mobile), with dependent Province → City → Barangay lists and the auto postal code. | Field validation works; dependent lists populate. |
| P7-04 (N) | Bad inputs: mobile `0817…`, 10 digits, letters; bad email; future birth date; missing required fields. | Field errors; cannot continue. |
| P7-05 | Review step: the robot check shows; submit is disabled until it passes; submit. | A neutral reference code; "does not create a seller account or an accreditation number". |
| P7-06 (N) | Replay the submission (double click, or refresh and resubmit). | No duplicate application; the token is single-use. |
| P7-07 | As Administrator: Sales Network → Seller Applications. | OSTX listed with sponsor and details. |
| P7-08 | "Return to fix" with a reason. | The applicant gets a private correction link by email; version history is kept. |
| P7-09 | Open the correction link (signed out); change one field; resubmit. | The correction is saved as a new version. |
| P7-10 (N) | Reuse the same correction link after resubmitting, and open a made-up token. | Refused or shows an expired-link message; no data shown. |
| P7-11 | Approve OSTX: complete the completion fields (gender, civil status, ID type and number, program category, card level, photo name). | The member is created only now, with an `AAO` number; audit event recorded. |
| P7-12 | Submit a second application and reject it with a reason. | Rejected with reason; audited; kept (retention 2 years). |

---

## Phase 8 — Public seller check (/verify)

**Roles:** signed out (a separate Chrome profile so the device cookie is fresh), then Super Administrator.

| ID | Steps | Expected |
|---|---|---|
| P8-01 | `/verify`: read the hint. | "Each device can search 20 times every 24 hours, and every search counts" (the limit raised in P2-05). |
| P8-02 (N) | Search `AAI00000000` (month 00), `AAX26010001`, `AAI2601001`, and an empty box. | "Enter a valid AA number."; nothing counted; no dialog. |
| P8-03 | Search SVD1's AA number: tick the Data Privacy Act acknowledgement; enter visitor name, email and mobile; let the robot check pass; Verify. | Result card: masked name ("Victor S*****"-style: every word but the last full, last keeps its first letter), photo or placeholder, AA number with Copy ID, **Accredited**, **IST**, support and bank details. **No validity date.** |
| P8-04 | Copy ID. | Copies the AA number. |
| P8-05 | Search SM2's **old** AA number (before renewal). | Resolves to the current number, marked as replaced. |
| P8-06 | Search an expired member's number (P6-09). | Status **Expired**; still no validity date. |
| P8-07 | Search OSTT while it is suspended (run this while P6-25 is in effect), a pending member, and `AAI20010001` (unknown). | One general not-found message for all; nothing distinguishes them. |
| P8-08 | Second search within 24 hours. | The contact form is skipped ("already validated for this session"); the robot check still runs. |
| P8-09 (N) | Privacy dialog: try Continue without ticking. | Continue disabled. |
| P8-10 (N) | Contact form: bad email, bad mobile, one-word name. | "Enter a valid name, email and mobile number." |
| P8-11 | As Super Administrator: set the limit to 2 tries, 24 hours, reason "QA1202 limit test". As the visitor: search twice more. | The second search shows the result, then the limit is reached; the third attempt shows "Search limit reached … Try again after <date, time>" in Manila time, and no dialog opens. |
| P8-12 | Reload the page and search again. | Still blocked (server-side, by device cookie). |
| P8-13 | Clear the site cookie and search again. | Allowed again by device, but the IP ceiling (5 × 2 = 10) still applies. Record the count. |
| P8-14 | Hit the API directly: `POST /api/v1/public/accreditation/search` with no token, a fake token, and a valid number. | 422 for a missing token; 400 `robot_check_failed` for a fake token. |
| P8-15 (N) | `GET /api/v1/public/accreditation?number=…` (the old route). | 404. |
| P8-16 | Restore the limit and reset window recorded in P0-03, reason "QA1202 restore". | The hint shows the original settings and the audit log records both changes. |

---

## Phase 9 — Customers

**Roles:** OST1 and SM1 (drafts), Clerk (complete and submit), Administrator (decide).

### 9.A Seller drafts

| ID | Steps | Expected |
|---|---|---|
| P9-01 | As OST1: Customers → New. Save a completely blank draft (C-D). | Saved as Draft; no Customer ID consumed; no placeholder values fabricated. |
| P9-02 | As OST1: start C-S (QA1202 Silver Buyer) with name, contact and S1; save. | Draft saved; OST1 is the closing seller. |
| P9-03 (N) | As OST1: try to submit, approve, or type a Customer ID. | Not offered; the API refuses. |
| P9-04 (N) | As OST2: open C-S. | Not visible (own customers only). |
| P9-05 | As SM1: start C-B and C-N drafts. As SVD1: start C-G. As OST2: start C-R. As OST1: start C-X. | Drafts saved under each seller. |
| P9-06 | As SM1 (upline of OST1): open Customers. | Sees OST1's customers with name, tier, amount, date and status only; no contact details, profile or payment details. |
| P9-07 | Upload a payment slip photo as OST1 for C-S (later, after a contract exists). | Allowed as proof only; it never approves anything. |

### 9.B Clerk completes and submits

| ID | Steps | Expected |
|---|---|---|
| P9-08 | As Clerk: open C-B. Complete every field: suffix, gender, civil status, birth date, address (dependent lists, auto postal code), ID type and fake number, TIN optional, acquisition channel (exactly 8 choices), classification S, VIP plan B1, closing seller SM1, no referrer, both certification boxes (unchecked by default; tick them). | Saves. Certification boxes start unchecked and are never auto-ticked. |
| P9-09 | Upload an ID image (a fake QA image). | Uploaded to private storage; viewable by staff; never shown in audit values, downline views or public pages. |
| P9-10 (N) | Field negatives: VIP plan other than G1, S1, B1; a mobile not matching 09XXXXXXXXX; future birth date; certification unticked at submit; city not in the chosen province. | Each is refused with a field message. |
| P9-11 | Submit C-B with an automatic Customer ID. | ID format `YYYY-NNNN`; unique; not a VIP Number and not in AAI/AAO form. Submitting also submits its contract (Phase 10 prepares the contract first if the form requires it; record the actual order). |
| P9-12 | Submit C-S with a manual Customer ID `2026-9001` (office only). | Accepted. |
| P9-13 (N) | Submit C-N with the manual ID `2026-9001` again. | Rejected as duplicate; the entered data is preserved. |
| P9-14 | C-G: fill the optional secondary holder (Gold only); leave it half-filled, then complete first and last name. | First and last name are required only once the secondary profile is started. |
| P9-15 (N) | Try to add a secondary holder to C-B (Bronze). | Not offered. |
| P9-16 | C-S: the same person as closing seller and referrer? No: closing OST1, referrer SSM1. Contact details auto-fill from the seller directory. | Auto-fill works. |
| P9-17 | C-N: set closing seller and referrer to the same person (SM1), with a dated referral reference. | Accepted only with the reference; the approver must see it. |

### 9.C Decide

| ID | Steps | Expected |
|---|---|---|
| P9-18 | As Administrator: send C-R back to the Clerk with a reason. | Back to the Clerk with the reason shown; nothing deleted. |
| P9-19 | As Clerk: fix and resubmit C-R. As Administrator: reject C-R with a reason. | Rejected; record kept; audited. |
| P9-20 (N) | As Clerk: try to approve any customer. | Not offered; API 403. |
| P9-21 | As Administrator: approve customers when their contract is ready (done through "Approve deal" in Phase 10). | Self-approval, where the same person entered the record, is audited as such. |
| P9-22 | Customer detail page: every section, the edit page, history. | Values match what was entered; masked fields stay masked where required. |
| P9-23 | Customers list: search, filters, sort, paging; "Draft" vs "Submitted" vs "Approved" vs "Rejected" statuses. | Correct counts and filters. |
| P9-24 | Discard the blank draft C-D as OST1 (or Clerk). | Discarded per the rule ("nothing is deleted": check whether it is kept as discarded and say so in the result). |
| P9-25 | Correct an approved customer's address (correction action) with a reason. | Saved as a dated correction; audited. |

---

## Phase 10 — Contracts and sales

**Roles:** Clerk prepares, Administrator approves, Finance confirms Non-Standard step 2.

| ID | Steps | Expected |
|---|---|---|
| P10-01 | As Clerk: prepare the contract for C-B: B1, Spot Cash C01, reservation date today. | Price ₱54,000; schedule: reservation fee ₱10,000 today, balance ₱44,000 due 7 days after reservation. |
| P10-02 | C-S: S1, 4-Month Installment T04, reservation date today. | ₱10,000 + 4 × ₱57,500; due dates = reservation date + N months, clamped to month end (check a 31st if today allows). |
| P10-03 | C-G: G1, Move B T12. | Down payment 40% = ₱156,000 including the reservation fee, undated (not overdue until a date is entered); 12 × ₱19,500. |
| P10-04 | C-X: B1, Move A T04. | ₱10,000 + 4 × ₱11,000 = ₱54,000. |
| P10-05 | C-N: S1, Non-Standard, price ₱200,000, 6 months, written reason and signed-approval reference "QA1202-NS". | Accepted for entry. |
| P10-06 (N) | Non-Standard negatives: 13 months, 0 months, price ₱10,000 (not above the reservation fee), missing reason or reference. | Each is refused. |
| P10-07 | C-N step 1: Administrator approves Non-Standard. | Recorded. |
| P10-08 (N) | C-N step 2 by the same Administrator. | Refused: an Admin who did step 1 cannot confirm step 2. |
| P10-09 | C-N step 2: Finance confirms. | Both steps recorded. |
| P10-10 | Edit C-N's schedule after both approvals. | Both approvals are cleared and must be redone. Redo them. |
| P10-11 | Super Administrator does both Non-Standard steps on a second test contract (or on C-N after a return). | Allowed for the Super Administrator only. |
| P10-12 | Edit due dates while Draft; submit; try again. | Editable only while Draft or Returned. |
| P10-13 | Submit C-S; Administrator returns it for correction with a reason; Clerk fixes and resubmits. | Returned ↔ resubmit works; reason shown; history kept. |
| P10-14 | Signed agreement: record the signed Reservation Agreement (RA) date for C-B, C-S, C-G, C-N and C-X. | Recorded. |
| P10-15 (N) | Approve deal for a contract whose closing seller has no DSC rate (temporarily clear a QA seller's rate, if the system allows; otherwise use a seller created without a rate). | Refused with nothing changed. Restore the rate. |
| P10-16 | Administrator: "Approve deal" for C-B, C-S, C-G, C-N and C-X. | Order of events: `CUSTOMER_APPROVED` → `SALE_APPROVED` → `CONTRACT_RA_RECORDED` → (`VIP_NUMBER_ISSUED` only if already paid enough) → `CONTRACT_FINALIZED` when the rules allow. Customer statuses become Approved. |
| P10-17 | Sales → Sales list and each Sale detail. | Each sale shows customer, tier, price, scheme, sellers, status, and progress toward 25%, 40% and 100%. |
| P10-18 | Sales → Contracts: contract detail; print templates load. | Snapshot values; printable documents render. |
| P10-19 | Change the B1 product name in the catalog (P4), then reopen C-B's contract. | The finalized snapshot does not change. Revert the catalog edit. |
| P10-20 | Payment code action on a draft contract. | Changes the scheme code within the rules; refused after the VIP Number is issued. |
| P10-21 (N) | As a seller: try to prepare or edit a contract. | Not offered; 403. |
| P10-22 | Arrangement action (if offered on the contract): record one, with a reason. | Saved and audited. |

---

## Phase 11 — Receipts and payments

**Roles:** Clerk enters, Finance or Administrator approves, OST1 uploads a slip.

Use the "Payment Status" and "Receipts" tabs under Payments. All receipt references start `QA1202-`.

| ID | Steps | Expected |
|---|---|---|
| P11-01 (N) | Enter a receipt for a contract whose sale is not yet approved (prepare one extra draft contract, or enter before P10-16 on C-X). | Approval is refused until the sale is approved. |
| P11-02 | C-B: Clerk enters ₱10,000 Cash, ref `QA1202-B-001`, date today. | Submitted. |
| P11-03 (N) | Enter another receipt with the same reference `QA1202-B-001` on any contract. | Blocked at entry. |
| P11-04 | Finance approves `QA1202-B-001`. | Verified in one click. Allocation: reservation fee first. |
| P11-05 | C-B: Clerk enters ₱44,000 Bank Transfer, ref `QA1202-B-002`, with an evidence file. Finance approves. | C-B reaches 25%, 40% and 100% at once; stamp dates = the receipt date, not the approval date. |
| P11-06 | C-S: receipts ₱10,000 (`QA1202-S-001`), then ₱50,000 (`QA1202-S-002`). Approve both. | Collected ₱60,000 = 25%: **Closed Deal** stamp. |
| P11-07 | C-S: receipt ₱36,000 (`QA1202-S-003`), dated today, approved. | Collected ₱96,000 = 40%: **Stage 1** stamp. Commission release follows (Phase 15). |
| P11-08 | C-S: Finance returns a new receipt `QA1202-S-004` (₱57,500) with a reason; Clerk fixes the amount and resends. | A new version; the old one is kept; "Resent". |
| P11-09 | Finance rejects `QA1202-S-005` (a deliberate wrong entry) with a reason. | Rejected; its reference stays taken. |
| P11-10 | OST1 uploads a payment slip photo for C-S. | Stored as proof only; it does not create or approve a receipt. |
| P11-11 (N) | OST2 tries to upload a slip for C-S. | Refused. |
| P11-12 | C-G: down payment ₱156,000 across two receipts (`QA1202-G-001` ₱10,000 and `QA1202-G-002` ₱146,000). Approve both. | 40% reached on the down payment; stamps correct. |
| P11-13 | C-N: ₱10,000 + ₱40,000 (`QA1202-N-001`, `-002`). Approve. | ₱50,000 of ₱200,000 = 25%. |
| P11-14 | C-X: ₱10,000 + ₱11,000 (`QA1202-X-001`, `-002`). Approve. | ₱21,000 of ₱54,000 = 38.9% (below 40%). |
| P11-15 | Each payment method: use Cash, Bank Transfer, GCash, Maya, Card and Cheque across the receipts above. | All accepted. |
| P11-16 | Finance self-approves a receipt Finance entered (MULTI enters and approves). | Allowed; the audit shows "same person entered and approved". |
| P11-17 (N) | Clerk tries to approve a receipt. | Not offered; 403. |
| P11-18 | Unmatched receipts: create `QA1202-U-001` with a VIP Number that does not exist; match it to C-G; create `QA1202-U-002` and reject it with a reason. | Match moves it onto the contract; reject is kept with its reason. |
| P11-19 | Overdue: C-B's Spot Cash balance due date passed? (Check whether any due date is already past; if not, mark GAP.) | Overdue counted in whole Manila days, with no penalty or interest. |
| P11-20 | Payment Status tab: filters (overdue, on financial hold, paid), contract detail page, receipts history. | Correct and consistent with the receipts. |
| P11-21 | Payments → Receipts with "show all": paging and search by reference. | Finds each `QA1202-` reference. |
| P11-22 | Double-click "Approve" quickly on one receipt. | One approval only (idempotency key); no duplicate allocation. |

---

## Phase 12 — VIP Number issuance

**Role:** Finance or Administrator, after Phase 11.

| ID | Steps | Expected |
|---|---|---|
| P12-01 | C-B (Spot Cash): after the balance receipt is approved and the RA is on file. | One VIP Number issued, format `YYMMDDNNNNNVTPMMS` (17 characters): Manila issue date; monthly sequence `00001` style; tier B1; P = `C`; MM = `01`; S = `S`. |
| P12-02 | C-S (4-Month): after installment 1 is covered (P11-06/07). | Issued: P = `T`, MM = `04`. |
| P12-03 | C-G (Move B): after the full ₱156,000 down payment. | Issued: G1, `T`, MM `12`. |
| P12-04 | C-N (Non-Standard, 6 months): after its first scheduled payment after the reservation fee is covered. Enter that receipt if P11-13 did not cover it. | Issued with MM `06`; the Non-Standard months lock once issued. |
| P12-05 (N) | C-X with only the reservation fee approved (repeat on a fresh test if needed). | No VIP Number: the reservation fee alone never issues one. |
| P12-06 | Sequence: the issued numbers this month count up by 1 with no gaps or repeats. | Company-wide monthly sequence. |
| P12-07 (N) | Approve another receipt on C-B. | No second VIP Number (idempotent). |
| P12-08 | Link text on the contract and membership: `VIPNUMBER - AANUMBER` of the closing seller. | Never a JA&D number. |
| P12-09 | Commission rates are frozen at issuance: change SM1's VIP DSC rate after C-B is issued. | C-B's commission keeps the old rate. Revert. |
| P12-10 (N) | Clear the referrer's DRI rate (SSM1) and approve a covering receipt on a new deal with SSM1 as referrer. | Issuance pauses until the rate exists. Restore. |

---

## Phase 13 — Membership activation and card claim

**Roles:** Finance, Administrator.

| ID | Steps | Expected |
|---|---|---|
| P13-01 | Membership → To Activate. | Only C-B is listed (finalized and 100% paid). C-S, C-G and C-N are not listed. |
| P13-02 (N) | Try to activate C-S (not fully paid). | Not offered; the API refuses. |
| P13-03 | Activate C-B. | Active membership; receipt approval never auto-activated it. |
| P13-04 | Card claim: record a Card Claim Date for C-B (today). | Validity starts on the claim date: Bronze 7 years. |
| P13-05 | Deemed claim date rule: on a second paid test membership, leave the card unclaimed. | Shows the deemed date = full settlement + 1 year (display check). Mark GAP if not shown. |
| P13-06 | Service action on C-B's membership (card servicing). | Recorded and audited. |
| P13-07 | Customer Search (staff lookup): search "QA", "QA1202 Bronze", C-B's Customer ID, VIP Number and email. | At least 2 characters; partial match; only active, unexpired memberships; up to 6 suggestions; card shows tier, name, VIP Number, Valid Until, and points. |
| P13-08 (N) | As a seller: open Customer Search and call `/api/v1/memberships/lookup`. | Hidden; 403. |
| P13-09 | Memberships tab: filters, membership detail. | Correct status and dates. |

---

## Phase 14 — Stay Points (Welcome Gift)

**Roles:** Clerk enters bills; Finance or Administrator approves; Administrator decides waivers.

| ID | Steps | Expected |
|---|---|---|
| P14-01 | Stay Points → Annual Points for C-B. | Bronze: 5 tranches of 10,000 points (7,000 weekday / 3,000 weekend), minimum spend ₱1,000. PAD = earlier of first points check-in or Card Claim Date + 2 years. |
| P14-02 | Pending Bills: Clerk enters a resort bill for C-B: OR `QA1202-OR-001`, gross ₱1,200 at an AFhomes Direct Operations outlet, dated today. | Submitted. |
| P14-03 (N) | A second bill with the same OR number. | Refused. |
| P14-04 | Finance approves the bill. | Qualifying spend counts the gross, pre-discount amount. The Year-1 period runs from full settlement to the PAD. |
| P14-05 (N) | Bills at a concessionaire outlet, for a membership payment, or for a redemption. | Excluded from qualifying spend. |
| P14-06 | Refund the approved bill. | An unreleased tranche waits; a released tranche is never taken back. |
| P14-07 | Special Cases: a waiver request for C-B, granted with a reason; another refused with a reason. | Audited; a waiver never adds a tranche beyond the tier count. |
| P14-08 | Tranche release on the PAD. | GAP live (PAD is 2 years away); note it. |
| P14-09 (N) | Clerk approves a bill. | Not offered; 403. |
| P14-10 | Venues list loads. | Outlets and venues listed. |

---

## Phase 15 — Commissions, payouts and paybacks

**Roles:** Finance, Administrator; sellers view their own.

| ID | Steps | Expected |
|---|---|---|
| P15-01 | Commissions → Commissions: list. | One DSC per closing seller; one DRI per referrer (C-S: DSC to OST1, DRI to SSM1; C-G: DSC to SVD1, DRI to OST2; C-B and C-X: DSC only; C-N: DSC only, or DSC plus DRI only if the dated referral reference was verified). Amount = TCP × rate (Appendix A). |
| P15-02 | Release: C-B and C-S reached 40% → released 100% this month; C-X (38.9%) not released. | Matches. |
| P15-03 | Approve released commissions (Finance). | Approved; "approved" is not "paid". |
| P15-04 | Payout list: the list for the release month is prepared only after that month closes (Phase 18). Return here after P18-03. | Auto-prepared on month close. |
| P15-05 | Approve the payout list; record payout (initiated) with ref `QA1202-PAY-1`; confirm disbursement. | Paid only after confirmation; one audit event per commission. |
| P15-06 (N) | Try to pay the same commission twice. | Blocked. |
| P15-07 | Void a stuck initiated payout (initiate one, then void it), then re-initiate and confirm. | Works and is audited. |
| P15-08 | Adjust a commission (referrer correction) on C-X before its first approved receipt — use a fresh draft deal if C-X already has receipts. | Free before the first approved receipt; Admin only after; never after a release. |
| P15-09 (N) | Try to change the referrer of C-S after its release. | Refused. |
| P15-10 | Seller views: OST1 sees its own commission; SM1 sees team commissions; OST2 never sees OST1's. | Correct scoping. |
| P15-11 | Addendum: as Administrator record a signed clawback-addendum date (today) for SVD1 (IST). | `COMMISSION_ADDENDUM_RECORDED`. |
| P15-12 (N) | Record a future addendum date. | Refused. |
| P15-13 | Commission Paybacks tab: open (filled in Phase 17). | Lists clawbacks with owed, recovered and written-off amounts. |
| P15-14 (N) | Clerk opens Commissions. | Hidden (current behaviour; an open owner item says the Clerk no longer sees Commissions). |

---

## Phase 16 — Leader allowances

**Role:** Finance or Administrator.

| ID | Steps | Expected |
|---|---|---|
| P16-01 | Commissions → Leader Allowances: assemble the current month. | Rows for IST leaders only (SVD1, SSM1, SM1, SVD2's line); OSTs excluded. |
| P16-02 | Check SM1's figures by hand (Appendix A): KPI = team Closed Deal TCP + assumed credit (VIP 40%); COLLECTION = collections + assumed credit; factor = days in the stretch ÷ days in the month. | Matches. Targets met only when KPI ≥ target × factor and COLLECTION ≥ 40% × target × factor. |
| P16-03 | Withhold BA for one leader for the whole month, with a reason. | Saved; audited. |
| P16-04 | Approve the allowance review. | Approved; paid only after confirmation, like payouts. |
| P16-05 | A leader with an end date or suspension in the month. | No pay after that date. |

---

## Phase 17 — Reversals, refunds, holds, cancellations and defaults

**Roles:** Finance, Administrator.

| ID | Steps | Expected |
|---|---|---|
| P17-01 | Reverse C-S receipt `QA1202-S-003` (₱36,000) with a reason. | Collected falls to ₱60,000 (25%); Stage 1 un-made; the released commission becomes held (unpaid) or a clawback owed (if paid); posts to the open month; reference stays taken. |
| P17-02 (N) | Reverse the same receipt again; reverse more than its amount. | Refused (idempotent, never above the eligible amount). |
| P17-03 | C-B (Active membership): reverse ₱5,000 of `QA1202-B-002` (or refund ₱5,000). | **Financial Hold** set automatically; VIP Number, activation date and validity kept; new benefits blocked. |
| P17-04 | Re-enter and approve a ₱5,000 receipt on C-B. | Hold clears. |
| P17-05 (N) | Refund the reservation fee of C-B. | Refused (non-refundable); an "error reversal" is allowed only as a reversal with a reason. |
| P17-06 | C-X cancellation: Administrator requests cancellation with a reason; Finance confirms. | Cancelled; unpaid commissions held or cancelled; the VIP Number (if any) is CANCELLED, never reused. |
| P17-07 | Same cancellation flow, but the Administrator requests and decides alone on a second test deal. | Allowed for the Administrator and Super Administrator, with the audit flag. |
| P17-08 (N) | Approve deal on a contract with an open cancellation request. | Refused with nothing changed. |
| P17-09 | Clawback: cancel a deal whose commission was already paid (C-S after P15-05, or a dedicated small deal). | A clawback owed by the person paid. If IST with an addendum (SVD1): offset oldest-first from the next payout list, then from BA, PA and PB, capped at zero pay; references `PAYOUT-OFFSET:` / `ALLOWANCE-OFFSET:`; `COMMISSION_CLAWBACK_OFFSET`. For an OST: direct collection. |
| P17-10 | Collect a clawback directly (record collection). | Recovered amount recorded. |
| P17-11 | Write off a clawback with a reason (Administrator only). | Written off; audited. |
| P17-12 (N) | Finance tries to write off. | Refused (Administrator only). |
| P17-13 | Default: the 90-day list. | GAP live (needs 90 days without a receipt); check the list screen loads and the Defaulted action is offered only to Admin and Super Admin. |
| P17-14 | Mark a QA deal Defaulted (if the screen allows it on demand), then approve a new receipt. | Returns to Active; the release is paid again; the owed clawback is written off. |
| P17-15 | Returned cheque: reverse a Cheque receipt as "returned cheque". | Clawback for only the stage it un-made; never written off. |
| P17-16 | Sales reporting effect: the reversal below 25% returns the sale to Pending with a dated adjustment. | Check in Phase 21. |

---

## Phase 18 — Month-end close, monthly check and receipt history

**Role:** Administrator or Super Administrator.

**Warning:** closing the **current** month on staging affects real use. Close only a past month that holds no real data (for example, last month), and only with backdated QA receipts. If that is not possible, mark the cases GAP and continue; do not ask.

| ID | Steps | Expected |
|---|---|---|
| P18-01 | Enter a backdated QA receipt dated last month on C-G (`QA1202-G-003`, ₱19,500). Approve it. | Counts in last month (if open). |
| P18-02 | Payments → Month-End: close last month. | Closed figures frozen; the payout list for last month auto-prepares (not treated as self-preparation). |
| P18-03 | Enter a receipt dated in the closed month (`QA1202-G-004`). Approve. | Counts in the first open month. |
| P18-04 | Reverse a receipt from the closed month. | Posts to the open month; closed figures unchanged. |
| P18-05 (N) | Try to edit or reopen the closed month. | Not possible (or only per the rule; record the behaviour). |
| P18-06 | Payments → Monthly Check (reconciliation): enter workbook totals for the closed month; explain a difference with a reason; sign off. | Saved; the switch decision stays with the Super Administrator. |
| P18-07 | Reconciliation switch screen: view only; do not switch. | Shows the state; any change needs the Super Administrator. |
| P18-08 | Settings → Receipt History (historical import): import a small QA file of 2 receipts (QA references) for a QA contract; reject one batch; sign off another. | Imported receipts show "Approved (imported)" only after sign-off; rejected batch kept with reason. |
| P18-09 (N) | Import a file with a duplicate reference or a bad row. | The bad rows are reported and skipped; nothing partial is approved silently. |

---

## Phase 19 — Property sales (IGP)

**Roles:** Administrator (manage), Clerk (enter), Finance.

| ID | Steps | Expected |
|---|---|---|
| P19-01 | Settings → Projects: create PRJ; add UNIT. Edit both; deactivate and reactivate. | Works. |
| P19-02 (N) | Delete a project with units in use. | Refused. |
| P19-03 | Record JA&D accreditation for SVD1 and SSM1: type JAI from designation, approval date this month, last 4 digits `0901` and `0902`. | Number `JAI` + YYMM of approval + digits; validated. |
| P19-04 (N) | JA&D negatives: wrong YYMM vs the approval date; the same number on another seller; `JAX…`. | Refused. |
| P19-05 | As Clerk: record IGP1: PRJ, UNIT, TCP ₱1,800,000, 12-month installment, reservation-fee date today, closing SVD1, referrer SSM1. | Series Number `A` + YYMMDD + `NNNN` + band `2` + `T` + `12` + `S` (16 characters), sequence separate from VIP numbers. |
| P19-06 (N) | Record an IGP sale without a JA&D number for the referrer. | Refused. |
| P19-07 | TCP band 0: record a test sale above ₱9,000,000. | Band digit `0` (2026-11-22 ruling; not blocked). |
| P19-08 | Correct IGP1's TCP within the same band (₱1,750,000), with a reason. | Allowed as a correction; same Series Number. |
| P19-09 | Change IGP1's unit (or band, or scheme). | Not an edit: the old number becomes **Replaced**, a new number carries "Replaces"; payments move; commission is recalculated. |
| P19-10 | Receipts for IGP1: ₱180,000 (10%) → **Closed Deal**; up to ₱720,000 (40%) → **Stage 1**: 40% of commission released. | Matches Appendix A. |
| P19-11 | Document checklist: record a document status, date and signers. | Recorded only; no document is generated. |
| P19-12 | Formal VIP Grant signed: TCP ₱1.8M → card level **B1** (≥ ₱1M). | `IGP_GRANT_TIER_FROZEN`; no IGP membership or Stay Points created. |
| P19-13 | Sale Rules: change the threshold (for example 10% → 12%) with a reason; restore it. | Applies only to sales recorded after saving; `IGP_THRESHOLD_CHANGED` twice. |
| P19-14 | Grant tier rules: edit with a reason; restore. | `IGP_GRANT_TIER_RULES_CHANGED`. |
| P19-15 | IGP history import: a small QA file. | Imported; its Series Numbers are reserved. |
| P19-16 | Default and cancel an IGP test sale. | Statuses and audit correct; refund amounts entered by hand. |
| P19-17 | Allowance effect: IGP Closed Deal at 10%, assumed credit 20%. | Shows in Phase 16 figures if run after. |

---

## Phase 20 — Customer import and export

**Role:** Administrator (`customers.import`).

| ID | Steps | Expected |
|---|---|---|
| P20-01 | Customers → Export: export the QA customers. | A file downloads with the expected columns; sensitive fields follow the rule. The export is audited. |
| P20-02 | Import a small QA file of 3 new customers ("QA1202 Import 1–3"). | Created as drafts or submitted per the import rule; Customer IDs unique. |
| P20-03 (N) | Import a file with a duplicate Customer ID, a bad mobile and a missing name. | Each bad row is reported; good rows only; no name-only auto-merge. |
| P20-04 | Import history list. | Shows each import with counts. |
| P20-05 (N) | Clerk opens Export. | Hidden; 403. |

---

## Phase 21 — Dashboard and reports

**Roles:** Super Administrator, Finance, SM1 (seller scope), OST1.

| ID | Steps | Expected |
|---|---|---|
| P21-01 | Dashboard as Super Administrator: date presets Today, 7, 28 and 180 days, and a From/To range. | Figures match the QA data (Appendix A). Trends show only on Confirmed Sales Value, Verified Collections and Confirmed Count; "New" with no prior baseline. |
| P21-02 | Reports → Summary, Sales, Customers, Payments Received, Commissions, Membership, Stay Points. | Each loads; each uses its own event date; no double counting; Cancelled and Rejected excluded from Sales. |
| P21-03 | Sales report: C-S after the P17-01 reversal. | Back to Pending with a dated adjustment; the full contract value counted once. |
| P21-04 | Price amendment delta: change a QA price (allowed case) and see the delta in the approval month. | −delta shown in that month. |
| P21-05 | "Referred by me" for SSM1. | A separate list; not added to My Sales totals. |
| P21-06 | Payments Received report as Finance. | Visible (`finance.reports.view`); only approved receipts; "Approved (imported)" visible. |
| P21-07 (N) | Payments Received as a seller. | Hidden. |
| P21-08 | SM1 and OST1 reports. | Scoped by genealogy; OST1 sees only its own. |
| P21-09 | Report export. | File downloads; audited as a report export. |
| P21-10 | Empty states: choose a range with no data. | A clear empty state, not an error. |

---

## Phase 22 — Audit logs

**Roles:** Super Administrator, Administrator; a seller for the negative.

| ID | Steps | Expected |
|---|---|---|
| P22-01 | Audit Logs: filter by actor (each QA account), module, action, date. | Filters work; the actors list includes QA staff. |
| P22-02 | Check every event in Appendix B exists with actor, previous and next state, and reason where required. | All present. |
| P22-03 | Self-approval flag on approvals made by the same person who entered them. | Flagged. |
| P22-04 | Search the audit details for any password, token, cookie, full ID number, TIN or ID image link. | None found. A hit is CRITICAL. |
| P22-05 (N) | A seller opens Audit Logs; calls `/api/v1/audit`. | Hidden; 403. |
| P22-06 | Loading, empty and error states (the audit tab fix in commit 7ed59a4). | Present. |

---

## Phase 23 — Role access matrix

**Roles:** every QA account. For each role, open every admin URL directly and call one read API per area.

| ID | Role | Must see | Must not see (UI hidden and API 403) |
|---|---|---|---|
| P23-01 | Super Administrator | Every area and tab, including Public Verify | — |
| P23-02 | Administrator | Everything except Public Verify, product approval, finance reconcile, protected admin actions | Public Verify tab and `/api/v1/settings/verify-limit` (403); approving products |
| P23-03 | HR | Dashboard, Organization (Departments, Staff) | Customers, Sales, Payments, Commissions, Settings, Audit, Reports, Sales Network |
| P23-04 | Clerk | Customers, Sales, Seller Applications, Stay Points entry, Customer Search | Approvals of any kind, Commissions, Rates, Audit, Reports, Settings |
| P23-05 | Finance | Payments, Commissions, Membership, Stay Points, Reports (incl. Payments Received), Customer Search | Organization, Settings, Sales Network, customer edits |
| P23-06 | SVD, SSM, SM | Own branch: Sales Network, team customers (limited fields), team sales, own and team commissions, reports scoped | Other branches, contact details of downline customers, approvals, Audit |
| P23-07 | OST | Own customers and sales, own commission, upline chain | Other OSTs, team views, Audit, Settings |
| P23-08 | MULTI (Clerk + Finance) | The union | Anything neither role has |
| P23-09 | Suspended or inactive account | Nothing | Sign-in refused with the status message |

For each row, also open the redirect-only old URLs listed in the route inventory (for example `/admin/finance/payments`, `/admin/reports/period-close`) and confirm they land on the right tab, or on the 403 view when the role lacks it.

---

## Phase 24 — Retired and disabled features

| ID | Steps | Expected |
|---|---|---|
| P24-01 | As Super Administrator, Administrator and Finance: open `/admin/redemption`. | Not in the menu. The page shows its normal error state ("This part of the app is not connected…"), with no crash and no fake data. |
| P24-02 | Try `/admin/promos`, `/admin/promos/points`, `/admin/services`. | 404 or not-found; never a working screen. |
| P24-03 | Customer Search: no member QR scan option. | Absent. |
| P24-04 | `/offers` and any public mention of Promo Points or redemption. | No promise of a retired feature. |
| P24-05 | No customer portal route exists (`/portal`, `/customer`). | Not found. |

---

## Phase 25 — Help Center

| ID | Steps | Expected |
|---|---|---|
| P25-01 | `/help` signed out and signed in. | Same page; Submit a Ticket opens the Google Form in a new tab. |
| P25-02 | Account menu for the reviewer (Orlando): **Review Tickets**. | Opens the private Responses tab. |
| P25-03 (N) | SA2, ADM and a seller: no Review Tickets item; `/api/v1/help/review` returns 403 (401 signed out). | Matches. |
| P25-04 | Owner: submit one QA ticket with two screenshots (tagged QA1202); confirm the email alert and the Drive images. Delete it in Phase 27. | Arrives. |

---

## Phase 26 — Cross-cutting quality

| ID | Steps | Expected |
|---|---|---|
| P26-01 | Mobile (375 px) and tablet (768 px): run one full customer → receipt flow. | Usable; no horizontal scroll; dialogs fit; tables scroll inside themselves. |
| P26-02 | Keyboard only: sign in, open a dialog, submit a form, close with Esc. | Visible focus; focus returns to the trigger; labels on every field. |
| P26-03 | Loading, empty and error states on every list visited. | Present; skeletons while loading. |
| P26-04 | Session expiry: sign out in another tab, then act in the first. | Sent to sign in; no partial write. |
| P26-05 | Double submits on every create form. | One record only. |
| P26-06 | Two browsers approve the same receipt at the same time. | One succeeds; the other gets a clear conflict. |
| P26-07 | Date boundaries: a receipt dated the last day of a month at 23:30 Manila. | Counts in that month (no UTC shift). |
| P26-08 | Money display: every amount shows ₱ with two decimals and correct thousands separators; no floating-point artefacts. | Correct. |
| P26-09 | Console: no errors across the run; no hydration warnings. | Any error logged. |
| P26-10 | Response time: note any screen slower than 3 seconds. | Logged as MINOR performance findings. |
| P26-11 | Security headers on the live site (CSP, X-Frame-Options, HSTS). | Record what is missing (known gap). |
| P26-12 | Text quality: no developer notes, mock labels, milestone names or debug controls on any screen. | None. |
| P26-13 | Confirmation pop-ups use the shared SweetAlert2 dialog; toasts use Sonner. | Consistent. |

---

## Phase 27 — Cleanup and restore

**Role:** Super Administrator. P27-01 to P27-04 run automatically. Then the run **stops once** and asks the owner to approve the deletion of the listed QA records, all at once, with a dry run first (owner decision 2026-12-02).

| ID | Steps | Expected |
|---|---|---|
| P27-01 | Confirm the restored settings: Public Verify as in P0-03, IGP threshold and grant rules as in P0-04, rates as in P0-05, and catalog edits reverted. | Restored. |
| P27-02 | List every QA1202 record by type (staff, accounts, departments, roles, members, applications, customers, contracts, sales, receipts, unmatched receipts, VIP Numbers, memberships, bills, commissions, payout lists, clawbacks, allowances, closed months, IGP projects, units and sales, imports, experiences, list values, uploaded files). | A complete list in errors.md §Cleanup. |
| P27-03 | List every number issued: AA, Customer ID, VIP, IGP Series, JA&D. | Recorded; they stay reserved unless the owner approves a staging-only reset. |
| P27-04 | Deactivate and archive all QA staff and seller accounts; revoke their roles. | No QA login works afterwards. |
| P27-05 | **Pause for approval.** Present the full QA list and a dry-run count. After the owner approves, confirm the staging project and service, verify recovery, and match the dry run to the approved record list. Use a reviewed cleanup script in verified batches. See the [earlier staging cleanup result](../implementation/02-full-stack/02-staging/qa-records/baseline-cleanup/04c-result.md) for an example of recorded checks. | Zero QA records remain; Orlando's account and the ten departments are unchanged. |
| P27-06 | Delete the QA Help Center ticket and its Drive images. | Gone. |
| P27-07 | Final check: dashboard figures back to the baseline (or to the kept test set), and Orlando's Super Administrator access unchanged. | Confirmed. |

---

## Appendix A — Expected money figures

Fill the rates from P0-05 before the run. Amounts in pesos.

| Deal | Price (TCP) | 25% Closed Deal | 40% Stage 1 | Scheme detail |
|---|---:|---:|---:|---|
| C-B Bronze Spot Cash | 54,000 | 13,500 | 21,600 | 10,000 + 44,000 (due +7 days) |
| C-S Silver 4-Month | 240,000 | 60,000 | 96,000 | 10,000 + 4 × 57,500 |
| C-G Gold Move B | 390,000 | 97,500 | 156,000 | 156,000 down (incl. 10,000) + 12 × 19,500 |
| C-N Silver Non-Standard | 200,000 | 50,000 | 80,000 | 10,000 + schedule over 6 months (as entered) |
| C-X Bronze Move A | 54,000 | 13,500 | 21,600 | 10,000 + 4 × 11,000 |
| IGP1 | 1,800,000 | 180,000 (10%) | 720,000 | 12 months |

Commission (fill the rate column):

| Deal | DSC person | DSC rate | DSC = TCP × rate | DRI person | DRI rate | DRI = TCP × rate |
|---|---|---:|---:|---|---:|---:|
| C-B | SM1 (non-standard from P5-03) | | | — | | |
| C-S | OST1 | | | SSM1 | | |
| C-G | SVD1 | | | OST2 | | |
| C-N | SM1 | | | (SM1, only with verified reference) | | |
| C-X | OST1 | | | — | | |
| IGP1 | SVD1 (IGP rate) | | 40% at Stage 1, 60% at full | SSM1 (IGP rate) | | |

Leader allowance check (Table A, doc 08):

| Position | BA target | PA target | PB target | BA / PA amount | PB rate |
|---|---:|---:|---:|---:|---:|
| SM | 200,000 | 1,000,000 | 2,000,000 | 15,000 | 1% |
| SSM | 600,000 | 2,000,000 | 4,000,000 | 25,000 | 3% |
| SVD | 1,800,000 | 5,000,000 | 10,000,000 | 50,000 | 2% |

Welcome Gift (doc 09): Bronze 5 × 10,000 (7,000 / 3,000), minimum ₱1,000; Silver 10 × 20,000 (14,000 / 6,000), minimum ₱2,000; Gold 20 × 25,000 (17,500 / 7,500), minimum ₱3,000.

---

## Appendix B — Expected audit events

Tick each when seen in Phase 22.

- Settings: `VERIFY_LIMIT_CHANGED` (×4), `IGP_THRESHOLD_CHANGED` (×2), `IGP_GRANT_TIER_RULES_CHANGED` (×2).
- Session: `session.sign_in`, `session.sign_in_denied` (wrong portal, suspended, robot check), `session.sign_out`.
- Organization: department create, edit and archive; role create, edit and archive; staff create, approve, return, suspend, reactivate, deactivate, archive; role assignment and revocation; password reset requests (no link or token stored).
- Sales network and accreditation: member create and approve; transfer; conversion; promotion and demotion; vacancy and fill; status changes; renewal; date correction; registration approve, return and reject.
- Customers: draft, submit, send back, reject, `CUSTOMER_APPROVED`, correction, import, export.
- Contracts and sales: `SALE_APPROVED`, `CONTRACT_RA_RECORDED`, `VIP_NUMBER_ISSUED`, `CONTRACT_FINALIZED`, return, Non-Standard steps 1 and 2, cancellation request and decision, defaulted.
- Payments: receipt entry, approve, return, resend, reject, reverse, refund, unmatched match and reject, month close, reconciliation entries, history import sign-off and reject.
- Membership and points: activation, card claim, service, bill entry and approval, refund, waiver decisions.
- Commissions: rate changes, approval, payout initiated, confirmed, voided, clawback, `COMMISSION_CLAWBACK_OFFSET`, `COMMISSION_ADDENDUM_RECORDED`, collection, write-off, allowance approval and BA withholding.
- IGP: sale recorded, `IGP_SERIES_REPLACED`, `IGP_SALE_APPROVED`, `IGP_SALE_DEFAULTED`, `IGP_SALE_CANCELLED`, `IGP_SALE_CORRECTED`, `IGP_DOCUMENT_RECORDED`, `IGP_GRANT_TIER_FROZEN`, `IGP_HISTORY_IMPORTED`, `IGP_PAYMENT_MOVED`, `IGP_PROJECT_CREATED`, `IGP_PROJECT_UPDATED`, `IGP_PROJECT_DEACTIVATED`.
- Reports: report export.

---

## Appendix C — Exit criteria and sign-off

The run is complete when:
1. Every case is PASS, FAIL (logged), BLOCKED (with its blocker), GAP or N/A. None is left blank.
2. Every FAIL is in errors.md with severity and evidence.
3. No CRITICAL finding is open without the owner having seen it.
4. Phase 27 is done: settings restored, QA accounts disabled, and the owner has decided on the QA records.
5. errors.md has a summary table: totals by severity and by phase, and the coverage gaps.

Sign-off: the owner (Dos) reviews errors.md and decides which fixes to authorize. Fixes are separate tasks and are not part of this run.
