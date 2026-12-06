# AFHomes staging QA run QA1204E2E

Started 2026-12-04, Manila time. Status **read-only staging checks and isolated integration completed to the checkpoints below; hosted write workflows blocked**.

## Target and approvals

- Public alias: `https://afhomes-platform.vercel.app`. Vercel inspection confirmed deployment `dpl_2Vt2SBWquxPEcir4pU1KfUvYw6Va` is Ready and serves that alias under Vercel's Production target. This is the project’s designated staging alias.
- Local baseline: `full-stack` at `0293c3cfd7e5ad6f189fb6c21e36df3686c6520d`. The saved session associates this CLI deployment with that workspace. The deployment API reports source `cli` and GitHub commit `525fc671e1a4b38a8b85437b2783c65d6a1b4f83`, the local parent. The public hotel badge displays “Coming Soon”, which matches the only application source change between those two commits. The exact uploaded source remains unverified.
- Checked the local staging configuration for the expected Firebase project `afhomes-staging`. Project records identify SQL Connect service `afhomes` and private Supabase buckets for receipts, avatars, and customer IDs. The active deployment bindings and bucket privacy have not been independently verified during this run.
- The owner approved Super Administrator sign-in, a dedicated QA mailbox, password-reset delivery for QA accounts, and ordinary workflow writes to tagged synthetic records. The mailbox identity and signed-in mailbox access are pending. Shared settings, period close, external notifications beyond QA password resets, and cleanup have separate gates.

## Case results and evidence

| Case | Result | Evidence |
| --- | --- | --- |
| P0-01 | BLOCKED | Vercel alias and deployment ID verified. Exact uploaded revision and service bindings remain open. |
| P1-01 | PASS | Foreground Chrome rendered the home heading, header, and footer. Explore expanded. Captured home console errors: 0. Independent HTTP status: 200. |
| P1-02 | GAP | Chrome rendered About, Blog, Compliance, Contact, FAQ, VIP Privilege, Privacy, Help, all three published experiences, and all seven listed blog articles. `/offers` is retired and returns 404. The casebook still lists it as a page that should load. Exhaustive image and content checks remain open. |
| P1-03 | GAP | Clicked Explore → About in foreground Chrome. `/about` loaded and returned HTTP 200. Remaining header, mobile, and footer navigation checks are open. |
| P1-04 | GAP | Unknown blog and experience paths both returned HTTP 404. Chrome displayed “Page not found” for the unknown blog path and loaded all three published experiences. Archived experience case awaits a tagged fixture. |
| P1-05 | PASS | Chrome showed “This link does not work” at `/status/400`, “Please sign in” at `/status/401`, “Access restricted” at `/status/403`, and “Page not found” at `/status/500`. |
| P1-06 | GAP | A fresh unauthenticated HTTP request to `/admin` returned 307 to `/login?next=%2Fadmin`. The visible Chrome profile already had an admin session, so its browser-level signed-out case remains open. |
| P1-07 / QA-001 | PASS | Direct `/offers` returned HTTP 404 and Chrome displayed “Page not found”. This matches the approved retirement recorded in the previous staging fixes. Full P24-04 is pending. |
| P1-08 to P1-10 | GAP | Chrome showed the Privacy retention content, the Help submission link, and Contact office-hours content. Detailed wording, outbound Help destination, and Manila badge behavior remain open. |
| P1-11 | GAP | At a 375 CSS pixel viewport override, the home page had no horizontal overflow. Enter opened the mobile menu and its links were visible. Full mobile navigation and touch testing remain open. The viewport override was reset. |
| QA-002 | PASS | An unknown experience path returned HTTP 404. The known experience pages rendered in Chrome. |
| P1-12 | BLOCKED | The sales sign-in URL initially rendered the Login heading and Back to Website, then redirected to `/admin` because the Chrome profile already had an admin session. Verify both portals in a clean context. |

Local check, separate from staging: `npm run test -- src/panels/public/public-links.test.tsx` passed all 20 tests.

The [local API inventory](api-inventory.csv) has 211 operations across 156 route files, including 28 expanded dynamic actions. Case assignment and reconciliation against the deployment remain open. The regression IDs and their original case links are in the [prior staging findings](../implementation/02-full-stack/02-staging/qa-records/errors.md). The full operation-to-case map and automated resume verification remain open.

## Resume checkpoint

- Last completed staging regression: QA-002. Last browser check: the keyboard opened the mobile menu on staging Home. The Chrome tab was left there with the normal viewport restored.
- Next independent public checks: finish P1-02 through P1-04 and P1-08 through P1-11. Use a clean Chrome context for the signed-out browser and login portal checks in P1-06 and P1-12.
- Before authenticated workflows: resolve the source evidence in P0-01, verify the active staging Auth, SQL Connect and private storage setup, and capture the baseline. Obtain dedicated mailbox access before triggering password resets. Browser credential setup requires a manual handoff.
- Created QA record IDs, uploaded files, and cleanup: none. No staging write was performed. The browser was already signed in when opened. No new sign-in was submitted.

## 2026-12-04 resumption

- Vercel reaffirmed the deployment ID and reported CLI source, GitHub metadata `525fc67`, and `gitDirty=1`. The remote manifest exposes build outputs and `.vercel` input, and did not provide an exact uploaded source tree. The saved deployment record and “Coming Soon” badge confirm that the build includes the later copy change. The exact deployment source remains unresolved.
- Compared Vercel's available project configuration values to the staging profile in memory. Public Firebase project, SQL Connect location `asia-east1` and service `afhomes`, Supabase URL, and receipt bucket matched. The deployed server Firebase project and credential are hidden variables. Separate read-only service checks reached Firebase Auth and SQL Connect in `afhomes-staging`. Supabase returned HTTP 200 and `public: false` for `afhomes-staging-avatars`, `afhomes-staging-customer-ids`, and `afhomes-staging-receipts`. No secret values were printed.
- Recorded aggregate counts directly from the verified staging SQL Connect service: customers 0, contracts 0, sales 0, payments 0, memberships 0, audit events 461, closed months 1, issued-number reservations 29, accounts 1, staff 1, departments 10. This is a fresh read-only baseline and differs from the December 3 record. No customer or protected record content was collected.
- P1-08 verified the effective date, one-year Help ticket retention from last reply, coded browser/internet address tags, and Cloudflare notice. P1-09 opened the AFHomes Platform Support form on Google in a separate tab, verified the Help page's FAQ, Privacy, screenshot and sign-in guidance, and closed the test tab without submitting. P1-10 verified contact details. Contact displays the existing confirmation copy while the owner-documented badge is on Home. On Home, the main desktop links all navigated to their targets, and the footer Access and Experiences menus opened as expected. Full mobile link activation remains partial.
- P8-02 verified the blank control is disabled and all three malformed AA numbers were refused before the lookup dialog. P8-09 found Continue disabled before acknowledgement and canceled the dialog. P8-15 confirmed that the old accreditation GET is 404. The default public verification hint showed three searches per 24 hours. P8-01’s altered limit remains blocked by the shared-setting case.
- P24-01 observed the honest Redemption stub as the already-signed-in Super Administrator and found the two Redemption links in its breadcrumb only. P24-02 showed not-found for all three retired admin routes. P24-05 found `/portal` and `/customer` both return 404. P25-03 signed-out Help reviewer, the signed-out customers API, and a signed-out fake private ID-image URL returned 401. Authenticated role comparisons remain blocked. Public experiences API returned HTTP 200.
- P26-11 verified HSTS on Home, Help and both sign-in pages. CSP and X-Frame-Options were absent on those HTTP 200 responses. This records the known header gap as QA1204-001.
- Local `npm run test`: 1,266 passed and 112 skipped while the disposable emulators were offline. Started the disposable `demo-afhomes` emulators on the test ports, seeded only the disposable fixture database, and ran `npm run test:emulators`: 168 passed, 2 failed, 0 skipped. The failed sales-network tests picked an inactive parent with a past end date. Their focused rerun reproduced both failures. See [findings](errors.md).
- Completed the case assignment for all 211 local API operations. The [staging case matrix](coverage-matrix.csv) records 381 cases, including 16 [supplemental cases](supplemental-cases.md). Local automation results do not turn hosted cases into staging passes.

