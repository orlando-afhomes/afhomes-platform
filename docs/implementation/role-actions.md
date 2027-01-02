# Role action map — Phase 4 Step 1

**Status: DRAFT FOR OWNER REVIEW. NOT APPROVED.**
This is the Phase 4 Step 1 action map: which screen action belongs to View, Create, Edit or Delete on each admin module, and which actions stay special permissions. It also lists every `AdminOperation` and the day-one defaults for each built-in role. **Step 2 (the access model in `src/modules/identity/permissions.ts`) waits for the owner's approval of this map.** No code, schema, role, or permission was changed to produce it.

- Repository: `afhomes-platform`, branch `develop`.
- Evidence date: 2026-12-09; HEAD `59c1750` on `develop`.
- Modules covered: **22** (every entry in `MODULE_CATALOG`).
- `AdminOperation` values mapped: **54**.
- Built-in roles covered: **10** (Super Administrator, Administrator, HR, Finance, Clerk, GSD, SVD, SSM, SM, OST).
- Sources: `src/modules/identity/permissions.ts`, `src/panels/admin/navigation.ts`, `src/server/auth/authorize.ts`, the service files named in each table, `docs/development/permission-matrix.md`, `docs/business-rules/01-roles.md` (plus the business-rule document named where relevant), and `docs/tasks/todo.md` Phase 4.

---

## 1. How to read this map

### 1.1 The four boxes

