# AFHomes Platform — Organization Management Business Rules

> Single source of truth for the **Departments**, **Staff / Employees**, and **Roles & Permissions** modules.
> Scope: Organization Management only. Does not redefine VIP, customer, accreditation, genealogy, or Finance rules.

---

## 1. Purpose and Scope

This document defines the approved Organization Management business rules for AFHomes Platform.

It governs three independently accessible modules:

1. **Departments**
2. **Staff / Employees**
3. **Roles & Permissions**

Super Admin and Admin have full access to Organization Management. Other authorized users may receive access to one or more of these modules. All authorization must eventually be enforced by the backend, not only by hiding frontend navigation or buttons.

---

## 2. Organization Management Modules

The three modules are independently accessible and independently assigned:

- **Departments** — manage organizational departments.
- **Staff / Employees** — manage employee accounts, roles, and departments.
- **Roles & Permissions** — manage roles and module-level access grants.

A user may be granted access to any subset of these modules. Module access is not all-or-nothing across Organization Management.

---

## 3. Roles and Permission Rules

### 3.1 Module Access and Action Permissions (owner ruling R4, 2026-11-12)

Authorization has two layers:

1. **Module access controls navigation and viewing.** Granting a module lets the user open its pages and view the records within their scope. Module access alone does not let the user change anything.
2. **Actions need a separate action permission.** Entering or editing records, and every important action, each need their own action permission. Important actions include approving, verifying a payment, recording a payout, approving a refund and importing data.

This replaces the earlier rule that granting a module automatically granted every function of that module, including full CRUD. Generic per-field read, create, update and delete checkboxes remain out of scope (section 10); action permissions are named business actions, not generic CRUD toggles.

Examples:

- A user with Departments access can view departments. Creating, editing or archiving a department needs the matching action permission.
- A user with Staff/Employees access can view employee records within their scope. Creating, editing, suspending or deactivating an employee needs the matching action permission, and remains subject to protected account and approval restrictions.
- A user without Roles & Permissions access cannot view or manage roles.
- The Administrator and the Super Administrator hold every action permission (section 3.7).

### 3.2 Dynamic Roles and Multiple Roles

- Roles are dynamically manageable; authorized users may create, edit, and archive ordinary roles.
- An employee may have multiple assigned roles.
- Effective module access is the **union** of permissions granted by all active assigned roles.
- An archived role grants no active permissions, even when historical assignments still reference it.

Example:

- Role A grants Departments access.
- Role B grants Staff/Employees access.
- An employee with both roles can access both modules.

### 3.3 Bounded Role Delegation

Role assignment and delegation must be bounded. A user may assign only roles they are authorized to delegate.

### 3.4 Super Admin Protection

The Super Admin role is protected. Only a Super Administrator may create, give (assign) or remove the Super Administrator role. An Administrator cannot, and no other user may create, assign, edit, archive, or otherwise obtain protected Super Admin privileges through role management. This restriction overrides ordinary module-level CRUD access (owner follow-up ruling 4, 2026-11-12).

### 3.5 Permission Example

| Role | Departments | Staff/Employees | Roles & Permissions |
|---|---|---|---|
| HR Manager | Yes | Yes | No |
| Dept Head | Yes | No | No |
| System Admin | Yes | Yes | Yes |

An employee assigned both "HR Manager" and "Dept Head" has Departments and Staff/Employees access (union). Neither can manage roles.

### 3.6 Super Admin Full Control (owner decision, 2026-11-10)

An active account with an active Super Administrator role has **every supported module and operation permission** and system-wide record access. Department (including SSD), staff assignment, delegated grants, and team do not limit that authority. Existing document eligibility, required approvals, audit history, and protected-account safeguards still apply.

Separation-of-duties blockers do not apply to Super Admin (owner decision, 2026-11-10): a Super Administrator may (a) verify a payment submission they made themselves, (b) both request and confirm/decline the same contract cancellation, and (c) modify their own account, roles, and status. Carve-out: last-Super-Admin lockout protection still applies to everyone, including Super Administrators. Other protected-account restrictions remain in force.