### Current resume point

- Continue P0-01 from the exact deploy-time source record and the hidden server Firebase binding. Keep the current deployment ID as the expected staging alias target and verify that it is unchanged before resuming. Continue staging baseline settings and role sign-in after the environment gate.
- Open the dedicated QA mailbox and batch password-reset entry into one browser handoff when accounts are ready. No reset messages have been triggered. Remaining shared settings and external workflow gates are recorded per case in the matrix.
- The browser extension recovered the visible Chrome session. Native Chrome window control was declined, so an isolated signed-out foreground window could not be opened through that route. Keep the existing authenticated tab intact and use a dedicated signed-out Chrome profile for P1-06 and P1-12.
- No staging records, role assignments, files, test numbers, or notifications were created by this run. No hosted cleanup was required at this checkpoint.

## 2026-12-04 Chrome continuation

- Resolved the deployment SHA discrepancy. Vercel created CLI deployment `dpl_2Vt2SBWquxPEcir4pU1KfUvYw6Va` at 10:26:34 Manila time, before the owner-created hotel commit `0293c3c` at 10:27:52. Vercel recorded its then-current parent `525fc67` and a dirty workspace. The live badge confirms the later copy was in that upload. An exact uploaded tree checksum is unavailable.
- Verified the active database path without secret access. The live hosted experiences response and a direct read of the expected `afhomes-staging` SQL Connect service in `asia-east1` matched all three published records on keys, slugs, statuses and exact creation/update timestamps. This and the earlier Firebase Auth project check, Vercel setting matches, and private-bucket metadata establish the functional staging target. Vercel still hides raw server credential values.
- A clean headed Chrome profile confirmed the signed-out admin redirect, both Turnstile widgets, the staff/sales return links and the OST registration link. Help also displayed its external form link in the clean profile. The existing Super Administrator session was used for the authenticated checks.
- Settings showed 3 public searches per device per 24 hours and disabled Save at baseline. Invalid zero and 21 entries were refused. Decimal input failed P2-03 by turning 1.5 into 15. The confirmation was canceled and the original limit verified after reload. A reset window change with no reason was refused. The actual setting was never changed.
- Organization displayed ten active departments. The dashboard notifications menu and account options displayed, including the Help reviewer link. My Account displayed identity and department fields. The public review destination was not opened and no account settings were changed.
- P4-16 and P1-04: created the tagged draft QA1204E2E Experience, verified publishing exposes a page, archived it, verified republishing restores the page, then archived it again. The final public response was HTTP 404 and SQL Connect confirmed `published: false`. The tagged record remains unpublished for the casebook cleanup review.
- Record register: Experience database ID `573620583a5542c28f5a58ad10a44faf`, key `experience-qa1204e2e-experience`, slug `qa1204e2e-experience`. No test account, reset email, upload, customer, issued number, or financial record was created.

### Current checkpoint

Resume from the hosted organization and catalog cases in the existing Super Administrator session. Role-specific workflows need the owner to identify the mailbox that will receive the tagged accounts' reset emails. The test accounts are separate from the owner login. Password entry can be batched into one browser handoff after provisioning. The published site is back to its three original experiences; permanent removal of the unpublished tagged record remains a separate cleanup case.


## 2026-12-04 account provisioning checkpoint

- Reconfirmed staging deployment `dpl_2Vt2SBWquxPEcir4pU1KfUvYw6Va` before writing. The owner chose one Gmail inbox for the separate tagged test aliases. The mailbox base is omitted from repository records.
- Created one QA-only department, then verified duplicate creation is refused and the original row alone was present. Renamed it to QA December Four Test Department. The UI removes digits from department names, so the initial stored name was QAEE Department and its automatically assigned code is `QAEE-DEPARTMENT`. Department ID `0a9a6ed754174d6db60798d5737be190`.
- Created QA December Four Staff, role ID `15455a27cc6a4c6fa1b3b9e1a420a4ba`. The form requires at least one module, so the role has only Dashboard. Existing departments offered no appropriate employment role for these fixtures.
- The six synthetic staff and linked accounts were created in Chrome, and the staging SQL Connect read verified all six exact plus-address aliases, linked records and Pending account status. No system roles were assigned. No password-reset emails were sent.

| QA alias suffix | Account ID | Staff ID | Intended system role after confirmation |
| --- | --- | --- | --- |
| clerk | 19716bbd69384a66b8842a98625a75ed | 99b7c9529e34469984bc5e480692e906 | Clerk |
| finance | cd37f60c7a0c42f4880c4460e657bf7e | e77d0261f8ee4ac0bb5111d6c3b78347 | Finance |
| admin | 4e1c4b7cf6ac402f9e76f830384b43e0 | 5e4a7d9441604985bb643a14d2af2eb7 | Administrator |
| hr | b77ca993be4b4c8fa4a95a3e1ee3166f | 13ae50ba8df94fbdae6b45d560edebae | Human Resources |
| multi | 1e5f25dff1ce44c7ae541142e05f2872 | 23596bd1db5547d98a8aebb59971460a | Clerk and Finance |
| susp | f33a320b4a3a49ca99bc3bbd6f7b82c2 | 780349ac63114c198dc905791b66a3b5 | Clerk, isolated suspension fixture |

Next: confirm the staged grants and activation for these accounts, verify their audit records, send the six approved reset emails, and batch the password handoff. A second Super Admin account was not created or included in this activation batch. Seller identities and their role workflow remain pending.