| Box | Meaning |
|---|---|
| **View** | Open the module's list and detail screens and read records inside the person's record scope. No View means the page and its menu entry are hidden. |
| **Create** | Add a new record in the module. Create needs View. |
| **Edit** | Change an existing record, including its normal state changes (submit, approve-less corrections, transfer, deactivate-by-status where that is the module's normal edit). Edit never means Approve. Edit needs View. |
| **Delete** | The module's **safe removal action only**: archive, cancel, void or deactivate. Delete never erases a record. Delete needs View. |

`Approve`, `Verify`, `Confirm`, `Pay`, `Payout`, `Clawback`, `Refund`, `Write-off`, `Sign-off` and `Export` are **special permissions**, not boxes. A row marked "special" in the box column stays on `requireOperation` in Step 4.

### 1.2 Delete is never a hard delete

Phase 4 owner decision 3 (2026-12-08): Delete allows the module's safe removal action only. This map names that action and the business rule that allows it in each module. Where today's code still hard-deletes an unused row, the table says so; replacing it with the safe action is Step 4 work, not part of this draft.

Two permanent-delete features stay **outside** the grid:

- the Super Administrator's permanent delete (Phase 2, `data.purge`, never delegable; the Testing-mode gate was removed 2026-12-13);
- the owner ruling of 2026-12-04 that lets an Administrator or Super Administrator permanently delete a rejected customer application. The grid's Customers Delete box is the draft discard, not this permanent delete.

### 1.3 Special permissions and rule-required holders

An approval stays a named special permission. On built-in roles it becomes an editable checkbox in Step 5. The form must warn when unticking one leaves a rule-required approval with no active holder (Phase 4 owner decision 4).

**Rule-required** in this map means: the business-rule documents make the step mandatory for a normal workflow, so at least one active account should keep it. The proposed set is:

| Rule-required special permission | Why |
|---|---|
| `contracts.approve` | Contract finalization and sale approval (doc 05 §10–11; doc 13). |
| `finance.verify` | Receipt verification and the receipt queue (doc 07 §5.2). |
| `finance.refund` | Refunds, reversals and cancellation decisions (doc 07 §5.3, §14). |
| `customers.approve` | Customer registration approval (doc 04 §5). |
| `membership.activate` | Membership activation and Card Claim (doc 09). |
| `commission.approve` | Commission approval, holds and allowance review (doc 08). |
| `commission.payout` | Recording and confirming commission payouts (doc 08, Decision 7). |
| `commission.clawback.collect` | Clawback recovery (doc 08 §14). |

Five more are marked **Owner decision needed** rather than Yes: `commission.clawback.writeOff`, `reconciliation.manage`, `stay-points.approve`, `stay-points.refund` and `stay-points.waiver`. See section 5.

**Transition note.** Some Delete boxes are gated today by a special permission rather than a separate delete grant: contract cancel uses `contracts.approve`, receipt void uses `finance.refund`, stay-point refund uses `stay-points.refund`, commission cancel uses `commission.approve`, and payout void uses `commission.payout`. Section 3 classifies each operation once (as special), while the module table shows the action as the Delete box it is meant to become. Step 2 has to decide whether Delete gets its own `crud:<module>:delete` grant or keeps mapping to the existing special permission.

### 1.4 Record scope is unchanged

`sales.viewOwn`, `sales.viewTeam`, `commission.viewOwn`, `commission.viewTeam`, `customers.viewOwn` and `customers.viewDownline` are **record-scope flags**, kept as they are (Phase 4 "Kept as they are"). They are shown as View-scope CRUD entries in section 3, but they are not extra boxes in the role grid.

### 1.5 "Server check today" is literal

The column records what the code checks **now**, including gaps. A gap is not an approval; Step 4 has to wire the matching `requireModuleAction` check. The most common gap is that several read paths filter by record scope but do not check the module at all (contracts, receipts, sales, memberships, stay points). Those rows say so.

---

## 2. Module action map

### 2.1 Dashboard (`dashboard`, group: Organization)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View dashboard | View | Landing page and summary cards. | No `requireModule("dashboard")`; `dashboardOverview` applies record scope. The sidebar shows Dashboard only when the module is granted. | — |
| Create / Edit / Delete | — | No records are created or changed here. | — | — |

### 2.2 Departments (`departments`, group: Organization)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View department list and detail | View | Department directory. | `listDepartments` returns `[]` without the module; `getDepartment` calls `requireModule("departments")`. | — |
| Add department | Create | Creates a department. | Departments module `Create` box (`requireModuleAction("departments", "create")`). | — |
| Edit department | Edit | Changes name, code, description, head or status. | Departments module `Edit` box. | — |
| Deactivate department | Edit | Sets status `deactivated`. | Departments module `Edit` box. | — |
| Delete department | Delete | **Safe action: archive/deactivate.** Doc 01 §4 and §8 require archival, not destructive deletion. `deleteDepartment` now deactivates. | Departments module `Delete` box; no hard delete. | — |
| View Reference Lists (Settings tab) | View | Program categories, government ID types, banks, outlets. | Module `departments` + `settings.lists.manage` (the tab and its actions). | `settings.lists.manage` |
| Add / edit / deactivate a reference entry or outlet | Create / Edit | Adds or changes a list entry or outlet. | `settings.lists.manage`. | `settings.lists.manage` |
| Delete a reference entry or outlet | Delete | **Safe action: deactivate.** No canonical business-rule citation; it is configuration data, so deactivate under Phase 4 decision 3. Today `deleteReferenceEntry` / `deleteOutlet` hard-delete only when nothing uses the entry. | `settings.lists.manage`; current endpoint uses `*_delete` when unused. | `settings.lists.manage` |
| Change the public Verify search limit | Edit | Tries per device and reset time. | `settings.security.manage`; Super Administrator only. | `settings.security.manage` (owner decision 2026-12-02) |

### 2.3 Roles & Permissions (`roles`, group: Organization)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View role list and detail | View | Department roles and their module grants. | `requireModule("roles")`; list returns `[]` without it. | — |
| Add role | Create | Creates a department role with module grants. | `organization.roles.manage` + `assertCanDelegate` (cannot grant what the actor lacks). | — |
| Edit role | Edit | Renames, moves department, changes module/operation grants. | `organization.roles.manage` + `assertCanManageRoleGrants`. | — |
| Deactivate role | Edit | Sets status `deactivated`; the role stops granting immediately. | `organization.roles.manage`. | — |
| Delete role | Delete | **Safe action: archive/deactivate.** Doc 01 §8 says archiving must disable grants and preserve history. Today `deleteDepartmentRole` hard-deletes only when no staff member uses it. | `organization.roles.manage`; current endpoint uses `departmentRole_delete`. | — |
| Give or remove the Administrator / Super Administrator role | Special | Assigns a protected system role. | `assertCanAssignSystemRole`: only a Super Administrator may assign or revoke **either** role. | Protected-role rule (doc 01 §3.4) |
| Edit built-in role access grid | Edit | Not built yet. Step 5 screen. | None today. | Will follow Phase 4 decisions 7 and 5. |

### 2.4 Staff & Access (`staff`, group: Organization)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View staff list and detail | View | Employees, department, position, linked login. | `requireModule("staff")`. | — |
| Add staff | Create | Creates the employee record; optionally a pending login. | `organization.staff.manage`; creating system roles also needs the `accounts` module. | — |
| Edit staff | Edit | Name, position, email, department, department role, profile, avatar. | `organization.staff.manage`. | — |
| Suspend / deactivate / reactivate a linked account | Edit | Changes the linked login status. | `organization.staff.manage`; activating an account that carries the Administrator role needs an Administrator or Super Administrator. | — |
| Archive staff | Delete | **Safe action: archive/end the login.** Doc 01 §5 and §8 require retention, not destructive deletion. Today `deleteStaff` marks the record deleted, frees the email and ends the login. | `organization.staff.manage`; account guards: own record, protected Super Administrator, last Super Administrator. | — |
| Assign system roles | Edit | Gives the employee a built-in role. | Needs the `accounts` module + `assertCanAssignSystemRole`; HR therefore cannot assign most system roles. | — |

### 2.5 Staff Access / Accounts (`accounts`, group: Organization)

This is the hidden `/admin/accounts` compatibility page and the account-only view of Staff & Access. The code has **no `AdminOperation`** for these actions; the module grant is the only gate.

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View account list and detail | View | Logins, status, roles, linked staff. | `requireModule("accounts")`. | — |
| Add account | Create | Creates a login without an employee record. | `requireModule("accounts")`. | — |
| Edit account | Edit | Display name, email, department link. | `requireModule("accounts")`. | — |
| Change account status | Edit | Pending → Active, suspend, deactivate. | `requireModule("accounts")`; activation needs an Administrator or Super Administrator (`canActivateAccounts`). | — |
| Assign / revoke role | Edit | Adds or removes a system role. | `requireModule("accounts")` + `assertCanAssignSystemRole`. | — |
| Request password reset | Special | Sends a reset email for another account. | `requireModule("accounts")` (or self-service). | — |
| Delete account | Delete | **Safe action: deactivate/end login** (doc 01 §6.1, §7). Today `deleteAccount` marks the account deleted and ends the Firebase login. | `requireModule("accounts")`; own account, protected Super Administrator and last Super Administrator are blocked. | — |

### 2.6 Sales Network (`sales-network`, group: Sales Network)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View the Sales Network area | View | Opens Members, Team Tree and Seller Applications tabs. | Module `sales-network`; each tab has its own rule in `ADMIN_AREA_TABS`. | — |
| Change network records | — | All member changes are listed under 2.7; all application decisions under 2.9. | — | — |

### 2.7 Sales Network Members (`sales-network-members`, group: Sales Network)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View member list and detail | View | Seller directory, profile, accreditation badge, team. | `listMembers` needs `sales-network` or `customers`; detail applies member record scope. | — |
| Add accredited seller (IST / OST) | Create | Creates member + login + accreditation + AA number. | Module `sales-network` + `sales-network.create` (`createAccreditedSeller`). | — |
| Add a bare member record | Create | Member without accreditation. | `requireManager` = module + an active Administrator, Super Administrator, SVD, SSM or SM role. `sales-network.create` is **not** checked here. | — |
| Edit member and seller profile | Edit | Name, contact, address, photo, program category. | `requireManager`; the UI also checks `sales-network.manage`, but the server does not. | `sales-network.manage` (UI only today) |
| Transfer team / convert IST ↔ OST | Edit | Reparents the member, optionally changes designation and number. | `requireManager`; a designation change also needs the `accounts` module. The UI checks `sales-network.transfer`; the server does not. | `sales-network.transfer` (UI only today) |
| Deactivate member | Delete | **Safe action: deactivate.** Stops selling; a leader changes only the member, an Administrator also turns off a sales-only login. Doc 01 amendment 2026-12-08. | `sales-network.status` + `requireManager`; reactivation is Administrator-only. | — |
| Suspend / lift suspension / end accreditation | Edit | Records a rights suspension or resignation/termination. | Administrator or Super Administrator role check in `accreditation.ts`; no `AdminOperation`. | — |
| Renew accreditation | Edit | New AA number in the expiry month; blocked for ended sellers. | Administrator or Super Administrator role check; no `AdminOperation`. | — |
| Correct accreditation date / issue pending accreditation | Edit | Corrects the original date or issues the pending record. | Administrator or Super Administrator role check; no `AdminOperation`. | — |
| Re-accredit a returning leaver | Create | New member and number, same login, old record stays closed. | `sales-network.create` via `createAccreditedSeller`; registration approval may also call it. | — |
| Record / fill a vacant leader seat | Edit | Admin-only seat vacancy record and fill. | Administrator or Super Administrator role check; no `AdminOperation`. | — |
| Permanently delete a member | — | Not a Phase 4 Delete. Phase 2 adds the Super Administrator Testing-mode cleanup path. | `deleteMember` is Administrator-only today; it has no `data.purge` check. | `data.purge` (Phase 2) |

### 2.8 Sales Network Genealogy (`sales-network-genealogy`, group: Sales Network)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View team tree | View | Upline/downline tree within record scope. | Module `sales-network-genealogy`; member visibility scope. | — |
| Create / Edit / Delete | — | No records are created or changed here. Transfers happen on the member page. | — | — |

### 2.9 Accreditation Registrations / Seller Applications (`accreditation-registrations`, group: Sales Network)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View application queue and detail | View | Public OST applications waiting for the office. | `canReviewRegistrations` = module `accreditation-registrations`. | — |
| Complete an application | Edit | Completes missing office fields. | Same module check. | — |
| Approve / return / reject an application | Special | Decision on the application; approval creates the seller and AA number. | `canDecideRegistrations` = Administrator or Super Administrator role check. **No `AdminOperation` exists for this decision.** | Missing operation; Owner decision needed (section 5) |
| Create an application | — | Public applicant submits it; office does not create one. | Public route; no office module. | — |
| Delete an application | — | No delete. Rejection is a decision, not a Delete box. | — | — |

### 2.10 Accreditation Records (`accreditation-records`, group: Sales Network)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View accreditation records | View | **No page today.** The module is granted to Administrator and Super Administrator but has no menu entry or screen. Accreditation detail is shown inside Sales Network → Members. | No route uses this module. | — |
| Create / Edit / Delete | — | **No screen.** The status, date and renewal actions that would belong here live under 2.7 and use Administrator or Super Administrator role checks. | No route uses this module. | Owner decision needed (section 5) |

### 2.11 Accreditation Renewals (`accreditation-renewals`, group: Sales Network)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View renewals | View | **No page today.** Renewal is an action on the member detail page. | No route uses this module. | — |
| Create / Edit / Delete | — | **No screen.** Renewal is an action on the member detail page under 2.7. | No route uses this module. | Owner decision needed (section 5) |

### 2.12 Customers (`customers`, group: Customers and Sales)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View customer list and detail | View | Customer directory, full or downline-restricted projection. | `requireModule("customers")`; record scope `getVisibleCustomerIds`. | — |
| Start a customer draft | Create | Seller or office starts a draft. | `customers.draft` (own, sellers) or `customers.manage` (office). | — |
| Edit / complete / submit a draft | Edit | Updates the draft and submits it for approval. | `customers.draft` or `customers.manage`; `submitCustomer` uses `customers.manage`. | — |
| Discard a draft | Delete | **Safe action: discard/archive a draft only** (doc 04 §5; Phase 4 decision 3). Today `discardCustomerDraft` hard-deletes the draft row and its ID images. | `customers.draft`; current endpoint uses `customer_delete`. | Owner decision needed (section 5) |
| Approve / send back / reject / correct | Special | Registration decision. | `customers.approve`. | `customers.approve` — rule-required |
| Permanently delete a rejected application | — | Separate owner ruling 2026-12-04; not the grid's Delete. | `customers.approve` + contract checks + storage cleanup. | Outside the grid |
| Export customers | Special | Bulk export (personal data); spreadsheet import is retired (owner, 2026-12-13). | `customers.export`; list read checks `customers` module. | `customers.export` |
| Upload / download ID images | Edit / View | Attaches or reads private identity files. | `customers.draft` or `customers.manage` for upload; list/detail visibility for download. | — |
| Staff Customer Search | Special | Active VIP card search, separate page. | `customers.lookup`; page visible with `customers`, `membership` or `stay-points` module. | `customers.lookup` |
| View own / downline customers | View scope | Narrows the View box. | `customers.viewOwn`, `customers.viewDownline` are declared but **not checked**; scope is derived from role and designation. | Record scope, kept as is |

### 2.13 Sales (`sales`, group: Customers and Sales)

The area page hosts Sales, Contracts, Property Sales (IGP) and Payment Plans.

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View sales, contracts and IGP | View | Lists and detail pages within contract record scope. | No module check on `visibleContractViews`, `listSaleViews` or `listIgpSales`; they use `canSeeContractRecord` / role scope. Navigation requires `sales` or `vip-products` (contracts), `sales` or `finance` (IGP). | — |
| Prepare a contract | Create | Draft contract from a customer and product. | `contracts.prepare`. | — |
| Edit / submit a draft; propose a terms amendment | Edit | Changes the draft, submits it, proposes amended terms. | `contracts.prepare` + preparer check. | — |
| Finalize a contract; approve a sale | Special | Contract finalization and sale approval. | `contracts.approve`. | `contracts.approve` — rule-required |
| Approve non-standard terms / arrangement / signed agreement | Special | Two-step Non-Standard approval and signed-paper recording. | `contracts.approve`; Finance step uses `finance.verify`. | `contracts.approve`, `finance.verify` |
| Cancel a contract | Delete | **Safe action: cancel.** Cancels a draft or a contract with no verified money; a contract with verified money goes through the cancellation request. Doc 05 §11, doc 07 §14. | `contracts.approve`, or `contracts.prepare` for the preparer's own draft. | `contracts.approve` |
| Request a cancellation | Special | Records the ground and reason; keeps payments. | `contracts.approve`. | `contracts.approve` |
| Confirm / decline a cancellation | Special | Finance decision; forfeits or keeps verified money. | `finance.refund`. | `finance.refund` |
| Correct commission / mark defaulted / rescind / downgrade | Special | Post-sale corrections and clawback triggers. | `contracts.approve`; preparer gets a limited correction path. | `contracts.approve` |
| Record / correct / reissue a property sale (IGP) | Create / Edit | IGP sale entry and corrections. | `igp.enter`. | `igp.enter` |
| Approve / cancel IGP; change threshold, grant rules, JAD accreditation | Special | IGP management actions. | `igp.enter` first, then `igp.manage` (`actIgp`). | `igp.manage` |
| View Payment Plans tab | View | Read-only scheme guide. | No write check; navigation requires `vip-products` or `sales`. | — |

### 2.14 VIP Products and Contracts (`vip-products`, group: Customers and Sales)

This module is the Settings area: Products, Card Levels and Payment Plans. The other Settings tabs belong to other modules and are listed there.

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View products, card levels and payment plans | View | Catalogue and configuration. | List services take no actor; navigation requires `vip-products`. | — |
| Add / edit product | Create / Edit | Product terms and configuration. | `vip-products.manage`; editing an approved product's economic terms also needs `vip-products.approve`. | — |
| Approve a draft product | Special | Makes the product usable. | `vip-products.approve`; Super Administrator only. | `vip-products.approve` |
| Retire a product | Delete | **Safe action: retire.** Doc 05 §3.2: retire, never destroy. Today `deleteProduct` hard-deletes only when no contract, sale, customer plan or payment plan uses it. | `vip-products.manage`; current delete uses `product_delete` when unused. | — |
| Add / edit / deactivate a card level | Create / Edit / Delete | Tier codes; Delete is safe only as deactivate. No specific business-rule section; configuration data, so deactivate under Phase 4 decision 3. Today `deleteTierLevel` hard-deletes a level with no products. | `vip-products.manage`. | — |
| Add / edit a payment plan | Create / Edit | Scheme terms, price by tier, installments. | `vip-products.manage`. | — |
| Settings → Data Cleanup | Special | Delete notes only (the Testing-mode switch was removed 2026-12-13). Not a CRUD box. | `requireSuperAdmin`; the `data.purge` operation is shown in the UI but **not checked** by the service. | `data.purge` (Phase 2, Super Administrator only) |

### 2.15 Experiences (`experiences`, group: Customers and Sales)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View experience list and detail | View | Public website content. | Module `experiences`; public reads are unauthenticated. | — |
| Add / edit experience | Create / Edit | Content, images, highlights. | `experiences.manage`. | — |
| Publish / unpublish | Edit | Shows or hides the page on the public site. | `experiences.manage`. | — |
| Delete experience | Delete | **No delete or archive action exists.** The only removal is unpublish. | No delete endpoint. | Owner decision needed (section 5) |

### 2.16 Finance (`finance`, group: Finance)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View receipts, payment status and payment history | View | Finance and collections views. | No module check on `visiblePaymentViews`; record scope is `canSeeContractRecord` (broad for Administrator, Super Administrator, Finance and Clerk). | — |
| Enter a receipt / unmatched receipt | Create | Records money received. | `payments.submit`. | — |
| Resubmit a returned receipt | Edit | Corrects a returned receipt. | `payments.submit`. | — |
| Verify / reject / return a receipt | Special | Receipt decision. | `finance.verify`. | `finance.verify` — rule-required |
| Reverse or refund a verified receipt | Delete | **Safe action: void through reversal/refund.** The original receipt is never deleted (doc 07 §14). | `finance.refund`. | `finance.refund` — rule-required |
| Match / reject an unmatched receipt | Special | Resolves the unmatched queue. | `finance.verify`. | `finance.verify` |
| Close a month | Special | Freezes the month's totals. | `contracts.approve` (**not** `finance.verify`, although the tab is gated by `finance.verify`). | Owner decision needed (section 5) |
| Request / confirm a contract cancellation | Special | See Sales 2.13. | `contracts.approve` / `finance.refund`. | `contracts.approve`, `finance.refund` |
| Monthly Check / reconciliation | Special | Compares source totals, signs off or explains differences. | `reconciliation.manage`. | `reconciliation.manage` (rule-required: owner decision) |
| Collections report | Special | Finance-only report. | `finance.reports.view`. | `finance.reports.view` |

### 2.17 Commissions (`commissions`, group: Finance)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View commissions, paybacks, rates and allowances | View | Commission ledger and recovery ledger. | `requireModule("commissions")`; then `commission.viewOwn` / `viewTeam` / `commission.approve` decide the rows. | Record scope |
| Prepare a payout list | Create | Builds the month-end list. | `commission.payout.prepare`. | — |
| Set seller rate overrides and dated rate periods / clawback addendum / contract start date | Edit | Configuration that affects future commissions. | `commission.rates.manage`. | — |
| Approve / edit a recorded rate / hold a commission; save an allowance review | Special | Approval and correction actions. | `commission.approve`. | `commission.approve` – rule-required |
| Cancel a commission | Delete | **Safe action: cancel**, with a reason; the record stays (doc 08 Decision 7; approved is not paid). | `commission.approve`. | `commission.approve` — rule-required |
| Record / confirm a payout | Special | Records disbursement and confirms it. | `commission.payout`. | `commission.payout` — rule-required |
| Pay early | Special | Pays a released commission outside month-end. | `commission.payout.early`; delegable to a department role. | `commission.payout.early` (not rule-required) |
| Void a payout | Delete | **Safe action: void**, with a reason; history stays (doc 08 Decision 7). | `commission.payout`. | `commission.payout` |
| Collect a clawback | Special | Records recovery against a clawback. | `commission.clawback.collect`. | `commission.clawback.collect` — rule-required |
| Write off a clawback | Special | Closes an unrecoverable balance. | `commission.clawback.writeOff`. | `commission.clawback.writeOff` (owner decision) |

### 2.18 Membership (`membership`, group: Member Programs)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View memberships and activation queue | View | Membership records and activation list. | No module check on `list`; contract record scope decides rows. | — |
| Activate a membership | Special | Official activation and Card ID. | `membership.activate`. | `membership.activate` — rule-required |
| Record the Card Claim Date | Special | Starts validity (actual or deemed). | `membership.activate`. | `membership.activate` |
| Give a member app code | Special | One-time code that opens the member app, after an ID check (2026-12-27). | `membership.app-code` and an active Finance, Administrator or Super Administrator role. | `membership.app-code` |
| Replace / transfer / inherit a card | Special | Card service with written request and approval. | `contracts.approve`. | `contracts.approve` — rule-required |
| Create / Delete | — | Membership is created by the system at full settlement. No safe cancel/void membership action is built. | — | — |

### 2.19 Stay Points (`stay-points`, group: Member Programs)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View points, bills and special cases | View | Annual points, pending bills, waivers. | No module check on `list`; contract record scope decides rows. | — |
| Enter a resort bill | Create | Records a bill with Official Receipt number. | `stay-points.enter`. | — |
| Approve a resort bill | Special | Verifies the bill and releases a due tranche. | `stay-points.approve`. | `stay-points.approve` (owner decision on rule-required) |
| Refund a bill | Delete | **Safe action: refund/void** the bill; the original entry stays. Doc 09 §11–14. | `stay-points.refund`. | `stay-points.refund` (owner decision on rule-required) |
| Compassionate waiver | Special | Waives a rule for a case. | `stay-points.waiver`. | `stay-points.waiver` (owner decision on rule-required) |
| Promos / Promo Points | — | Retired with the mock layer on 2026-11-26; no reachable screen. | `promos.manage` / `promo-points.use` are not checked anywhere. | Owner decision needed (section 5) |

### 2.20 Redemption (`redemption`, group: Member Programs)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View bookings and points balance | View | Staff booking prototype pages. | Module `redemption` in navigation; the repository is in `NOT_IN_PILOT` and reports "not connected yet". | — |
| Create / edit / cancel a booking | — | Retired 2026-11-26 with the staff QR/Stay Points prototype. No server route. | `redemption.book`, `redemption.configure` are not checked anywhere. | Owner decision needed (section 5) |

### 2.21 Reports (`reports`, group: Reports and Audit)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View reports | View | Summary, Sales, Customers, Commissions, Membership, Stay Points. | Module `reports` in navigation; report services read the source lists. | — |
| View Payments Received | View | Finance-only collections report. | `finance.reports.view`. | `finance.reports.view` |
| Export a report | Special | Exports the visible rows. | `requireModule("reports")` in the export route; no dedicated operation. | Special action, no operation today |
| Create / Edit / Delete | — | No report records are created or changed. | — | — |

### 2.22 Audit Logs (`audit-logs`, group: Reports and Audit)

| Action | View / Create / Edit / Delete | What it does | Server check today | Special permission needed |
|---|---|---|---|---|
| View audit history | View | Read-only, privacy-projected history. | Module `audit-logs` in navigation + `audit.read` in the service. | — (View gate) |
| Create / Edit / Delete | — | **None. Audit has no Create, Edit or Delete box.** Doc 12 §6 keeps audit append-only for ordinary roles. | No write endpoints; `listAuditEvents` / `listAuditActors` only read. | Permanent delete by filter is Phase 2, `data.purge`, Super Administrator only |

---

## 3. Every `AdminOperation` mapped

Legend: **CRUD** = maps to a module box in the new grid. **Special** = stays on `requireOperation`. **Rule-required** = proposed at least one active holder must remain (section 1.3). "—" in that column means not proposed as rule-required.

Some special permissions are configuration or access gates rather than approvals (`settings.lists.manage`, `settings.security.manage`, `customers.lookup`, `finance.reports.view`, `data.purge`). They stay special because they are named settings or tool gates, not the module's own record boxes.

### 3.1 CRUD actions (24)

| Operation | Module | Box | Server check today | Notes |
|---|---|---|---|---|
| `organization.departments.manage` | Departments | Create / Edit / Delete | `createDepartment`, `updateDepartment`, `deleteDepartment` use the module boxes; the legacy operation remains in day-one defaults but is not a second gate. | Delete box is deactivate/archive. |
| `organization.staff.manage` | Staff & Access | Create / Edit / Delete | `createStaff`, `updateStaff`, `updateLinkedAccountStatus`, `deleteStaff` | Delete box is archive/end login. |
| `organization.roles.manage` | Roles & Permissions | Create / Edit / Delete | `createDepartmentRole`, `updateDepartmentRole`, `deleteDepartmentRole` | Delete box is archive/deactivate. |
| `vip-products.manage` | VIP Products | Create / Edit / Delete | Product, card level and payment plan services | Delete box is retire/deactivate. |
| `experiences.manage` | Experiences | Create / Edit / Delete | `createExperience`, `updateExperience`, `setExperiencePublished` | No delete action exists; unpublish is the only removal. |
| `commission.payout.prepare` | Commissions | Create | `payoutLists`, `preparePayoutList` | Clerk holds it without the Commissions module (section 4.8). |
| `commission.rates.manage` | Commissions | Edit | `setRate`, `removeRate`, `createRatePeriod`, `editRatePeriod`, `removeRatePeriod`, `setClawbackAddendum`, `setContractStartDate` | — |
| `commission.viewOwn` | Commissions | View scope | `list` filters by recipient member | Record-scope flag, not a separate box. |
| `commission.viewTeam` | Commissions | View scope | `list` uses `getVisibleMemberIds` | Record-scope flag. |
| `customers.manage` | Customers | Create / Edit | `submitCustomer`, `correctCustomer` | Approve stays special. |
| `customers.draft` | Customers | Create / Edit / Delete | `createCustomerDraft`, `updateCustomerDraft`, `discardCustomerDraft` | Own draft only; Delete currently hard-deletes. |
| `contracts.prepare` | Sales | Create / Edit / Delete | `prepareContract`, `updateContract`, `submitContract`, own-draft `cancelContract` | Delete box is cancel own draft. |
| `payments.submit` | Finance | Create / Edit | `submitPayment`, `resubmitPayment`, `submitUnmatchedReceipt` | Clerk holds it without the Finance module (section 4.8). |
| `igp.enter` | Sales (Property Sales) | Create / Edit | `recordSale`, `correctSale`, `reissueSale` | — |
| `stay-points.enter` | Stay Points | Create | `act` → `enter`; `venues` | — |
| `sales.viewOwn` | Sales | View scope | IGP visibility and summaries | Record-scope flag. |
| `sales.viewTeam` | Sales | View scope | `summaries`, IGP visibility | Record-scope flag. |
| `customers.viewOwn` | Customers | View scope | **Not checked anywhere** | Scope derived from role/designation. |
| `customers.viewDownline` | Customers | View scope | **Not checked anywhere** | Scope derived from role/designation. |
| `audit.read` | Audit Logs | View | `audit-read.ts` | The Audit Logs View gate; no Create/Edit/Delete. |
| `sales-network.create` | Sales Network Members | Create | `createAccreditedSeller` only | `createMember` uses `requireManager`, not this operation. |
| `sales-network.manage` | Sales Network Members | Edit | **Not checked in services**; UI only | Server uses `requireManager` role check. |
| `sales-network.transfer` | Sales Network Members | Edit | **Not checked in services**; UI only | Server uses `requireManager`; owner decision whether to keep separate. |
| `sales-network.status` | Sales Network Members | Delete (deactivate) | `changeMemberStatus` | Reactivation additionally needs Administrator. |

### 3.2 Special permissions (30)

| Operation | Area | What it guards | Server check today | Rule-required |
|---|---|---|---|---|
| `settings.lists.manage` | Settings → Reference Lists | Program categories, ID types, banks, outlets. | `content-admin.ts` create/update/deactivate/delete | — |
| `settings.security.manage` | Settings → Public Verify | Public search limit. | `verify-quota.ts` | — |
| `admin.protected` | Protected-role marker | Intended for protected Super Administrator actions. | **No server check anywhere.** Granted to Super Administrator only. | — |
| `vip-products.approve` | VIP Products | Approve and activate a Draft product; edit approved economic terms. | `catalog-admin.ts` | — |
| `contracts.approve` | Sales / Contracts | Finalize contract, approve sale, Non-Standard, cancellation request, corrections, month close. | Checks across `contracts.ts`, `sales.ts`, `payments.ts`, `deal-approval.ts`, `membership.ts` | **Yes** |
| `finance.verify` | Finance | Verify/reject/return receipts; unmatched queue; Non-Standard Finance step. | `payments.ts`, `contracts.ts` | **Yes** |
| `finance.refund` | Finance | Reversal/refund; cancellation decision. | `payments.ts`, `contracts.ts` | **Yes** |
| `finance.reconcile` | Finance dashboard | Shows the reconciliation shortcut. | **No server check**; `reconciliation.manage` gates the Monthly Check. | — |
| `finance.reports.view` | Reports | Payments Received / collections report. | `reports.ts`, navigation tab | — |
| `reconciliation.manage` | Finance → Monthly Check | Source totals, entries, month switch. | `reconciliation.ts` | **Owner decision** |
| `commission.approve` | Commissions | Approve, cancel, adjust, hold, allowance review. | `commissions.ts` | **Yes** |
| `commission.payout` | Commissions | Record, confirm, bulk and void payouts. | `commissions.ts` | **Yes** |
| `commission.payout.early` | Commissions | Pay a released commission early. | `commissions.ts`; delegable to a department role | — |
| `commission.clawback.collect` | Commissions → Paybacks | Record recovery. | `commissions.ts` | **Yes** |
| `commission.clawback.writeOff` | Commissions → Paybacks | Write off a balance. | `commissions.ts` | **Owner decision** |
| `customers.approve` | Customers | Approve, send back, reject, correct; delete rejected. | `customers.ts` | **Yes** |
| `customers.export` | Customers | Export personal data in bulk. | `customers.ts` | — |
| `customers.lookup` | Customer Search | Staff active-card lookup. | `membership.ts`, navigation | — |
| `igp.manage` | Sales → Property Sales | Approve/cancel IGP; thresholds; JAD accreditation; projects. | `igp.ts`, `igp-catalog.ts` | — |
| `membership.activate` | Membership | Activate membership; Card Claim. | `membership.ts` | **Yes** |
| `membership.app-code` | Membership | Give a member the one-time app code (2026-12-27). Finance, Administrator and Super Administrator only; the role itself is also checked. | `portal-access.ts` | — |
| `stay-points.approve` | Stay Points | Approve a resort bill. | `stay-points.ts` | **Owner decision** |
| `stay-points.refund` | Stay Points | Refund a bill. | `stay-points.ts` | **Owner decision** |
| `stay-points.waiver` | Stay Points | Compassionate waiver. | `stay-points.ts` | **Owner decision** |
| `promos.manage` | Promo Points | Promo setup. | **No server check; retired 2026-11-26.** | — |
| `promo-points.use` | Promo Points | Record/void promo use. | **No server check; retired 2026-11-26.** | — |
| `redemption.book` | Redemption | Create/cancel bookings. | **No server check; repository not connected.** | — |
| `redemption.configure` | Redemption | Points table, holidays, venues. | **No server check; repository not connected.** | — |
| `data.purge` | Settings → Data Cleanup | Testing-mode permanent delete. | **No `requireOperation`;** services call `requireSuperAdmin`. | — |

---

## 4. Built-in role defaults (day one = today's access)

These tables derive each role's boxes from today's `ROLE_MODULE_GRANTS` and `ROLE_OPERATION_GRANTS`, so **nothing changes on day one** (Phase 4 owner decision 5). A role with no module grant has no access to that module. Special permissions are not boxes; they are listed separately because they stay on `requireOperation`.

Legend: **V** = View, **C** = Create, **E** = Edit, **D** = Delete. A combined cell such as **VCED** means all four boxes are ticked. **—** means no access.

Module boxes cover the module's own records. A Settings tab that sits under a module can still need its own special permission (Reference Lists, Public Verify, Data Cleanup); those gates are listed in section 2 and section 3.2.

### 4.1 Super Administrator and Administrator

| Module | Super Administrator | Administrator | Gates behind the boxes |
|---|---|---|---|
| Dashboard | V | V | Module only |
| Departments | VCED | VCED | Module boxes; the legacy `organization.departments.manage` is not a second gate |
| Roles & Permissions | VCED | VCED | `organization.roles.manage`; only a Super Administrator assigns Administrator/Super Administrator |
| Staff & Access | VCED | VCED | `organization.staff.manage` |
| Staff Access / Accounts | VCED | VCED | Module `accounts` only |
| Sales Network | VCED | VCED | Create `sales-network.create`; Edit `sales-network.manage` / `sales-network.transfer`; Delete `sales-network.status` |
| Sales Network Members | VCED | VCED | Same as Sales Network |
| Sales Network Genealogy | V | V | Module only |
| Accreditation Registrations | VE | VE | Edit via module; decision is a role check |
| Accreditation Records | V | V | No page |
| Accreditation Renewals | V | V | No page |
| Customers | VCED | VCED | `customers.manage`, `customers.draft`, `customers.approve` |
| Sales | VCED | VCED | `contracts.prepare`, `contracts.approve`, `igp.enter`, `igp.manage` |
| VIP Products and Contracts | VCED | VCED | `vip-products.manage`; Super Administrator also has `vip-products.approve` |
| Experiences | VCED | VCED | `experiences.manage` |
| Finance | VCED | VCED | `payments.submit`, `finance.verify`, `finance.refund` |
| Commissions | VCED | VCED | `commission.payout.prepare`, `commission.rates.manage`, `commission.approve`, `commission.payout` |
| Membership | V | V | `membership.activate`, `contracts.approve` are special; no Edit box |
| Stay Points | VCD | VCD | `stay-points.enter`, `stay-points.refund`; approvals are special |
| Redemption | V | V | Module only; repository not connected |
| Reports | V | V | Module only; Payments Received also `finance.reports.view` |
| Audit Logs | V | V | Module + `audit.read` |

Operations held:

- **Super Administrator:** every operation, including `vip-products.approve`, `settings.security.manage`, `admin.protected`, `data.purge` and every approval. An active Super Administrator identity takes the union of every role's grants.
- **Administrator:** holds every approval and management operation used by the admin screens. Its grant list omits the six seller record-scope flags (not needed with broad scope) and these Super Administrator-only operations: `vip-products.approve`, `settings.security.manage`, `admin.protected` and `data.purge`. It also omits the unused `finance.reconcile`, which Finance and the Super Administrator hold. This is narrower than doc 01 §3.7's "can do everything"; see section 5.

### 4.2 HR

| Module | V | C | E | D | Gates behind the boxes |
|---|---|---|---|---|---|
| Dashboard | ✓ | — | — | — | Module only |
| Departments | ✓ | ✓ | ✓ | ✓ | Module boxes; the legacy `organization.departments.manage` is not a second gate |
| Staff & Access | ✓ | ✓ | ✓ | ✓ | `organization.staff.manage`; system-role assignment needs `accounts`, which HR lacks; Delete is blocked when a linked account exists (account removal is Administrator/Super Administrator only) |
| All other modules | — | — | — | — | No grant |

Operations held: `organization.departments.manage`, `organization.staff.manage` (both CRUD). No special permissions.

### 4.3 Finance

| Module | V | C | E | D | Gates behind the boxes |
|---|---|---|---|---|---|
| Dashboard | ✓ | — | — | — | Module only |
| Finance | ✓ | — | — | ✓ | Delete = `finance.refund`; receipt entry is `payments.submit`, which Finance does not hold; verification is special |
| Commissions | ✓ | ✓ | — | ✓ | Create = `commission.payout.prepare`; Delete = `commission.payout`; rates need `commission.rates.manage` (not held) |
| Membership | ✓ | — | — | — | Activation and card service are special; no Edit box |
| Stay Points | ✓ | ✓ | — | ✓ | Create = `stay-points.enter`; Delete = `stay-points.refund`; approval is special |
| Redemption | ✓ | — | — | — | Module only; not connected |
| Reports | ✓ | — | — | — | Module only; Payments Received also `finance.reports.view` |
| All other modules | — | — | — | — | No grant |

Operations held: `finance.verify`, `finance.refund`, `finance.reconcile`, `finance.reports.view`, `reconciliation.manage`, `commission.approve`, `commission.payout`, `commission.payout.prepare`, `commission.payout.early`, `commission.clawback.collect`, `membership.activate`, `membership.app-code`, `stay-points.enter`, `stay-points.approve`, `stay-points.refund`, `customers.lookup`.

### 4.4 Clerk

| Module | V | C | E | D | Gates behind the boxes |
|---|---|---|---|---|---|
| Dashboard | ✓ | — | — | — | Module only |
| Customers | ✓ | ✓ | ✓ | ✓ | `customers.manage`, `customers.draft`; Delete = own draft |
| Sales | ✓ | ✓ | ✓ | ✓ | `contracts.prepare`, `igp.enter`; Delete = own draft cancel |
| Sales Network | ✓ | ✓ | — | — | Create = `sales-network.create` (accredited seller only) |
| Sales Network Members | ✓ | ✓ | — | — | Same |
| Accreditation Registrations | ✓ | — | ✓ | — | Edit = module; decision is a role check |
| Stay Points | ✓ | ✓ | — | — | Create = `stay-points.enter` |
| All other modules | — | — | — | — | No grant |

Operations held: `customers.manage`, `customers.draft`, `customers.lookup`, `contracts.prepare`, `payments.submit`, `stay-points.enter`, `commission.payout.prepare`, `igp.enter`, `promo-points.use`, `sales-network.create`.

**Two defaults conflict with "Create needs View" (section 4.8):** `payments.submit` (no Finance module) and `commission.payout.prepare` (no Commissions module).

### 4.5 GSD (development-only counter role)

| Module | V | C | E | D | Gates behind the boxes |
|---|---|---|---|---|---|
| Dashboard | ✓ | — | — | — | Module only |
| Stay Points | ✓ | ✓ | — | — | Create = `stay-points.enter`; no approval |
| All other modules | — | — | — | — | No grant |

Operations held: `customers.lookup`, `stay-points.enter`, `promo-points.use` (retired), `redemption.book` (retired, and no Redemption module). GSD is not in `SYSTEM_ROLES`; it stays dev-only.

### 4.6 SVD, SSM, SM (identical defaults)

| Module | V | C | E | D | Gates behind the boxes |
|---|---|---|---|---|---|
| Dashboard | ✓ | — | — | — | Module only |
| Sales Network | ✓ | — | ✓ | ✓ | Edit = `sales-network.manage` / `sales-network.transfer`; Delete = `sales-network.status` |
| Sales Network Members | ✓ | — | ✓ | ✓ | Same |
| Sales Network Genealogy | ✓ | — | — | — | Module only |
| Customers | ✓ | ✓ | ✓ | ✓ | `customers.draft` (own draft); no `customers.manage` or `customers.approve` |
| Sales | ✓ | — | — | — | `sales.viewTeam` |
| Commissions | ✓ | — | — | — | `commission.viewOwn`, `commission.viewTeam` |
| Membership | ✓ | — | — | — | Module only |
| Stay Points | ✓ | — | — | — | Module only |
| Reports | ✓ | — | — | — | Module only |
| All other modules | — | — | — | — | No grant |

Operations held: `sales.viewTeam`, `customers.viewDownline`, `commission.viewOwn`, `commission.viewTeam`, `customers.draft`, `sales-network.manage`, `sales-network.transfer`, `sales-network.status`.

### 4.7 OST

| Module | V | C | E | D | Gates behind the boxes |
|---|---|---|---|---|---|
| Dashboard | ✓ | — | — | — | Module only |
| Sales Network | ✓ | — | — | — | Module only |
| Sales Network Members | ✓ | — | — | — | Module only |
| Sales Network Genealogy | ✓ | — | — | — | Module only |
| Customers | ✓ | ✓ | ✓ | ✓ | `customers.draft` (own draft) |
| Sales | ✓ | — | — | — | `sales.viewOwn` |
| Commissions | ✓ | — | — | — | `commission.viewOwn` |
| Membership | ✓ | — | — | — | Module only |
| Stay Points | ✓ | — | — | — | Module only |
| Reports | ✓ | — | — | — | Module only |
| All other modules | — | — | — | — | No grant |

Operations held: `sales.viewOwn`, `customers.viewOwn`, `customers.draft`, `commission.viewOwn`.

### 4.8 Defaults integrity check

These are the places where today's grants cannot be turned into boxes without a decision. They are the evidence for section 5.

| # | Role | Issue | Effect |
|---|---|---|---|
| 1 | Clerk | Holds `payments.submit` but not the `finance` module. | Finance Create box would be ticked without Finance View. |
| 2 | Clerk | Holds `commission.payout.prepare` but not the `commissions` module. | Commissions Create box would be ticked without Commissions View. |
| 3 | GSD | Holds `redemption.book` but not the `redemption` module; the repository is retired. | Orphan grant. |
| 4 | SVD, SSM, SM | `sales-network.manage` and `sales-network.transfer` are UI-only; the server uses a role check. | Edit boxes do not match the server gate until Step 4. |
| 5 | Finance | The Month-End tab is gated by `finance.verify`, but `closeMonth` requires `contracts.approve`. | Finance sees the tab but is refused the action. |
| 6 | HR | Doc 01 §3.8 expects HR to create and activate office staff accounts; HR lacks the `accounts` module, so it cannot create a standalone account or assign system roles. It can create a staff record with a pending login and activate that linked login. | HR's Staff boxes work, but Accounts is absent. |
| 7 | Administrator | Doc 01 §3.7 says the Administrator can do everything except Super Administrator role management. The code withholds `vip-products.approve`, `settings.security.manage`, `admin.protected` and `data.purge`, plus the unused `finance.reconcile` (Finance holds it). | These are the Super Administrator-only exceptions in code; question 9 asks whether the three active ones stay. |
| 8 | All | `accreditation-records` and `accreditation-renewals` are granted but have no page. | Two modules with View but no screen. |
| 9 | All | `admin.protected` and `finance.reconcile` are granted but never checked by a service. | Unused operation values. |

---

## 5. Open owner questions

Only real ambiguities found in the code and documents. **None of these is decided by this draft.**

1. **Clerk's cross-module Create actions.** `payments.submit` and `commission.payout.prepare` sit outside the Finance and Commissions modules. Should Clerk get View on those modules, should the actions move to the screen where the button appears (Sales / Commissions), or should the Clerk lose them? This decides whether "Create needs View" holds on day one.
2. **Month-End close permission.** The tab is gated by `finance.verify`, but `closeMonth` requires `contracts.approve`. Which permission should close a month: `finance.verify` (so Finance can do it), `contracts.approve` (as today), or a new `finance.close` special permission?
3. **Accreditation module shape.** `accreditation-records` and `accreditation-renewals` have no page, and registration approve/return/reject has no `AdminOperation` (it is an Administrator/Super Administrator role check). Should the two modules be folded into Sales Network → Members / Seller Applications or retired, and should registration decisions get a named special permission?
4. **Team transfer.** `sales-network.transfer` is a separate operation in the UI but the server only checks `requireManager`. Should transfer stay a separate special permission, or become the Members Edit box?
5. **HR and Accounts.** Doc 01 §3.8 expects HR to create and activate office staff accounts, but HR lacks the `accounts` module. Grant HR a scoped Accounts View/Create (office staff only), or keep today's limit?
6. **Unused and retired operations.** `admin.protected` and `finance.reconcile` have no server check; `promos.manage`, `promo-points.use`, `redemption.book` and `redemption.configure` remain after the 2026-11-26 retirement. Retire them from the grant tables, or keep them for a future restart?
7. **Delete boxes with no archive action.** Customers has only a hard draft discard today (permanent deletes are separate), and Experiences has only Publish/Unpublish. Is the Customers Delete box "discard a draft" (and should it become a true archive), and is Unpublish the Experiences Delete box or does Experiences have no Delete box?
8. **Rule-required set.** Confirm the eight proposed Yes entries in section 1.3, and decide the five marked Owner decision: `commission.clawback.writeOff`, `reconciliation.manage`, `stay-points.approve`, `stay-points.refund` and `stay-points.waiver`.
9. **Administrator exceptions.** Doc 01 §3.7 says the Administrator can do everything except Super Administrator role management, but the code withholds `vip-products.approve`, `settings.security.manage`, `admin.protected` and `data.purge`. Confirm these stay Super Administrator-only, or record them as Administrator exceptions in doc 01.

---

## 6. Sources checked

| Source | What was taken from it |
|---|---|
| `src/modules/identity/permissions.ts` | 22 catalog modules, 54 `AdminOperation` values, `ROLE_MODULE_GRANTS`, `ROLE_OPERATION_GRANTS`, delegable operation list |
| `src/panels/admin/navigation.ts` | Real menu entries, area tabs and the module/operation rule for each tab |
| `src/server/auth/authorize.ts`, `guards.ts` | `requireModule`, `requireOperation`, `assertCanDelegate`, `assertCanAssignSystemRole` |
| `src/server/services/*.ts` | Actual checks in organization, staff, accounts, sales network, accreditation, registrations, customers, contracts, sales, payments, commissions, membership, stay points, IGP, catalog, content, audit, data cleanup |
| `docs/development/permission-matrix.md` | Approved baseline, owner rulings R4/R5 and the open D-series items |
| `docs/business-rules/01-roles.md` | Role rules, module-vs-action rule, protected roles, HR limits, 2026-12-08 Deactivate amendment |
| `docs/business-rules/03`, `04`, `05`, `07`, `08`, `09`, `12` | Citations used for delete/archive rules, registration approval, contract cancellation, receipt reversal, commission payout/clawback, membership and audit append-only; the permission matrix and code comments carry the section references |
| `docs/tasks/todo.md` Phase 4 | Owner decisions 1–7 and Step 1 scope |

**End of draft. No approval is claimed. Step 2 waits for the owner's review of this map.**

## Added on 2027-01-02
New actions are listed in the permission matrix under "Daily follow-up work and old records". The only new permission is `history.enter`. Every other new action uses an existing one.