### 3.7 Overriding Authority Rule (owner ruling, 2026-11-12)

> **Amended 2026-12-27:** VIP actions need two different people. See the 2026-12-27 amendment at the end.

This rule outranks every other authority statement in the business-rule documents.

- **The Administrator can do everything in the system**, except create, give or remove the Super Administrator role, which only a Super Administrator may do (section 3.4).
- **The Super Administrator has full control and no blocks** (section 3.6).
- **Both may approve their own entries.** Where a record needs entry and approval, the Administrator or the Super Administrator may do both steps. The audit history records that the same person entered and approved it.
- **Clerks enter only.** A Clerk enters and edits information but never approves.
- **Sellers view only.** IST and OST sellers view records within their scope and change nothing. The only exceptions are that a seller may start a customer draft (doc 04 §5) and may upload a payment slip photo for their own customer as proof only (doc 07). Sellers do not prepare contracts.

Settled by owner follow-up ruling 4 (2026-11-12): only a Super Administrator may create, give or remove the Super Administrator role; an Administrator cannot (section 3.4). The last-Super-Admin lockout protection stays in force.

### 3.8 Role Mapping (owner ruling R4, 2026-11-12)

| Company job | Platform role | What the role does |
|---|---|---|
| Director | Super Administrator | Full control, no blocks (sections 3.6 and 3.7). |
| Supervisor | Administrator | Checks and approves what a Clerk entered; can do everything in the system and may approve their own entries (section 3.7). |
| Clerk | Clerk (new office staff job) | Enters information; cannot approve. |
| Finance | Finance | Verifies money and records payments out. Views all reports (sales, collections, pay), view only. |
| HR | HR | Creates, activates and reactivates office staff accounts. Cannot give the Administrator or Super Administrator role and cannot manage seller accounts. |
| SVD, SSM, SM (IST) | Sales roles by designation (doc 02) | View only: their own and their team's customers, sales and pay. |
| OST | Sales role (doc 02) | View only: their own customers, sales and pay. |

A seller (IST or OST) may start a customer draft; the Clerk checks and completes it, and the Administrator approves it (doc 04 §5). A seller may also upload a payment slip photo for their own customer; it is proof only and counts only after a Clerk enters the receipt and Finance, an Administrator or the Super Administrator approves it (doc 07). Sellers do not prepare contracts: the Clerk prepares and the Administrator approves (doc 05). Sellers hold no other action permission. Team scope follows the genealogy and the field limits in doc 02 §9 and §10.

---

## 4. Departments

Departments must support:

- Creation
- Viewing
- Editing
- Archiving

Departments are dynamic, not hardcoded to a fixed list.

Each employee has **one primary department**.

Archiving a department must preserve historical references and must not silently delete associated employees or business records.

---

## 5. Staff / Employees

Authorized users with Staff/Employees module access and the matching action permission (section 3.1) may perform supported employee management operations, including:

- Create employee records
- View employee records
- Edit employee information
- Assign permitted roles
- Change an employee's primary department
- Suspend accounts
- Deactivate accounts
- Archive employee records

Protected accounts remain subject to additional restrictions (see Section 9).

Employee roles and the primary department are selected during account creation and may be edited later by authorized users.

Changes to permitted roles of an already Active employee take effect immediately, without an additional approval step.

---

## 6. Account Lifecycle and Manual Approvals

### 6.1 Account Statuses

Use these four primary account statuses:

- `Pending`
- `Active`
- `Suspended`
- `Deactivated`

- `Pending` accounts cannot access protected modules.
- `Active` accounts may log in and access their authorized modules.
- `Suspended` accounts cannot access protected modules.
- `Deactivated` accounts cannot access protected modules.

Suspension and deactivation must invalidate effective access, including existing authenticated sessions.

Archiving is a record-retention operation and must not result in continued account access. Do not introduce an additional primary account status unless explicitly approved.

### 6.2 Employee Creation and Manual Approval