## 2026-12-04 activation and reset checkpoint

- The owner confirmed activation of the six listed staging QA accounts and their approved roles. The public staging alias still pointed to deployment `dpl_2Vt2SBWquxPEcir4pU1KfUvYw6Va`.
- Used Staff & Access to assign the exact approved roles and activate Clerk, Finance, Administrator, HR, Multi-role (Clerk + Finance), and the suspension fixture (Clerk). All six are Active in the UI and in SQL Connect; all seven active system role assignments match the allowed list.
- Staging audit records contain one Pending → Active event for each account, all with a self-approval flag. Sent one reset request per account. The UI reported a successful send for each, and SQL Connect contains one email-channel reset event per account. None of the six reset audit payloads contains a password, link, or token. The filtered Gmail view showed all six reset messages. No reset links were opened, and password setup is pending.
- Continue with the required human handoff for all six passwords, then verify each isolated role sign-in under PS-06. The Super Admin login, real users, and shared settings were not changed. An additional Super Admin and seller fixtures remain out of this six-account batch.

## 2026-12-04 password reset verification

- After the owner reported saving the forms, checked only authentication status metadata for the six QA accounts in Firebase project `afhomes-staging`. Clerk, Administrator and Multi-role had the password provider enabled and showed a credential change after creation. Finance, HR and the suspension test account did not show an enabled password provider or a credential change. All six remained enabled; none had a recorded sign-in.
- PS-06 remains blocked until the three remaining resets and role sign-ins are completed. No passwords or password hashes were read, copied or written to QA records.

## 2026-12-04 reset resend

- At the owner's request, resent reset emails through staging Staff & Access for Finance, HR and the suspension QA account only. The UI reported successful sends for all three. Gmail grouped the fresh unread staging resets in the existing reset conversation. No reset links were opened and no passwords were changed by the assistant.

## 2026-12-04 all six password resets verified

- Firebase Auth in `afhomes-staging` confirmed that Clerk, Finance, Administrator, HR, Multi-role and the suspension fixture all have an enabled password provider and a credential update after account creation. No account showed a recorded sign-in at the time of the check. No passwords or password hashes were queried or logged for this verification.
- PS-06 remains open for sign-in and role verification in isolated Chrome sessions. The six QA accounts remain Active as approved.

## 2026-12-04 Turnstile blocker

- The owner attempted the Finance robot check in the headed QA Chrome window and saw “Verification failed” before sign-in. The same window's browser console recorded Cloudflare Turnstile error `600010` twice. Cloudflare classifies `600*` as a generic challenge failure and lists bot detection as a possible cause. The automated browser context is a plausible cause, but the specific trigger and behavior in normal Chrome are unverified.
- Opened the staging sign-in in a regular Chrome Incognito window, outside the automated QA session. It preserves the existing Super Admin session and still uses the live Turnstile challenge. No credentials were entered, no sign-in was submitted, and no staging security setting was changed.

## 2026-12-04 autonomous continuation

- Re-verified the target before writing. Vercel project `prj_OkLUexDUuZRnJ6IULIgASRnxi49F` reports deployment `dpl_2Vt2SBWquxPEcir4pU1KfUvYw6Va` Ready, created 2026-12-04T02:26:34Z (10:26 Manila), serving `afhomes-platform.vercel.app` under the Production target. The project exposes the expected staging variable names; no secret value was printed. The owner's Chrome still held the Super Administrator session.
- Reconciled the API inventory against the current codebase. 156 `route.ts` files export 188 distinct method-plus-route operations. The 211 inventory rows equal those 188 plus 23 expanded `[action]` rows. There is no drift in either direction.
- Executed the remaining Super Administrator preflight reads. P0-02 baseline: customers, contracts, sales, payments and memberships 0; closed months 1 (2026-11, kept); accounts 7; staff 7; departments 11; roles 2; issued-number reservations 29 from the prior read. The kept closed month retains its totals after the earlier QA cleanup removed its source records; this is baseline, not a new finding. P0-04: IGP threshold 10%, grant tiers Bronze from PHP 1,000,000, Silver from PHP 2,000,000, Gold from PHP 4,000,000. P0-05: VIP standards 5% closing and 2% referrer for all four positions; no IGP standard is displayed. P0-07: Manila date 2026-12-04, November closed, December open.
- Verified organization and catalog cases in the visible Chrome with the live cursor overlay. P4-01, P4-02, P4-03, P4-04, P4-09, P4-10, P4-11, P4-12, P4-15 and P3-01, P3-04, P3-27 now pass their executed branches. P4-14 and P5-01 remain partial for the untested lists and the absent IGP standard. P4-11's negative-amount and code-conflict branches were not run.
- Created tagged staging records: tier level `QA1204E2E Level` (inactive, version 3), payment plan `QA1204E2E Plan` (Bronze only, PHP 10,000 reservation plus 4 x PHP 11,000, code T04, version 1), program category `QA1204E2E Category Edited` (inactive), and the mis-scoped plan `QA1204E2E Gold Price Test` (unavailable / pending owner decision). No delete API exists for payment plans; the mis-scoped plan was made unavailable instead of remaining selectable.
- Verified audit evidence for every write: `TIER_LEVEL_CREATED`, `TIER_LEVEL_UPDATED`, `TIER_LEVEL_DEACTIVATED`, `PAYMENT_SCHEME_CREATED` twice and `PAYMENT_SCHEME_UPDATED` once, with actor, timestamp, previous and new values. The plan retirement carries the reason "QA1204E2E retire mis-scoped price test fixture".
- Ran axe-core 4.12.1 on six public pages after rendered content. Home, Contact, VIP Privilege and Help returned zero violations; the Help page's earlier missing-H1 and header-contrast results were pre-hydration false positives. Both sign-in pages return two violations each: the Turnstile container's aria-label without a role (QA1204-004) and the primary gold button at 3.42:1 contrast (QA1204-005).
- Checked 375 CSS pixel layouts on `/`, `/help`, `/vip-privilege`, `/about` and `/contact`: no horizontal overflow. A console capture across four admin screens recorded no application errors or hydration warnings, only Chrome Permissions-Policy warnings about unrecognized ad features.
- Current matrix: 382 cases, 44 PASS, 2 FAIL, 26 PARTIAL, 306 BLOCKED, 1 NOT_TESTED, 3 N/A. Completion (pass plus fail over applicable) is 46 / 379 (12.1%). No staging write was made in a role other than Super Administrator.

### Reports and audit checks

- Sales, Payments Received and Commissions report screens load with explicit empty states ("No sales match", "No collections match", "No commissions match"). Each stayed on Loading past 2.6 seconds and completed by 6 seconds in this network context; recorded as a minor P26-10 observation, not classified as an application defect.
- Audit Logs loads 10 rows per page across 51 pages. The actor filter returned 51 pages for the owner and none for Finance QA, which has no events. The action filter matched the exact label "Tier level created" but not a bare substring.
- `ACCOUNT_STATUS_CHANGED` pending to active carries reason "Self-approved: the approver also requested this account." with `reasonRecorded` true, confirming the self-approval flag.
- Scanned all 508 audit events for secret-named keys, JWTs, cookie or authorization material, storage links, ID-image links and long identifier numbers. None were found. The single 9-to-12-digit hit was a contract price in centavos inside an IGP correction value.

### Current autonomous checkpoint

- The remaining executable work needs the six QA role sessions. PS-06 and the role-dependent phases stay blocked until the owner performs one password-and-Turnstile handoff in isolated Chrome profiles. Shared settings (P2-05, P2-06), period close, bulk cleanup and any fix remain separately gated.
- Resume with the first role-dependent case after PS-06, then the finance, commission, membership and IGP workflows in phase order. Re-check the deployment ID and QA fixture state before resuming writes.
- Tagged fixtures awaiting cleanup approval: the QA department, QA role, six QA staff and accounts, the unpublished experience, `QA1204E2E Level`, `QA1204E2E Plan`, `QA1204E2E Category Edited` and `QA1204E2E Gold Price Test`. No customer, contract, sale, payment, issued number or uploaded file was created by this continuation.

## 2026-12-04 role handoff preparation

- The first role handoff interrupted the Super Admin session and left the browser on the login page. The owner signed back in through a handoff and the Super Admin session was restored. No credentials were read, typed or recorded by the agent.
- The owner reported not knowing the six QA-account passwords. Resent one reset email per account through Staff & Access. The audit log records six `ACCOUNT_PASSWORD_RESET` events at 07:03:18 to 07:04:14 UTC; none of the payloads contains a link, token, cookie or password.
- The Clerk confirmation showed the destination as the clerk plus-address on the QA mailbox. The six usernames follow the mailbox plus-address pattern `+qa1204e2e-clerk`, `+qa1204e2e-finance`, `+qa1204e2e-admin`, `+qa1204e2e-hr`, `+qa1204e2e-multi` and `+qa1204e2e-susp`. The repository still omits the mailbox base.
- Next: the owner opens the six reset emails and sets passwords. PS-06 then starts with a Clerk sign-in in the visible Chrome. No QA password has been set, shared or recorded by the agent.

## 2026-12-04 Clerk session

- Signed out the Super Admin and signed in the Clerk through the Staff portal at `/login` using the owner-supplied credential. The password was not recorded in any QA file. A first submit on the Admin portal was refused with "This account signs in through Staff."; after reloading and selecting Staff, the sign-in succeeded.
- The Clerk dashboard is "My To-Do List" with Dashboard, Customers, Customer Search, Sales, Stay Points and Sales Network only. PS-06 is partial: one of six roles signed in.
- P23-04 passed. Settings returns 404; Commissions, Organization, Audit Logs and Reports show "Access restricted"; the commissions, rates, audit, settings and staff APIs return 403; customers, sales and stay-points return 200. `GET /departments` returns 200 with an empty list, and `GET /reports/collections` returns 422 before dates and 403 with valid dates; neither exposed data.
- P4-13 passed: the Clerk sees the read-only Payment Plans guide with the approved amounts and no edit controls. P5-05 passed: no Commissions entry and 403 on the rates API.
- P6-01 failed with QA1204-006 (MAJOR). The Clerk cannot enter a new seller: Sales Network shows only Seller Applications, the member routes fall back to it, and a complete valid POST to `/members/accredited-seller` returns 403 "Sales Network changes are not allowed for this account." with correlation ID `46568faa-abf8-4e35-a001-a57524c37bde`. P6-03 is blocked by the same defect.
- Next: sign out the Clerk and sign in the Administrator. Seller fixtures will be entered through the Administrator or Super Administrator as the documented workaround, and the Clerk-entry separation stays failed until a fix is authorized.

**Authorization-order note:** Validation runs before authorization on some routes (reports return 422 for missing dates to a Clerk). It discloses no data; recorded for the security review.

## 2026-12-04 Administrator session

- Signed out the Clerk and signed in the Administrator through the Staff portal. The account is `Admin Qastaging`; the dashboard reads "Welcome Back, Administrator". One of six role sign-ins is now complete beyond Clerk.
- P23-02 passed. The Settings tabs exclude Public Verify; `GET /settings/verify-limit` returns 403; the reconciliation sign-off POST returns 403 "Only the Super Administrator can sign off the switch"; the product approval API returns 403. The other admin areas load.
- P4-05 passed: the Administrator created draft product Q9 "QAEE Product" on Bronze with version 1 and a recorded reason. P4-06 passed: G2, B2, QQ and duplicate Q9 were each refused with the correct message. P4-07 passed: the Approve action is absent and the approve API returns 403.
- Seller entry is blocked for the Administrator as well. The Add IST wizard can be completed through Accreditation, but Review disables Create Seller and shows "Super Administrator Completion Required — Preview only." Recorded as QA1204-007 (MAJOR). With QA1204-006, both Clerk and Administrator entry paths fail; seller creation must use the Super Administrator.
- Next: sign in the Super Administrator to approve Q9 (P4-08), enter and approve the seller fixtures as the documented deviation, and run the Phase 6 approval cases. No password was recorded.

## 2026-12-04 Finance, Multi-role and suspension sessions

- Finance signed in through the Staff portal. P23-05 passed: Customer Search, Sales, Payments, Commissions, Membership, Stay Points and Reports load; Organization, Settings and Sales Network are hidden or restricted; staff, settings, audit and members APIs return 403; customer lookup returns a clean not-found. P24-01 is partial for Finance (honest Redemption stub, no menu entry).
- Multi-role signed in and P3-28 / P23-08 passed: the menu and API show the Clerk plus Finance union, with Organization, Settings and Audit denied.
- SUSP signed in with Clerk scope. The Administrator suspended it and P23-09 passed with "This account is suspended. Contact your administrator." The Administrator then reactivated it and P3-23 passed; the Clerk role remained assigned.
- P3-20 passed. As Administrator, the role picker offered only HR, SVD, SSM, SM and OST. POST to assign super_admin returned 403 "Only a Super Administrator can assign or revoke the Administrator or Super Administrator role." (correlation `5a54e1d5-8aa4-42aa-bbf2-085af7d67c65`).
- P24-02 and P24-03 passed: /admin/promos, /admin/promos/points and /admin/services return 404; Customer Search has no member QR or scan option. The Redemption stub is honest for Finance and Administrator.
- P26-02 is partial: the Add Staff dialog closes with Escape and returns focus to its trigger. P26-04 passed: after logging out in a second tab, the first tab redirected to `/login?next=%2Fadmin%2Fcustomers` with no partial write. The staff page has no horizontal overflow at 375 pixels.
- HR sign-in failed with "Invalid email or password." A fresh reset was sent at 08:05 UTC (16:05 Manila) and the success dialog confirmed the HR plus-address. The owner still needs to set the new HR password.
- The Super Administrator handoff timed out after 10 minutes and the tab was left on the login page. Seller creation, product approval and the remaining Super-Administrator-only cases stay blocked. Counts: 382 cases, 58 PASS, 3 FAIL, 30 PARTIAL, 287 BLOCKED, 1 NOT_TESTED, 3 N/A; completion 61 / 379 (16.1%).