- All newly created employee accounts start as `Pending`.
- This applies even when the creator is an Admin or Super Admin.
- Employee creation must not automatically activate the account.
- Only an Admin or Super Admin may approve initial employee activation, except that HR may create, activate and reactivate office staff accounts (owner answer A4, 2026-11-12). HR cannot give the Administrator or Super Administrator role and cannot manage seller accounts (owner follow-up ruling, 2026-11-12).
- Admin and Super Admin are allowed to approve employee accounts that they created themselves.
- Approval must remain an explicit manual action.
- Approved accounts become `Active`.
- If an employee account request is rejected, return it to the creator for correction and resubmission.

Because `Rejected` is not a primary account status, represent rejection as an **approval decision or review state** associated with the Pending account.

Do not introduce additional approval levels or chains.

### 6.2.1 Password Recovery (owner ruling R5, 2026-11-12; updated 2026-11-27)

A signed-in user may request a password-reset email from My Account. The link is single-use and time-limited. No password is generated, shown or stored, and the request is audited without recording the link or token (doc 12). An Administrator or Super Administrator may request a reset for another account through Staff & Access. The public Forgot Password panel remains a neutral notice; a user who cannot sign in contacts the office.

### 6.3 Employee Lifecycle (Summary)

1. Authorized user creates employee account → status `Pending`.
2. Admin/Super Admin (or HR, for office staff accounts) reviews and either approves (→ `Active`) or rejects (returns to creator for correction/resubmission; rejection recorded as approval decision on the Pending account).
3. Active employee accesses authorized modules based on union of active assigned roles.
4. Authorized Staff/Employees user may suspend or deactivate a non-protected account → access invalidated immediately.
5. Reactivation requires explicit Admin/Super Admin approval, or HR approval for an office staff account → valid existing roles restored; archived/invalid roles do not restore permissions.
6. Archiving retains the record and removes active access; no cascade deletion of historical records.

---

## 7. Suspension, Deactivation, and Reactivation