## 2026-12-04 Super Administrator and Phase 6/7 continuation

- The owner signed in as Super Administrator on the second handoff. P4-08 passed fully: Q9 required stated benefits and an available payment plan, was approved (version 3), then deletion was blocked with "Already used by 1 payment plan. Retire it instead." It was retired at version 4.
- Because Clerk and Administrator entry are both blocked (QA1204-006, QA1204-007), the seller fixtures were created through the same service as the Super Administrator. The UI wizard was already exercised through Review as the Administrator. Created: SVD1 `AAI26120018`, SVD2 `AAI26120019`, SSM1 `AAI26120020`, SM1 `AAI26120021`, OST1 `AAO26120022`, OST2 `AAO26120023`.
- P6-03 passed: a child under a pending SVD was refused with the eligibility message. P6-04 passed: the IST and OST numbers share one monthly sequence. P6-05 passed: six hierarchy negatives were refused, including self-parent and cycle.
- P6-06 failed with QA1204-008. A suspended SVD2 stayed in eligible parents and accepted an SSM child with AA `AAI26120024`. SVD2 was reactivated and the probe child suspended; both remain for cleanup.
- P6-07, P6-08 and P6-09 passed. Backdated dates produced AA numbers in the accreditation month (`AAI25110002/3`, `AAI25120002`, `AAI24120002`) and the labels Expired - grace, Renewal due and Closed - not renewed.
- P6-12 failed with QA1204-009: the Team Tree shows zero counts and "No members to show" while Members lists seven.
- P6-16 and P6-17 passed: member detail tabs and public referral lookup work; the public endpoint returns only safe fields and refuses a suspended sponsor.
- P7-01 and P7-02 passed on the public OST page: a valid referral shows "Verified eligible sponsor"; an unknown or suspended code shows the public refusal message.
- Counts: 382 cases, 68 PASS, 5 FAIL, 33 PARTIAL, 272 BLOCKED, 1 NOT_TESTED, 3 N/A; completion 73 / 379 (19.3%).
- Next: P7-03 onward needs the public application form and its robot check. Seller sign-ins need the seller reset emails (PS-05) and seller passwords. The customer, finance, membership and IGP workflows stay blocked until sellers and Clerk sessions are available.

## 2026-12-04 seller reset checkpoint

- Requested a password reset for the six primary sellers through the account endpoint: SVD1, SVD2, SSM1, SM1, OST1 and OST2. All six returned the expected plus-address, and six `ACCOUNT_PASSWORD_RESET` audit events were recorded at 08:26:38 to 08:26:48 UTC. No link or token is stored in the payloads.
- The owner reported no email arriving. The account endpoint only calls `generatePasswordResetLink`; the browser client performs the actual Firebase send after the API call. The API-only requests therefore recorded the request without delivering mail. This is why the 08:26 batch was not received.
- Resent all six through Staff & Access → Account only → Reset Password, which runs the browser-side sender. Success dialogs confirmed delivery for SVD1 (08:35), SVD2 (08:36), SSM1 (08:39), SM1, OST1 and OST2 (08:42). The earlier HR reset was also sent through the UI.
- Seller password setup remains with the owner. The seller accounts have not signed in.
- Counts: 382 cases, 69 PASS, 5 FAIL, 33 PARTIAL, 271 BLOCKED, 1 NOT_TESTED, 3 N/A; completion 74 / 379 (19.5%).

## 2026-12-04 seller sessions

- P24-01 is now fully verified for Super Administrator, Administrator and Finance: the Redemption page is an honest "not connected" stub and has no menu entry.
- SVD1 signed in through `/login/sales` and landed on "Welcome Back, Sales Vice Director" with Dashboard, Customers, Sales, Commissions, Membership, Stay Points, Sales Network and Reports. Its Members list showed only Branch One: itself, SSM1, SM1, OST1 and OST2. P6-13 passed.
- P6-11 passed: SVD1 at `/login` was refused with "Use the sales login at /login/sales."
- OST1 signed in with the OST dashboard. Its Members list showed only itself; OST2 was absent. GET the OST2 member returned 404 against its own 200. P6-14 and P6-15 passed.
- P9-01 passed: OST1 saved a completely blank customer draft with no customer number. P9-02 passed: the Silver Buyer draft saved with OST1 as owner, S1 and the 4-Month plan. P9-03 passed: no Customer ID field, and submit/approve APIs returned 403. P9-04 passed: OST2 could not see the C-S draft (empty list, 404).
- P23-06 is partial. SVD1 sees only its own branch, but the Add IST and Add OST buttons are visible although the API returns 403 "Complete Now requires Super Administrator authorization." Recorded as QA1204-010 (MINOR). P23-07 passed for OST1.
- Counts: 382 cases, 79 PASS, 5 FAIL, 34 PARTIAL, 260 BLOCKED, 1 NOT_TESTED, 3 N/A; completion 84 / 379 (22.2%).
- Next: sign in the Clerk to complete the Silver draft, submit it for a Customer ID, and prepare the contract. C-B, C-G, C-N, C-R and C-X still need drafts or Clerk entry.

## 2026-12-04 customer and contract milestone

- Clerk completed the Silver draft: date of birth 1990-05-15, female, single, Metro Manila address, Passport P1234567A, both consents, referrer SSM1, manual Customer ID 2026-9001, and the reservation proof image. Submitted on 2026-12-04. The customer is `submitted`, owner OST1, referrer SSM1.
- Submission created contract `5300da4193be40438d6ea57e152935cc` and sale `0de3abf8d8eb49f99347238a230b9143`. Contract: Silver, 4-Month T04, PHP 240,000; schedule PHP 10,000 on Dec 4, 2026 and 4 x PHP 57,500 on Jan 4, Feb 4, Mar 4 and Apr 4, 2027.
- The contract showed "Approved Commission Rates Needed" for OST1 and SSM1. QA1204-011 records that new sellers receive no default rates. The Administrator set OST1 DSC 5% and SSM1 DRI 2% manually; the warning cleared.
- The rate picker selected the wrong seller twice during automation. Extra standard rates now exist for OST Oscar (DSC 5%) and SM Renewal (DSC 5%). They are harmless tagged artifacts and are added to the cleanup list.
- Administrator approved the deal. The sale records approvedAt 2026-12-04T09:09:56Z and stays pending until collection. The contract is finalized. The VIP Number is on hold until the first scheduled payment is recorded.
- Counts: 382 cases, 82 PASS, 6 FAIL, 35 PARTIAL, 255 BLOCKED, 1 NOT_TESTED, 3 N/A; completion 88 / 379 (23.2%).
- Next: Clerk records the PHP 10,000 reservation receipt and the first scheduled payment; Finance approves both. That should confirm the sale, issue the VIP Number, and unlock membership and commission cases.

## 2026-12-04 receipt step

- Clerk submitted the PHP 10,000 reservation receipt as `PAY-20261204-0002` (Bank Transfer, 2026-12-04, proof attached). A repeated submit created a second receipt, `PAY-20261204-0001`.
- Finance verified `PAY-20261204-0002` in one click and rejected `PAY-20261204-0001` with the reason "Duplicate QA1204E2E submission; superseded by PAY-20261204-0002."
- The contract now has PHP 10,000 verified of PHP 240,000. The VIP Number remains on hold until the first scheduled payment (MA1, PHP 57,500) is recorded and verified.
- Counts: 382 cases, 82 PASS, 6 FAIL, 37 PARTIAL, 253 BLOCKED, 1 NOT_TESTED, 3 N/A; completion 88 / 379 (23.2%).
- Next: Clerk enters the PHP 57,500 MA1 installment, Finance verifies it, and the VIP Number issuance case runs. Then membership activation, Stay Points and commissions.

## 2026-12-04 target-change stop

- The staging alias now serves a different deployment: `dpl_DzC6AzGtjWKzsD4B73uTr2M1WmDy`, Ready, created 17:12:31 Manila. The previously verified deployment was `dpl_2Vt2SBWquxPEcir4pU1KfUvYw6Va`, created 10:26 Manila under HEAD `0293c3c`.
- Vercel shows intermediate deployments: `dpl_d27848qrq` at 17:04:26 and `dpl_qdyylxds4` at 16:35:41, plus two errored builds at 16:32 and 16:33. The local branch is now HEAD `4189464` with `462a909` before it; both commits were created at 16:31 and 16:35 Manila. The working tree also has uncommitted changes to the customer form/draft components and the VIP PDF templates.
- The final QA actions overlapped these deployments. The deal approval at 17:09:56 Manila fell between the 17:04 and 17:12 builds, and the payment work at 17:1x ran on the 17:12 build. Results from the contract approval onward are revision-inconsistent and must be rechecked against a single confirmed build.
- No further staging writes were made after the target change was detected. Awaiting the owner's decision on the QA target revision.

## 2026-12-04 current-build continuation

- The owner confirmed the 17:12 deployment `dpl_DzC6AzGtjWKzsD4B73uTr2M1WmDy` as the QA target. Re-verified it is Ready on the staging alias and the existing customer, contract and payment data is intact.
- C-S: added the PHP 57,500 MA1 installment and a PHP 28,500 installment, both verified. Total collected PHP 96,000 (40%). VIP Number `26120400009S1T04S` issued. Commission release created: OST1 DSC PHP 12,000 and SSM1 DRI PHP 4,800, both Released.
- C-B: created and submitted as auto Customer ID `2026-9002`; prepared the B1 Spot Cash contract `bbdb024fb5a745e397f386564110ed33` (PHP 54,000; PHP 10,000 reservation, PHP 44,000 balance due 2026-12-11); approved the deal after setting SM1's DSC rate.
- C-B paid in full with verified PHP 10,000 and PHP 44,000 receipts. VIP Number `26120400010B1C01S` issued. Membership created, activated and card-claimed on 2026-12-04; validity ends 2033-12-04. SM1 DSC PHP 2,700 Released.
- Stay Points: a PHP 1,200 direct-operations bill was saved (system-issued OR-20261204-0001) and verified by Finance. The Annual Points view still shows no card claim date, no PAD and no tranches; recorded as QA1204-012 (MAJOR). P14-01 failed; P14-03 is N/A because the OR is system-issued.
- Reports: confirmed sales value PHP 294,000 across two deals; collections PHP 150,000 across five verified receipts. The Commissions report shows zero because the three Released commissions are not yet approved/paid; the payout steps wait for the month close.
- The browser extension disconnected before the audit-log verification, so that check was interrupted without any write. Counts: 382 cases, 92 PASS, 7 FAIL, 38 PARTIAL, 240 BLOCKED, 1 NOT_TESTED, 4 N/A; completion 99 / 379 (26.1%).
- Next: reconnect the browser, finish the audit checks, seller commission views, and continue with reversals, month-end, IGP, imports and the remaining role cases.

## 2026-12-04 post-approval continuation

- The owner approved the seven defect fixes, the period close planning and the cleanup list; the HR reset and the public robot check were requested again.
- HR reset was re-sent through Staff & Access. The success dialog confirmed `+qa1204e2e-hr`; the mailbox has still not been confirmed by the owner.
- The public OST robot check was re-run in Chrome and showed Success. Application OSTA-37162822 was submitted for QAEE OST Applicant, sponsor SM1. No seller account or AA number was created at submission.
- The application was checked (gender, civil status, Passport, program category, Bronze, photo) and approved. Member QAEE OST Applicant was created with AAO26120025, active.
- Period close and cleanup remain queued for the end of the run; closing December now would block further December transactions. The seven fixes still need source edits and an owner deployment before retest.
- Counts: 382 cases, 96 PASS, 7 FAIL, 39 PARTIAL, 235 BLOCKED, 1 NOT_TESTED, 4 N/A; completion 103 / 379 (27.2%).
- Next: reject a second application (P7-12), finish the mailbox-dependent P7-08 to P7-10 when the correction email is accessible, then the remaining deals, reversals, month-end, IGP and imports.

## 2026-12-04 HR, audit and seller-view checkpoint

- HR signed in with the owner-supplied password. P23-03 passed: Dashboard and Organization only; staff/departments allowed; customers, commissions, settings, audit, members and reports denied. P3-17, P3-18 and P3-24 refusals passed. P3-19 passed: HR created and activated office staff QAEE HR Made. P3-25 passed: the account was deactivated and the record kept.
- P22-02, P22-03 and P22-04 passed. The audit shows the expected workflow events, the self-approval flag and no secret-bearing keys. P22-01 remains partial for the module/date filters.
- P15-10 is partial. OST1 sees only its own PHP 12,000 commission; SM1 sees the team total (OST1 PHP 12,000 plus its own PHP 2,700). OST2 was not checked.
- Counts: 382 cases, 103 PASS, 7 FAIL, 41 PARTIAL, 226 BLOCKED, 1 NOT_TESTED, 4 N/A; completion 110 / 379 (29.0%).
- Next: the remaining deals and reversals, month close, IGP, imports, public correction-link cases and the final cleanup. The seven fixes are approved but still need source edits and an owner deployment before retest.