- Any authorized user with Staff/Employees module access and the suspend or deactivate action permission may suspend or deactivate non-protected employee accounts.
- Suspension and deactivation must immediately remove access to protected operations.
- Reactivation requires explicit Admin or Super Admin approval. HR may also approve the activation and reactivation of an office staff account, never an Administrator or Super Administrator account and never a seller account (owner answer A4, 2026-11-12).
- Authorized users who can suspend or deactivate employees must not automatically gain reactivation approval authority (HR's authority over office staff accounts is explicit, not automatic).
- When reactivation is approved:
  - Restore valid existing role assignments.
  - Do not require unnecessary reassignment.
  - Archived or otherwise invalid roles must not restore permissions.
  - Effective access must be recalculated.
- Preserve audit history for all status changes.

---

## 8. Archiving and Historical Integrity

> **Owner decision (2026-12-13):** every row Delete button is permanent, with a preview, type-to-confirm and a delete note, and it does not need a Testing-mode switch. This overrides the archive-only rule below for Departments, Roles, Staff and Accounts. A department deletes its own roles and leaves its staff unlinked from it. A staff member's login is deleted with the staff record. Your own login and the last active Super Administrator stay protected. Archive stays available only where a row offers it. The Data Cleanup notes keep a record without personal data.

Use archival rather than destructive deletion for records with historical dependencies. This applies to departments, employees, and roles. (Superseded for the row Delete buttons by the owner decision above.)

- Archiving a role must immediately disable permissions granted by that role.
- Historical role assignments should remain recorded for traceability.
- Archiving a department or employee must preserve relevant historical references.
- Archived employee accounts must not retain active access.
- Do not cascade-delete important historical records.

---

## 9. Protected Operations and Security

The following restrictions override ordinary module access and action permissions:

- Super Admin role protection
- Protected account restrictions
- Bounded role delegation
- Activation approval by the Admin/Super Admin, or by HR for office staff accounts
- Reactivation approval by the Admin/Super Admin, or by HR for office staff accounts
- Backend authorization enforcement
- VIP document printing: active Super Administrators may preview, print and download Reservation Agreements, VPCAFs and VIP Grants regardless of department, staff assignment, delegated permissions or team. All other users need an active role grant for `vip-documents.print`; it is an editable role setting, not tied to an IMS/SMD job restriction. Existing document eligibility safeguards and record-level checks still apply; Super Administrators have system-wide record scope (doc 06 §8).
- Audit logging

Module access must not allow users to bypass these restrictions. Document these as system integrity and security constraints, not as separate CRUD permission toggles.

---

## 10. Deferred / Out-of-Scope Features

Do not introduce in v1.0:

- Individual Create/Read/Update/Delete permission checkboxes
- Advanced own/team/all visibility scope configuration
- Cross-department approval workflows
- Multi-level employee approval chains
- Complex policy builders
- Fine-grained per-field permission controls

These features are intentionally deferred. Do not reintroduce them through assumptions from the legacy platform.

---

## 11. Acceptance Criteria

The document establishes that:

- Organization Management has three modules.
- Module access controls navigation and viewing only; entering, editing and important actions need separate action permissions (owner ruling R4, 2026-11-12).
- No generic per-field CRUD permission toggles exist.
- The Administrator can do everything; the Super Administrator has no blocks; both may approve their own entries, and the audit history shows it (owner ruling, 2026-11-12).
- Clerks enter only; sellers view only, except that a seller may start a customer draft and upload a payment slip photo (proof only) for their own customer.
- A signed-in user can request a self-service password-reset email; an Administrator or Super Administrator can request a reset for another account.
- Multiple roles are supported.
- Role assignments are bounded.
- Super Admin is protected: only a Super Administrator may create, give or remove the Super Administrator role; an Administrator cannot.
- Super Admin holds the union of every role's module and operation grants, including all Finance work (owner decision, 2026-11-10).
- Every newly created employee account requires manual approval.
- Admin/Super Admin self-approval is allowed.
- Rejected accounts can be corrected and resubmitted.
- Authorized Staff/Employees users can suspend or deactivate non-protected accounts.
- Only Admin/Super Admin, or HR for office staff accounts, can approve reactivation.
- Existing valid roles are retained on reactivation.
- Archived roles immediately stop granting permissions.
- Historical records are preserved.
- Advanced authorization and approval workflows remain deferred.

---

## 12. Open Questions

- The exact list of action permissions per module, and which of them the Clerk and Finance roles hold, is tracked in `docs/development/permission-matrix.md`.

---

## Completion Report

- **File created/updated:** `docs/business-rules/01-roles.md`
- **Sections included:** Purpose and scope; Organization Management modules; Roles and permission rules; Departments; Staff/Employees; Account lifecycle and manual approvals; Suspension, deactivation, and reactivation; Archiving and historical integrity; Protected operations and security; Deferred/out-of-scope features; Acceptance criteria; Open questions.
- **Confirmation:** All approved business rules represented (module-level authorization, multiple roles, bounded delegation, Super Admin protection, manual approval with self-approval, rejection as review state, suspension/deactivation/reactivation rules, archival and historical integrity, deferred features).
- **Unresolved ambiguity:** None.
- **Changes made:** Documentation only. No code, database, Git, or deployment changes.
## Owner rulings amendment (2026-11-12, rounds R4–R5 and authority rule)

These rulings take precedence over earlier text in this document where they differ.

1. **Overriding authority rule.** The Administrator can do everything in the system. The Super Administrator has full control and no blocks. Both may approve their own entries, and the audit history shows that the same person entered and approved. Clerks enter only. Sellers view only (section 3.7). This supersedes the R4 answer that the Administrator never approves their own entry.
2. **Role mapping (R4).** Director = Super Administrator. Supervisor = Administrator. Clerk is a new office staff job that enters information but cannot approve. Finance verifies money and pays (section 3.8).
3. **Sellers view only (R4).** SVD, SSM and SM see their own and their team's customers, sales and pay. OST sees only their own. The exceptions are the seller customer draft (doc 04 §5) and the seller payment-slip upload (follow-up item 2; doc 07).
4. **Modules for viewing, action permissions for changes (R4).** Module access controls navigation and viewing. Entering, editing and important actions (approve, verify payment, payout, refund, import) each need a separate action permission (section 3.1). This replaces the former rule that a module grant gives every function of the module.
5. ~~**Forgotten passwords (R5).** Until real authentication exists, an Administrator issues a temporary password; an email reset waits for real authentication (section 6.2.1).~~ **Updated 2026-11-27.** A signed-in user may request a self-service password-reset email from My Account. An Administrator or Super Administrator may request a reset for another account. No password is generated, shown or stored; the request is audited (section 6.2.1; doc 12).
6. ~~**Open.** (Superseded, owner ruling 2026-11-12: settled by follow-up item 1.) Whether the Administrator may assign or remove the Super Administrator role is not settled; section 3.4 stays in force until the owner decides.~~ **Settled 2026-11-12 (follow-ups, item 1 below).**

## Owner rulings amendment (2026-11-12, follow-ups)

These rulings take precedence over earlier text in this document where they differ. Item numbers are kept as first cited; the master follow-up list is in `docs/implementation/decision-register.md`.

1. **Super Administrator role.** Only a Super Administrator can create, give or remove the Super Administrator role; an Administrator cannot. Otherwise the Administrator can do everything (sections 3.4 and 3.7). This closes the former open question in section 12.
2. **Seller payment slip.** A seller may upload a payment slip photo for their own customer. It is proof only and counts only after a Clerk enters the receipt and Finance, an Administrator or the Super Administrator approves it (sections 3.7 and 3.8; doc 07).
3. **Contracts.** Sellers do not prepare contracts. The office (Clerk) prepares the contract and the Administrator approves it (section 3.8; doc 05).
24. **HR.** HR can create, activate and reactivate office staff accounts (reactivation confirmed by owner answer A4, 2026-11-12), but cannot give the Administrator or Super Administrator role and cannot manage seller accounts (sections 3.8 and 6.2).
25. **Finance reports.** Finance can view all reports (sales, collections, pay), view only (section 3.8).

## Owner decision amendment (2026-11-16, UI21)

1. **Customer Look Up (staff only).** The Super Administrator, Administrator, Clerk and Finance may look up an active VIP card in the staff application (operation `customers.lookup`). Sellers do not hold it. There is still no public customer or card lookup (doc 04 section 13).

**GSD front-desk prototype.** GSD may verify active membership by name in Customer Look Up. To earn or redeem points, GSD scans the QR presented by the cardholder. GSD may submit the purchase for review, record a configured reward use or handle a stay booking for that scanned cardholder. GSD has no bill or payment approval access. The GSD counter prototype was retired with the mock layer on 2026-11-26 (doc 10 amendment). The GSD role remains a development-only identity; live use requires separate authorization.

## Owner ruling amendment (2026-11-27, password recovery)

This amendment supersedes the interim temporary-password wording in section 6.2.1, the matching acceptance-criteria bullet, and R5 item 5.

1. **Signed-in self-service reset.** A signed-in user may request a password-reset email from My Account. The link is single-use and time-limited. No password is generated, shown or stored, and the request is audited without recording the link or token (doc 12).
2. **Administrator-initiated reset.** An Administrator or Super Administrator may request a reset for another account through Staff & Access. The target receives the reset email; the requester never sets or sees the password. Protected-account restrictions and the last-Super-Admin lockout protection remain in force.
3. **Signed-out recovery.** The public Forgot Password panel remains a neutral notice and must not reveal whether an email exists. A user who cannot sign in contacts the office.

## Owner ruling amendment (2026-12-06, starting password)

This amendment changes items 1 to 2 above for **new** logins only; the reset emails stay for existing accounts.

1. **Starting password.** When a seller (Add IST or OST, new individual) or a staff member with an account is created, the creator types a starting password of 12 to 128 characters and confirms it. The platform passes it to the sign-in service only: it is never stored by the platform, shown again, logged or written to audit.
2. **First sign-in.** A person signing in with a starting password sees a change-password screen first (current, new and confirm password) and nothing else works until it is done. After a successful change the session ends and the person signs in again with the new password. The change is audited without the password (doc 12).
3. **Not covered.** Registration approval of an online OST application and existing accounts keep the password-reset email. A staff account still starts Pending and cannot sign in until it is activated.

## Owner decision amendment (2026-12-08, special permissions on department roles)

A department role normally confers modules only (section 3.1). The owner added one exception: a Super Administrator or Administrator can tick a **special permission** on a department role. The first one is **Payout Early** (`commission.payout.early`, doc 08 amendment of 2026-12-08). It is stored with the role's grants as `op:commission.payout.early`, takes effect only while the staff member, role and department are active, and can be handed on only by an account that holds it. No other operation can be given to a department role this way.

## Owner decision amendment (2026-12-08, Sales Network Deactivate and seller accounts)

1. **Account status stays separate.** Suspending or deactivating a sign-in account remains an Organization Management action under sections 6 and 7. It needs the Staff Access module and the matching action permission. HR may reactivate office staff accounts only, never seller accounts.
2. **Sales Network Deactivate, one button by role.** A team leader (SVD, SSM or SM) changes the seller's member status only. The member stops taking new sales and sponsoring; the sign-in stays on for viewing. An Administrator or Super Administrator also turns off the seller sign-in when the account has no other active office role. A login that also carries another active office role keeps that office access.
3. **Reactivation.** Only an Administrator or Super Administrator may reactivate a seller through Sales Network. Reactivation restores the member and the seller sign-in only when the same member action had deactivated the account. An account deactivated for another reason is not turned on by this action.
4. **Server gate.** The server enforces the role and account rules; hiding a button is never enough.

## Owner decision amendment (2026-12-09, Super Administrator permanent delete)

1. **Super Administrator only.** The permanent delete is a Super Administrator-only permission and can never be delegated to another role. The Administrator does not get it.
2. **Permanent Delete switch (owner decision, 2026-12-14).** Off by default. Only an active Super Administrator may enable it in Settings → Data Cleanup. The server blocks permanent record deletion, Audit Logs deletion, and removal of delete notes while off.
3. **Scope.** Customers, audit logs by filter, single receipts or sales, sales network members, staff with their accounts, departments, roles, accounts, card levels with their products, products, outlets, list entries and IGP units or lots (owner decision, 2026-12-13). Delete notes remain readable while off; their removal follows rule 12.
4. **Safety.** A preview and a typed confirmation are required. Your own login and the last active Super Administrator stay protected. Where a record is in use (for example a product used by a contract or sale), the delete is refused and the record should be deactivated instead.

## Owner decision amendment (2026-12-09, role access by action)

This amendment adds a CRUD grid to every role. The approved per-module action map is `docs/implementation/role-actions.md` (owner approval, 2026-12-09). It supersedes section 3.1's "generic CRUD checkboxes remain out of scope" sentence for the four boxes described here; named approvals stay separate.

1. **Four boxes per module: View, Create, Edit, Delete.** View opens the module's list and detail screens inside the person's record scope. Create adds a record. Edit changes a record and its normal non-approval state changes. Delete is the module's safe removal action only: archive, cancel, void or deactivate, as the map and the business rules allow. Delete never erases a record. No View hides the page and its menu entry. Create, Edit and Delete need View; any one of them implies it.
2. **Every role gets the grid.** Built-in roles (Super Administrator, Administrator, HR, Finance, Clerk, GSD, SVD, SSM, SM and OST) and department roles are set per module and action. The grid is stored as `crud:<module>:view|create|edit|delete` grants.
3. **Day one keeps today's access.** Each built-in role starts with its current module and operation grants converted to boxes (`ROLE_MODULE_GRANTS` plus `ROLE_OPERATION_GRANTS`). An operation that performs a Create, Edit or Delete action ticks that box; a special permission stays a separate checkbox. No access is added or removed by the conversion itself.
4. **Approvals are special permissions, not Edit.** Approve, verify, confirm, pay, payout, clawback, refund, write-off, sign-off, import and export stay named operations and remain on `requireOperation`. Edit never means Approve. On built-in roles these approvals are editable checkboxes too.
5. **Rule-required approvals need an active holder.** The proposed rule-required set is `contracts.approve`, `finance.verify`, `finance.refund`, `customers.approve`, `membership.activate`, `commission.approve`, `commission.payout` and `commission.clawback.collect`. The server warns when a save would leave one of them with no active holder; the editor may confirm the warning and save. The exact rule-required set and the five operations still marked "owner decision" in the map stay open until the owner decides them.
6. **Super Administrator is locked and always full.** Its role cannot be edited, its grants are never stored, and every View, Create, Edit and Delete check answers true. `data.purge` and `admin.protected` stay Super Administrator-only and non-delegable.
7. **Who may edit role access.** The Super Administrator may edit every other role. The Administrator may edit every role except the Super Administrator and the Administrator. Nobody may give a module action or a special permission they do not hold themselves. The server enforces this through `assertCanDelegate`; hiding a checkbox is never enough.
8. **Storage and effect.** Department roles keep their grants in `DepartmentRole.moduleIds`. Built-in role grids live in the new `SystemRoleAccess` table (role key, grants, version, updated by and at). With no saved row, the code defaults apply. A saved change takes effect on the person's next request; no sign-out is needed.
9. **Audit.** Saving a built-in role grid writes an audit event with the old and new boxes. Saving a department role keeps its existing role-created, role-updated and role-deleted audit events and now records the action grants with them.
10. **Server gate.** The server checks the matching action on every create, edit and delete path, and View on every list and detail read. Hiding a button never authorizes anything. Record scope (`sales.viewOwn`, `sales.viewTeam`, `commission.viewOwn`, `commission.viewTeam`, `customers.viewOwn`, `customers.viewDownline`), the active staff, role and department chain, and the existing operation checks are unchanged.
11. **Open items stay open.** The nine open questions in `docs/implementation/role-actions.md` section 5 are not decided by this amendment. They stay as listed until the owner answers them.

## Owner decision amendment (2026-12-09, HR role access)

The HR role does not grant access to the Roles screen or permission to edit role access. HR keeps its existing authority to manage office staff accounts as defined in sections 3.8 and 6.2.

## Owner decision amendment (2026-12-16, dynamic roles and Super Administrator approval)

This amendment supersedes earlier statements that fixed particular permissions to a job role (including the IMS/SMD-only VIP printing restriction) while retaining workflow, payment, audit, protected-account and last-Super-Administrator safeguards.

1. **All roles are dynamic.** Built-in and department roles start from business-rule defaults, but an authorized editor can change module View, Create, Edit and Delete boxes, special permissions, and record scope. The locked Super Administrator role always has every supported module, operation and system-wide record access and is never stored or edited.
2. **Editable record scope.** Own, team, downline and all-record visibility is stored as `sales.viewOwn`, `sales.viewTeam`, `sales.viewAll`, `customers.viewOwn`, `customers.viewDownline`, `customers.viewAll`, `commission.viewOwn`, `commission.viewTeam` and `commission.viewAll`. Defaults preserve the previous visibility rules. Granting View does not widen record scope.
3. **Who may change access.** Only a Super Administrator may assign or remove `organization.roles.access.manage` and `organization.roles.scope.manage`. `data.purge` and `admin.protected` remain Super Administrator-only and cannot be assigned to another role. A role holding either access-management operation can open the Roles screen for that purpose.
4. **Delegated changes need approval.** A non-Super editor's change to another role's permissions or record scope is stored as a pending request; the role keeps its current settings until an active Super Administrator approves it. Rejection changes nothing. A delegated editor cannot edit a role assigned to them, change access-management authorities, or grant a permission or scope they do not hold themselves.
5. **Super Administrator changes are immediate.** A Super Administrator's direct role edit applies without a second approval. An approved request applies to users on their next request; no sign-out is required.
6. **Stale or unauthorized requests are refused.** Approval is refused if the role changed after submission or the requester no longer has the required active authority. The request must be rejected and a fresh proposal submitted.
7. **Department roles.** Only a Super Administrator creates, activates or deactivates a role. A delegated editor's module/permission/scope change to an existing department role follows the same pending-approval flow. All supported non-Super-only operations and module actions may be stored on department roles within the editor's authority.
8. **Audit.** Proposal, approval, rejection and direct role updates record actor, target and before/after grants in the organization audit history. Applied priorities and UI presentation continue to follow the server's effective grants; if saved role settings cannot be read, non-Super access fails closed rather than falling back to permissive defaults.

## Owner decision amendment (2026-12-16, System and Custom roles; departments have no access control)

1. **Roles grant access; departments only organize staff.** There are two role types: **System** roles (the preconfigured Administrator, Finance, HR, Clerk and seller roles with editable business-rule defaults) and **Custom** roles created by authorized users. Both are assigned directly to accounts. Moving a staff member to another department never grants or removes access.
2. **Legacy department roles are retired.** Department-role grants are not part of role-based access. Existing localhost department-role test records are removed together with their staff links and pending requests; accounts, departments, System role settings and unrelated records stay.
3. **Separate assignment permission.** `organization.roles.assign.request` governs manual account role assignment and removal requests. Super Administrators may grant or remove management permissions only; it is separate from permission to edit what a role grants or its record scope.
4. **Super Admin approval for assignments.** A Super Administrator's manual assignment or removal applies immediately. Any other account's request stays pending and does not change access until an active Super Administrator approves it. The request is refused if it became stale or the requester lost authority.
5. **Initial and workflow assignments also wait.** Non-Super role assignments made during staff/account setup, Sales Network changes or seller accreditation are recorded as workflow-originated pending approvals. The workflow record (staff, account, seller, accreditation) may still be created, but no system or custom role access takes effect until Super Administrator approval. Super Administrator changes apply directly.
6. **Custom roles stay bounded.** A delegated editor can propose Custom roles only within their own permissions and record scope, cannot grant management authority or Super-only operations, and cannot edit roles assigned to themselves. Custom role changes follow the same Super Administrator approval flow as System roles.

## Owner decision amendment (2026-12-27, member portal stage 1)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. This amendment takes precedence over earlier text in this document only where they differ. Design: `docs/implementation/member-portal/README.md`.

1. **New operation.** `membership.app-code` lets a person give a member the one-time code that opens the member app. Finance, Administrator and Super Administrator hold it by default.
2. **The role is checked too.** The server also requires an active Finance, Administrator or Super Administrator role, so giving the operation to another role does not let that role give codes.
3. **ID check.** The person giving the code confirms that they checked the member's valid ID in person.
4. **The member PIN is separate.** Members choose their own PIN. Staff never see it and cannot set it; a new code turns the old PIN off. The staff password reset rules do not apply to it.

## Owner decision amendment (2026-12-27, member portal stage 2)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. This amendment takes precedence over earlier text in this document only where they differ. Design: `docs/implementation/member-portal/README.md`, section "Stage 2".

1. **No new operation.** Scanning a card needs `customers.lookup`. Entering a bill, and saving a member's receipt as a bill, need `stay-points.enter`. Declining a bill or a receipt needs `stay-points.approve`.
2. **GSD.** A scanned card code opens only that card and only for entering one bill, so GSD can record a purchase without access to other records. GSD stays a development-only identity; live use still needs separate authorization.

## Owner decision amendment (2026-12-27, VIP cards, Stay Points and counters)

This amendment takes precedence over earlier text in this document where they differ. It is **approved but not yet built**: the application behaves as before until the matching phase of `docs/tasks/vip-plan.md` is built and released. It authorizes no code, migration or release.

1. **Two people for VIP actions (exception to section 3.7).** For waivers, points corrections, card replacement, payment or due-date fixes, extra card years, registered contact changes and upgrade point credits, the person who requests cannot approve. Only the Super Administrator may do both, with a written reason. Both steps are audited.
2. **Section 3.7 is unchanged** for receipts, resort bills, sales, contracts and every other record not named in item 1.
3. **Counter roles.** VIP Officer, cashier, supervisor and accounting are roles set up on the Roles screen (Custom roles). A VIP Officer approves a privilege and handles no cash; a cashier collects and cannot approve. One person cannot do both on one transaction.
4. **Delegable permissions.** New VIP permissions can be given to Custom roles. Which roles hold each approval permission by default is set when the phase is built.