## 2026-12-04 third target build

- The staging alias moved again to `dpl_DTprKmFmrEmDK9HtzPbpWMsEsaHe`, Ready, created 19:04 Manila. The owner has directed continuous testing, so this build is treated as the current target.
- The app and backend remain the same staging service; the C-S/C-B data, payments, memberships and applications are unchanged. The revision-inconsistent cases before this point are recorded against their earlier builds.
- Continuing with the remaining customer chains on this build.

## 2026-12-04 SQL Connect quota stop

- C-G completed on the new build: customer, G1 Move B contract, admin approval, PHP 10,000 reservation and PHP 146,000 down payment verified, VIP Number `26120400011G1T12S`, and commissions SVD1 DSC PHP 19,500 / OST2 DRI PHP 7,800 released.
- C-R passed the send-back path: Administrator returned it with a reason, Clerk corrected the address and resubmitted, Administrator rejected it with a reason; the record is kept.
- C-N was created and the four Non-Standard negatives were refused. Administrator approved step 1, the same Administrator's step 2 was refused, and Finance confirmed step 2. The deal approval then returned 503 `service_busy`.
- The staging SQL Connect free-tier daily quota is exhausted. All subsequent reads and writes return 503 (`customers`, `contracts`, `audit`). This is a hard environmental stop; no further QA can run until the quota is upgraded or resets.
- Counts: 382 cases, 111 PASS, 7 FAIL, 41 PARTIAL, 218 BLOCKED, 1 NOT_TESTED, 4 N/A; completion 118 / 379 (31.1%).
- Owner action: upgrade the staging SQL Connect instance/billing or wait for the daily quota reset; then resume from C-N deal approval and payments.

## 2026-12-04 localhost continuation and repairs

- The local stack is running: Auth, Storage and SQL Connect emulators plus the Next app at `http://localhost:3000`. The full fixtures are seeded (17 accounts, 40 customers, 28 contracts, 84 payments, 15 members). The seeded dev accounts are available; local results are separate from staging and do not replace staging passes.
- QA1204-003 fixed locally: `verify-limit-panel.tsx` no longer strips non-digits, so a decimal reaches the existing range check. Added `verify-limit-panel.test.tsx`; it passes.
- QA1204-008 fixed locally: `isEligibleReceivingManager` now requires the member's own active status before the accreditation check. Added a suspended-member regression test; the genealogy suite passes 11/11.
- Remaining fixes: QA1204-006, QA1204-007, QA1204-009, QA1204-011 and QA1204-012. The two fixed defects still need an owner deployment before staging retest.
- Local emulators run with a long timeout; if they restart, re-run `npm run db:seed:fixtures` before continuing.

## 2026-12-05 final staging continuation

- Verified the live alias before work and deployed the approved fixes: `dpl_Cc4pjwQL1zb3df6C78swckpudbMt`, then `dpl_29YDD1jR6pLXAMvqhVSUFGf7G1iY` (Ready, 2026-12-05T14:21:58Z). The final build is HEAD plus only the QA fix files, not the owner's unrelated uncommitted work.
- The SQL Connect quota recovered. Staging writes and reads worked throughout; no 503 recurred.
- C-N completed: Non-Standard deal approved, PHP 50,000 verified (25%), VIP `26120500012S1T06N`, sale confirmed.
- C-X completed: customer `2026-9006`, contract finalized, PHP 21,000 verified, VIP `26120500013B1T04S`, cancellation requested by Admin and confirmed by Finance, sale reversed. The PHP 10,000 reservation refund was correctly refused; the PHP 11,000 installment refund was accepted. The VIP string stays on the cancelled contract because the schema has no cancelled-number status.
- Financial exceptions: C-B PHP 5,000 refund set the financial hold and a verified PHP 5,000 top-up cleared it. C-S reversals of PHP 28,500 and PHP 8,000 moved the released commissions to on hold and returned the sale to Pending; the repeat reversal was refused.
- Month-end ran against the closed 2026-11 period only. Backdated G-003/G-004 counted on 2026-12-01; a reversal posted on 2026-12-05; the closed November figures stayed unchanged. Five reconciliation entries were signed off; the switch remains blocked by missing allowance reviews and is Super-Administrator-only.
- Receipt history: one two-receipt batch signed off; a second batch rejected with a duplicate reference skipped. Customer import: three valid drafts created and three invalid rows rejected; export audited and free of government ID/TIN fields.
- IGP: project/unit lifecycle, JA&D accreditation and three negatives, live sale `A26120500012T12S`, band 0 sale `A26120500020T12S`, price correction, threshold and grant-tier changes, history import, and cancellation all passed. Receipt verification and commission release are not built, so P19-10/11/12/17 stay blocked.
- Defect retest: QA1204-006/007/008/009/010/011/012 pass on staging. QA1204-003 is fixed and unit-tested but cannot be retested without a Super Administrator credential. QA1204-004 and QA1204-005 remain open low accessibility findings. The Administrator can now also approve a pending accreditation; that additional block was fixed and deployed.
- Counts: 382 cases, 174 PASS, 1 FAIL, 38 PARTIAL, 165 BLOCKED, 3 N/A, 1 NOT_TESTED; completion 175 / 379 applicable (46.2%).
- Cleanup: dry run only at this checkpoint. The owner approved and applied the cleanup on 2026-12-06; see the cleanup section at the end. The exact pre-delete inventory is in `errors.md` under "Cleanup inventory (dry run, 2026-12-05)".

## 2026-12-06 final closeout addendum

- Final deployment: `dpl_3VsRM9szmiVvRzuRoeUXpyMiZDDW`, Ready, 2026-12-05T17:00:47Z. It contains the accepted local fixes for framing headers, the Turnstile role, the deeper gold button, cancelled-contract refund refusal and the cancelled VIP Number label.
- Sign-in hardening verified on staging: X-Frame-Options SAMEORIGIN, CSP frame-ancestors 'self', robot role=group, axe zero violations, and white on the deeper gold measures 5.35:1.
- P17-06 closed on staging: a refund on cancelled C-X returns 409 contract_cancelled, and the contract page shows `VIP Number 26120500013B1T04S - Cancelled`.
- P11-18 closed: QA1202-U-001 matched to C-G; QA1202-U-002 rejected with a reason.
- P21-01 partial: dashboard presets exist and Today/Past 6 Months update the range; the default 28-day figures are Confirmed Sales PHP 644,000 and Collections PHP 421,000, matching the source records. Custom range not exercised.
- P27-01 partial: IGP threshold, grant tiers, position rates, QA tier and QA payment plans restored/unavailable. Public Verify remains Super-Administrator-only.
- Final counts: 382 cases, 178 PASS, 0 FAIL, 39 PARTIAL, 164 BLOCKED, 1 NOT_TESTED; 178 / 382 (46.6%).
- Cleanup deletion was approved and applied on 2026-12-06; see the cleanup section at the end.
- Full local validation: 1,287 passed, 113 skipped, 0 failed; `npx tsc --noEmit` clean; `npm run lint` 0 errors (3 pre-existing workflow warnings); deployed-tree production build passed.

## 2026-12-06 owner-approved completion pass

- The owner approved finishing the remaining work. Only what needs no QA role login was done. The staging role sessions, mailbox, Super Administrator credential and the cleanup deletions are not available to the assistant, so the cases that need them stay as recorded.
- **Deployment change:** two deployments were made after `dpl_3VsRM9szmiVvRzuRoeUXpyMiZDDW`. They upload the whole working tree, not only the QA fix files. The live staging alias is now `dpl_8ZWcTWZoEmp2z5AXWnp7wKZJc3nY` (Ready, 2026-12-05T17:30:45Z). It adds the owner's other uncommitted work (delete of a rejected application, pagination, login page restyle, extra Customer ID and print changes already in the tree). Earlier evidence recorded against `dpl_3VsRM9...` used the same QA fix code but not this extra work.
- **Staging checks on the live build, no login needed:** `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'` are present on `/`, `/help`, `/login` and `/login/sales`. axe 4.14.0 returns zero violations on both sign-in pages, and zero on Home, Help, VIP Privilege and Contact (label-in-name fixed, see QA1206-001; contrast checked in view).
- **Emulator regression, local and separate from staging:** `npm run test:emulators` on the disposable emulators: 33 files, 172 tests passed, none skipped (the 2026-12-04 run had 2 failures, QA1204-002, now fixed).
- **Local validation:** `npx vitest run` 1,287 passed, 113 skipped (the emulator suites), 0 failed; `npx tsc --noEmit` clean; `npm run lint` 0 errors with the same 3 workflow warnings and the architecture check passed (883 files).
- **Still open and not doable without the owner:**
  - Cases needing a Super Administrator login: P2-03 retest, PS-01, PS-02, PS-06, P3-09, P3-14, P27-01, P27-07.
  - Cases needing the QA mailbox: P2-07, PS-04 and the correction-link cases P7-08 to P7-10.
  - Cases blocked while December is open: P3-06, P15-03, P18-06, P21-01, P26-02.
  - P14-07 until the 2028 points start date.
  - P3-22 and P6-25, which need a second live session.
  - IGP receipt verification and commission release (P19-10, P19-11, P19-12, P19-17), which are not built.
  - About 148 matrix rows that only carry the generic note "Verified hosted target and tagged fixtures or authenticated role sessions required". They were not run. Each needs a role login or an owner decision before it can be run on staging.
  - Cleanup: applied on 2026-12-06 under the owner's full-clean-slate approval; see the cleanup section at the end.

## 2026-12-06 staging deployment of the committed closeout

- Committed the closeout and cleanup as `6cc3e20` and pushed `full-stack` (`b9e1060..6cc3e20`).
- Validation before deploy: `npx vitest run` reported 1,292 tests passed, 116 skipped and no test failures; its 21 emulator suites exited with setup errors until the disposable database was seeded. After seeding, `npm run test:emulators` ran 33 files and 175 tests, none skipped. `npm run build` passed, `npx tsc --noEmit` was clean and `npm run lint` had 0 errors with the same 3 workflow warnings.
- Staging database: `firebase dataconnect:sql:diff` reported that `afhomes-staging` matches the schema exactly; `firebase deploy --only dataconnect` deployed connector `server` and the compatible schema.
- Deploy: Vercel `dpl_DHSWt22rXoFzBPfmMkTUGDKhFXgA`, Ready, created 2026-12-06T03:06:13Z, serving `afhomes-platform.vercel.app` on the Production target.
- Live checks: `/`, `/login`, `/login/sales` and `/api/v1/public/experiences` return 200; `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`, `Referrer-Policy: strict-origin-when-cross-origin` and `X-Content-Type-Options: nosniff` are present; the Turnstile widget clears on the login page. A signed-out `/api/v1/session` returns 401 as expected.

## 2026-12-06 QA checklist removal and redeploy

- Removed the generated `outputs/afhomes-qa-checklist.html`. It was never tracked and returned 404 on the prior deployment.
- Added `/outputs/` to `.gitignore` so generated QA deliverables cannot be committed later; committed as `4ee779c` and pushed.
- Redeployed: Vercel `dpl_9eFNKHYMkhjEQ8KK2ngA4Nr1Hfz6`, Ready, created 2026-12-06T03:20:30Z, serving `afhomes-platform.vercel.app`. No application code changed.

## 2026-12-06 staging cleanup applied

- The owner approved the full clean slate: every QA business record, the owner-named rejected test customer, the staging audit events and the QA catalog fixtures. The audit purge was explicitly approved.
- A guarded dry run matched the approved list exactly. The first apply transaction rolled back on post-count checks (116 idempotency rows and the Q9 product were not reached by the planned cascades); nothing committed. The corrected pass deleted the idempotency rows and Q9 explicitly, then committed.
- Deleted 943 audit events, 11 customers, 14 members, 21 QA accounts, 7 QA staff, 7 contracts, 7 sales, 17 payments, 5 commissions, 11 rates, 14 accreditations and numbers, 271 idempotency rows, all QA imports, IGP fixtures, the QA department/role, the QA tier/product, 3 payment plans, 1 category, 1 experience and the open December lock. The full list is in [errors.md](errors.md#applied-cleanup-2026-12-06).
- Deleted 21 QA Firebase Auth users and 4 private files (3 receipts and 1 customer ID image). The owner sign-in and avatar remain. The 48 AA/VIP reservations, the closed November 2026 month and its lock, and the baseline configuration remain.
- Customer and IGP/JA&D numbers have no reservation table. Their records were deleted, so the staging allocators can reuse those values. This is a staging-only consequence of the full clean slate; a reservation or tombstone mechanism would be a separate design change.
- Final SQL and live Chrome checks: 1 account, 1 staff, 1 role, 10 departments; Customers 0, Sales ₱0.00, Finance 0, Commissions 0, Membership 0, Stay Points 0, Sales Network no members, Audit Logs 0, Reports ₱0.00; 3 products, 3 tiers, 4 plans, 20 reference entries, 3 experiences, 2 outlets and 8 templates.
- **Security finding:** the staging `public.audit_event` table had no append-only trigger at cleanup time. The owner-approved purge was a direct delete. Applying `dataconnect/security/audit-append-only.sql` to staging is still needed in a separate approved task.
- A local SQL and file backup is stored in the approved temp folder outside the repository. No Git staging, commit or push was performed.
