# AFHomes Platform — Role, Module, Operation, and Record-Scope Permission Matrix (PROPOSAL)

**Status: PARTIALLY APPROVED — SCOPED BASELINE; OWNER DECISIONS OF 2026-11-12 APPLIED (section 1.2); REMAINING DECISIONS PENDING (section 17)**

This is an internal engineering specification. It is not an approved business policy and must not be rendered in the application UI. No code changes are included.

---

## 1. Purpose and Current Approval Status

This document records the original access-control proposal and subsequent owner rulings. The [business rules](../business-rules/01-roles.md) govern approved permissions. Check the [current module grants](../../src/modules/identity/permissions.ts) and API authorization when verifying what the app allows today.

---

## 1.1 R3 Approved Baseline and Corrections

R3 reconciles the matrix with the approved scoped baseline. Key corrections:

- R3-01: Personal commission viewing (IST/OST) is separate from Finance commission administration.
- R3-02: Sales Management view scopes (own/team) are distinct from create/approve/cancel/confirm.
- R3-03: Customer own/downline viewing is distinct from global Customer Management.
- R3-04: HR has Departments and Staff/Employees; protected account/role operations remain separate.
- R3-05: Finance reporting is limited to Finance-specific reporting.
- R3-06: Admin product/contract operations are limited to documented product/contract administration.
- R3-07: ~~Public Customer Lookup and~~ Public IST/OST Verification ~~are~~ is an active public boundary, not a disabled module. *Public Customer Lookup was removed from scope by owner ruling R11 (2026-11-12; doc 11 §21).*
- R3-08: Confirmed Deny is used only for source-backed restrictions; undocumented grants are Unresolved.
- R3-09: Module inventory counts operational modules, public boundaries, and disabled modules separately.
- R3-10: SVD/SSM/SM are IST designations; no new genealogy relationships are introduced.
- R3-11: Super Admin and Admin share approved Organization Management; protected Super Admin operations remain distinct.
- R3-12: VIP customer self-service is documented separately from sales roles.

Approved module baseline (R3): Super Admin/Admin = Dashboard, Organization, Accounts, VIP Products; HR = Dashboard, Organization; Finance = Dashboard, Finance; SVD/SSM/SM/IST/OST = Dashboard, Sales Network. Extended by the owner decisions of 2026-11-12 (section 1.2). All other modules remain Unresolved/denied.

## 1.2 Owner Decisions (2026-11-12, round R4, round R5 and the overriding authority rule)

Recorded in `docs/business-rules/01-roles.md` §3.1, §3.7 and §3.8. They take precedence over earlier text in this proposal.

- **Authority rule.** The Administrator can do everything in the system. The Super Administrator has full control and no blocks. Both may approve their own entries; the audit history shows the same person entered and approved. Clerks enter only. Sellers view only.
- **Role mapping.** Director = Super Administrator. Supervisor = Administrator. Clerk = new office staff job that enters but cannot approve. Finance = Finance (verifies money, pays).
- **Sellers view only.** SVD, SSM and SM see their own and their team's customers, sales and pay; OST sees only their own. Exception: a seller (IST or OST) may start a customer draft, which the Clerk completes and the Administrator approves (`04` §5).
- **Modules for viewing, action permissions for changes.** Module access controls navigation and viewing. Entering, editing and important actions (approve, verify payment, payout, refund, import) each need a separate action permission. This replaces `01` §3.1's former rule that a module grant gives every function.
- **Every operation in section 6** is also allowed to the Administrator and the Super Administrator, whatever role the line names.

## 2. Canonical Role Inventory

| Role | Source | Notes |
|---|---|---|
| Super Administrator | `01` §3.4, §3.6, §3.7, §3.8, §6.2, §7, §9 | The company's Director. Protected role; full control, no blocks; may approve own entries (audited) |
| Administrator | `01` §3.5, §3.7, §3.8, §6.2, §7 | The company's Supervisor. Can do everything in the system; may approve own entries (audited) |
| Clerk | `01` §3.7, §3.8 | Office staff job (2026-11-12). Enters information; never approves |
| HR | `01` §3.5 | Departments + Staff/Employees; no Roles & Permissions |
| Finance | `07` §4, §5.3, §21 | Payment verification, refunds, reversals, reconciliation |
| Authorized Staff | `01` §3.1–3.2 | Explicitly assigned module access only |
| SVD | `02` §2.1, §9.1, §9.6 | IST designation; top Sales Network node; view only (own and team) |
| SSM | `02` §2.1, §9.2, §9.6 | IST designation; reports to SVD; view only (own and team) |
| SM | `02` §2.1, §9.3, §9.6 | IST designation; reports to SSM; view only (own and team) |
| IST | `02` §2.1 | Internal Sales Team with SVD/SSM/SM designation |
| OST | `02` §2.2, §9.4, §9.6 | Outsourcing Sales Team; view only (own) |

---

## 3. Active and Disabled Module Inventory

Active areas: Dashboard (neutral landing), Organization Management (Departments, Staff/Employees, Roles & Permissions), Sales Network, IST/OST Accreditation, Customer Management, Customer Export, VIP Products, Payment Schemes & Contracts, Sales Management, Finance & Payments, Commission Management, VIP Membership, VIP Card Issuance, Stay Points, Reports & Analytics, Sales Performance, Audit Logs & Governance, Public IST/OST Verification. The Public Website CMS is deferred (owner ruling R11, 2026-11-12). Public Customer Lookup is removed from scope (owner ruling R11, 2026-11-12; doc 11 §21).

Redemption: staff QR/Stay Points prototype retired (2026-11-26); live use separately unauthorized. Services: disabled (`10` §17, `09` §21).

---

## 4. Permission Status Legend

- **A** — Confirmed Allow (source-backed)
- **D** — Confirmed Deny (source-backed restriction)
- **U** — Unresolved (insufficient/conflicting evidence)
- **X** — Disabled (module inactive regardless of role)

Runtime behavior must fail closed for U.

---

## 5. Module-Level Role Matrix

| Module | Super Admin | Admin | HR | Finance | Staff | SVD | SSM | SM | IST | OST |
|---|---|---|---|---|---|---|---|---|---|---|
| Dashboard (landing) | A | A | A | A | A | A | A | A | A | A |
| Organization – Departments | A | A | A | D | U | D | D | D | D | D |
| Organization – Staff/Employees | A | A | A | D | U | D | D | D | D | D |
| Organization – Roles & Permissions | A | A | D | D | U | D | D | D | D | D |
| Sales Network | A | A | D | D | U | A | A | A | A | A |
| IST Accreditation | A | A | D | D | U | D | D | D | D | D |
| OST Accreditation | A | A | D | D | U | D | D | D | D | D |
| Customer Management | A | A | D | U | U | A | A | A | A | A |
| Customer Export | A | A | D | U | U | D | D | D | D | D |
| VIP Products | A | A | D | U | U | D | D | D | D | D |
| Payment Schemes & Contracts | A | A | D | U | U | D | D | D | D | D |
| Sales Management | A | A | D | U | U | A | A | A | A | A |
| Finance & Payments | A | A | D | A | U | D | D | D | D | D |
| Commission Management | A | A | D | A | U | A | A | A | A | A |
| VIP Membership | A | A | D | U | U | D | D | D | D | D |
| VIP Card Issuance | A | A | D | U | U | D | D | D | D | D |
| Stay Points | A | A | D | U | U | D | D | D | D | D |
| Reports & Analytics | A | A | D | A | U | U | U | U | U | U |
| Sales Performance | A | A | D | A (view only) | U | U | U | U | U | U |
| Audit Logs & Governance | A | A | D | U | U | D | D | D | D | D |
| Public Customer Lookup (removed, owner ruling R11) | X | X | X | X | X | X | X | X | X | X |
| Public IST/OST Verification | X (internal) | X | X | X | X | X | X | X | X | X |
| Public Website CMS | U | U | D | D | U | D | D | D | D | D |
| Redemption | X | X | X | X | X | X | X | X | X | X |
| Services | X | X | X | X | X | X | X | X | X | X |

Owner decisions of 2026-11-12 applied to this table (doc 01 §3.1, §3.7, §3.8):

- Super Admin and Admin: A for every active module (overriding authority rule). Public Website CMS stays U (D8).
- Sales roles (SVD, SSM, SM, IST, OST): module access is view only. Customer Management, Sales Management and Commission Management are A for viewing within record scope (own for OST; own and team for SVD, SSM, SM), plus starting a customer draft (doc 04 §5). Accreditation management is D; a seller sees their own accreditation status on the dashboard (doc 03 §5.5, §9.1).
- Finance: Sales Performance is a view-only report (follow-up 25, D5), the same grant as Reports & Analytics.
- Finance & Payments for sellers stays D at module level. The one seller action in that area is uploading a payment slip photo for their own customer (proof only, follow-up 5; section 6); it is an action permission, not module access.
- Staff column: the Clerk is an office staff job that enters but never approves. Which modules a Clerk holds is assigned by role (doc 01 §3.2) and stays U here.

Sources: `01` §2, §3, §9; `02` §9, §10; `07` §4, §5.3, §21; `08` §§5–8; `11` §8, §15; `12` §10; `10` §19; `09` §22.

---

## 6. Operation-Level Permissions

Every operation below is also allowed to the Administrator and the Super Administrator (owner authority rule, 2026-11-12), except that only a Super Administrator may create, give or remove the Super Administrator role (`01` §3.4). Sellers hold no change operation except starting a customer draft and uploading a payment slip photo (proof only) for their own customer. Clerks hold entry operations only, never approvals.

### Finance & Payments (`07`)
- Upload a payment slip photo (proof only): IST/OST for their own customers (A, `07` §5.1, owner follow-up ruling 2026-11-12). It counts only after a Clerk enters the receipt and Finance, Admin or Super Admin approves it.
- Enter a receipt: Clerk, Admin, Super Admin (A, `07` §5.1). Sellers: D.
- Upload/replace payment proof: submitting actor (U).
- Review submitted payments: Finance (A).
- Verify (approve) a receipt: Finance, Administrator, Super Administrator (A, `07` §5.2).
- ~~Sign off a history import batch (receipts marked "Approved (imported)"): Admin or Super Admin, once per batch (A, `07` §20).~~ Superseded on 2026-12-13: spreadsheet receipt import and batch sign-off are retired; a separately authorized staff history-entry workflow will define its own single approval per batch.
- Reject/return for correction: Finance (A).
- Approve/execute refunds: Finance (A, `07` §5.3).
- Execute reversals: Finance (A).
- Reconciliation: Finance (A).
- View complete Finance reports: Finance (A, `07` §22).
- View permitted payment history: Staff/IST/OST for own/authorized customers (U scope).

### Commission Management (`08`)
- View personal commissions: IST/OST (A, `08` §6, §8.3).
- View team commissions: SVD/SSM/SM (A, record-scoped; owner ruling R4, 2026-11-12: leaders see their team's pay).
- Maintain dated DSC/DRI position rate periods and set or remove a seller-specific approved override: Admin or Super Admin, future issuances only, logged (A, `08` §9.1–9.2). The period covering the issuance date applies unless an approved override exists, and the rate is frozen on the sale at VIP Number or IGP Series Number issuance; Finance does not type percentages.
- Review eligibility: Finance (A).
- Approve commissions: Finance (A, `08` Decision 1).
- Apply holds: system automatic; Finance manual resolution (A).
- Record payout: Finance (A, Decision 7).
- Pay a released commission early (`commission.payout.early`): Finance, Administrator, Super Administrator, and any department role a Super Administrator or Administrator grants it to (owner decision 2026-12-08; `08` amendment).
- View payout history: Finance (A).

### Sales Network (`02`)
- View own sales: SVD/SSM/SM/IST/OST (A, §9).
- View team/downline sales: SVD/SSM/SM (A, §9.1–9.3).
- Enter a new seller: Clerk, Admin, Super Admin (A, §4, `03` §9.1). Sellers: D.
- Approve a new seller: Admin or Super Admin, including their own entry (A, `03` §9.1).
- Review public OST applications (approve, return to fix, reject): Admin or Super Admin; Clerk may check and complete (A, `03` §9.2).
- Transfer team: Admin or Super Admin (A, §6).
- Convert IST/OST: Admin or Super Admin (A, §7).
- Promote/demote IST: Admin or Super Admin (A, §8).

### Organization Management (`01`)
- Departments CRUD: Super Admin/Admin (A); HR (A, §3.5); Dept Head view only (U).
- Staff/Employees CRUD: Super Admin/Admin (A); HR (A, §3.5).
- Role assignment: Super Admin/Admin (A); bounded delegation (§3.3). Create, give or remove the Super Administrator role: Super Admin only; Admin D (§3.4).
- Account activation: Admin/Super Admin (A, §6.2); HR for office staff accounts only, never sellers and never with the Admin or Super Admin role (A, follow-up ruling 2026-11-12).
- Suspension/deactivation: Staff/Employees access plus the matching action permission (A, §3.1, §7).
- Issue a temporary password (interim, until real authentication): Admin or Super Admin (A, §6.2.1).
- Reactivation approval: Admin/Super Admin (A, §7); HR for office staff accounts only, never seller, Administrator or Super Administrator accounts (A, owner answer A4, 2026-11-12).

### Accreditation (`03`)
- Enter accreditation records: Clerk, Admin, Super Admin (A, §9.1).
- Approve and change approved seller records (renewal, date correction, status): Admin or Super Admin (A, §5.3, §6, §9.1).
- View own accreditation: IST/OST (A).

### Customer Management (`04`)
- Start a customer draft: IST/OST for own customers; Clerk, Admin, Super Admin (A, §5).
- Complete and submit a registration: Clerk, Admin, Super Admin (A, §5, §10).
- Approve a registration: Admin or Super Admin, including their own entry (A, §5).
- View own customers: IST/OST (A, `02` §10).
- View downline customer names (limited): SVD/SSM/SM (A, `02` §10.2).

### VIP Products/Contracts (`05`)
- Manage products: Admin (A, §10).
- Prepare contracts: Clerk (office), Admin, Super Admin (A, `05` §11). Sellers (IST/OST): D (owner follow-up ruling 2026-11-12).
- Approve finalization: Admin (A, §10).
- Approve Non-Standard terms: Admin approves, then Finance confirms; only the Super Admin may do both steps alone (A, `05` §10.2).

### VIP Membership/Stay Points (`09`)
- View own membership/points: customer (A).
- Manage products/entitlements: Admin (A, `09` §22).
- Finance reconciliation: Finance (A, `09` §22).
- Tranche release (Annual Welcome Gift): system, on the tranche due date when the period's Qualifying Spend meets the tier minimum (A, `09` §12).
- Enter resort bills: Clerk, Finance, Admin, Super Admin; approve: Finance, Admin, Super Admin (A, `09` §11).

### Audit Logs (`12`)
- Activity (approved notification plan): authenticated users can see their own eligible business activity. Sales managers can see eligible actions by their continuously supervised downline; Administrators can see eligible staff, sales, system, and public-submission activity subject to existing area and record permissions. Super Administrators retain oversight. No peer Administrator alerts, and no Super Administrator actions are visible to non–Super Administrators.
- Security and Compliance: Super Administrators and Administrators with an explicit oversight permission. Even with that permission, ordinary Administrators do not see Super Administrator actions. These are target rules; this section does not itself grant runtime access.
- Modify audit history: D for all ordinary roles (A, §9).

### Public CMS (`11`/project)
- Content management: U (no canonical role assignment found).

---

## 7. Record-Level Scopes

- Own records: IST/OST personal sales and customers (A, `02` §9.4, §10.1/10.3).
- Direct downline: SVD/SSM/SM authorized descendants (A, `02` §9.1–9.3).
- Genealogy branch: SVD entire branch; SSM/SM scoped (A, `02` §9).
- Upline view-only: SSM/SM/OST see actual upline chain (A, `02` §9.2–9.4).
- Department records: HR/Dept Head scoped (U exact).
- Financial records: Finance appropriately authorized (U scope details).
- Audit records: authorized personnel only (U).
- ~~Public lookup: only eligible Active VIP Membership, masked (A, `04`).~~ **Superseded (owner ruling, 2026-11-12):** there is no public card or customer lookup (R11; `11` §21).
- Public accreditation: exact AA number, active only, no public Valid Until for either class, and staff screens keep it (A, `03`).

Historical attribution must be preserved on transfers/conversions (`02` §6.3, §7.1).

---

## 8. Administrative Role Separation

- Super Admin: protected role; full Organization Management (`01` §3.4, §9); manual approval authority (`01` §6.2, §7).
- Admin: can do everything in the system (`01` §3.7, owner ruling 2026-11-12). Only a Super Admin may create, give or remove the Super Admin role; the Admin cannot (`01` §3.4, owner follow-up ruling 2026-11-12; D10).
- Domain approvals (Finance verification, commission payouts) are held by Finance and also by the Admin and the Super Admin (authority rule); both may approve their own entries, and the audit history shows it.
- Admin status alone does not grant silent audit modification (`12` §9).

---

## 9. HR and Staff Permission Boundaries

- HR: Departments + Staff/Employees; no Roles & Permissions (`01` §3.5).
- Dept Head: Departments only (`01` §3.5).
- Staff: explicit assigned module access only; no universal access (`01` §3.1–3.2). Module access is view only; changes need action permissions (`01` §3.1).
- Clerk: enters information; never approves (`01` §3.7, §3.8).
- Sensitive personnel info restricted (`01` §9).
- Account approval/reactivation: Admin/Super Admin; HR for office staff accounts only (`01` §6.2, §7; owner answer A4).

---

## 10. Sales Network Permissions

- SVD: entire authorized branch, own sales, descendant sales, full branch genealogy (`02` §9.1).
- SSM: own + SM/OST descendants, parent SVD view-only (`02` §9.2).
- SM: own + OST descendants, parent SSM/SVD view-only (`02` §9.3).
- IST: Sales Network permissions by designation; not automatically in OST genealogy (`02` §2.1).
- OST: own sales, own customers, actual upline chain view-only; no unrelated sellers (`02` §9.4).
- Designation changes auto-recalculate access (`02` §9.5).
- Genealogy visibility ≠ module access (`02` §9, §11).
- All sellers view only; SVD/SSM/SM see own and team customers, sales and pay; OST sees only own; the only seller changes are starting a customer draft and uploading a payment slip photo for their own customer as proof only (`02` §9.6, `04` §5, `07` §5.1; owner ruling R4 and follow-up 5, 2026-11-12).

---

## 11. Finance and Commission Approval Controls

- Payment verification: Finance, and also the Admin and the Super Admin under the authority rule (`07` §5.2 as amended by round R6, 2026-11-12).
- Refunds/reversals: Finance, and also the Admin and the Super Admin under the authority rule (`07` §5.3 and §14, as amended by round R6).
- Commission approval and payout: Finance, and also the Admin and the Super Admin under the authority rule (`08` Decision 7, rewritten for rounds R8–R9).
- Approved ≠ Paid (`08`).
- No automatic commission on Confirmed Sale (`08`).
- Payout only after disbursement confirmation (`08` Decision 7).
- Financial Hold on Active membership when verified payment reversed (`07` §309, `09` §17.2).

---

## 12. Public Verification and CMS Boundaries

- Customer Lookup: removed from scope; there is no public card or customer lookup (owner ruling R11, 2026-11-12; `11` §21).
- IST/OST verification: exact AA number, active only; no public Valid Until for either class, and staff screens keep it (`03`, `11`).
- No unrestricted public name discovery (`03`, `11`).
- CMS: content management roles unresolved (`11` mentions authorized business users).

---

## 13. Multiple Roles and Account States

- Effective access = union of active assigned roles (`01` §3.2).
- Inactive role grants nothing (`01` §3.2, §6.1).
- Inactive account grants no protected access (`01` §6.1).
- Suspended/deactivated accounts blocked (`01` §6.1, `02` §5).
- Unknown role → deny by default (this proposal).
- Disabled modules remain unavailable regardless of role.
- Multiple active roles must not duplicate navigation entries (implementation requirement).

---

## 14. Disabled-Module Restrictions

Redemption and Services:
- Redemption: staff QR/Stay Points prototype retired (2026-11-26); live Redemption and customer submissions require separate authorization. Services: disabled.
- Services: DISABLED (`09` §21).
- Keep the authorized Redemption prototype behind its module and operation grants; do not expose live workflows.
- Preserve future architecture.
- Live reactivation requires separate authorization.

---

## 15. Canonical Sources and Evidence

Primary sources:
- `docs/business-rules/01-roles.md`
- `docs/business-rules/02-network.md`
- `docs/business-rules/03-accreditation.md`
- `docs/business-rules/04-customers.md`
- `docs/business-rules/05-products.md`
- `docs/business-rules/06-issuance.md`
- `docs/business-rules/07-payments.md`
- `docs/business-rules/08-commissions.md`
- `docs/business-rules/09-membership.md`
- `docs/business-rules/10-redemption.md`
- `docs/business-rules/11-reports.md`
- `docs/business-rules/12-audit.md`
- `docs/business-rules/13-performance.md`
- `docs/business-rules/14-igp.md`
- `docs/project.md`, `docs/development/*.md`

---

## 16. Existing Implementation Gap Analysis (Historical)

Historical note: this section describes the state before the B05/B06 panel work and the current module grants. Check `src/modules/identity/permissions.ts` and the route tree for the current state.

**Already implemented correctly:**
- Centralized navigation config and availability filtering (`src/panels/admin/navigation.ts`).
- Role-aware resolver with deny-by-default (`src/modules/identity/permissions.ts`).
- Inactive account/role handling (`activeRoles`, `getGrantedModuleIds`).
- Multiple-role union (tested).
- Component rendering tests (`nav-list.test.tsx`).

**Implemented provisionally:**
- The R1 reduction was superseded by the current grants in `permissions.ts`; those grants include customers, sales, commissions, membership, stay-points, reports and audit-logs for the roles shown there.
- Dashboard treated as neutral landing (not a business module grant).
- Admin/Super Admin granted identical Organization Management access; protected Super Admin privileges not modeled in nav.

**Missing but approved:**
- Operation-level permission enforcement (backend, future).
- Record-level authorization backend (future).
- Real authentication (future).

**Unresolved business decision:**
- Full role/module permission matrix for accreditation, customers, VIP products, sales, commissions, membership, stay points, reports, audit logs, CMS.

**Deferred technical implementation:**
- Backend RBAC and real authentication. The B05/B06 shells and the listed frontend business modules now exist; this line is historical.

---

## 17. Unresolved Permission Decisions

| ID | Role | Module/Operation | Existing Doc | Missing Requirement | Impact | Recommendation | Blocks |
|---|---|---|---|---|---|---|---|
| D1 | Super Admin/Admin | Accreditation Management | `03` §5.3, §9.1 | **DECIDED 2026-11-12** (authority rule, R4): Admin and Super Admin have full accreditation access; Clerk enters; sellers view own status only | Accreditation nav for Admin/Super Admin | Grant (section 5) | — |
| D2 | Super Admin/Admin | Customer Management | `04` §5 | **DECIDED 2026-11-12** (authority rule, R5): sellers start drafts; Clerk completes and submits; Admin or Super Admin approves | Customer nav for Admin/Super Admin and sellers (view + draft) | Grant (section 5) | — |
| D3 | HR | Staff account management | `01` §3.8, §6.2 | **DECIDED 2026-11-12** (follow-ups): HR creates, activates and reactivates office staff accounts (owner answer A4); cannot give the Admin or Super Admin role; cannot manage seller accounts | Accounts nav for HR, scoped to office staff | Grant with role and account-type limits | B06 |
| D4 | Finance | Finance module scope | `07` §4, §21; `01` §3.8 | **DECIDED 2026-11-12** (R4): Finance = Finance (verifies money, pays) | Finance nav visible | Finance grant confirmed | — |
| D5 | Finance | Reports access | `07` §22, `01` §3.8 | **DECIDED 2026-11-12** (follow-ups): Finance views all reports (sales, collections, pay), view only | Reports nav for Finance | Grant view only | B06 |
| D6 | SVD/SSM/SM/IST/OST | Accreditation module | `03` §9.1; `01` §3.7 | **DECIDED 2026-11-12** (R4, sellers view only): sales roles do not manage accreditation; they see their own status on the dashboard | Accreditation nav hidden for sellers | Deny (section 5) | — |
| D7 | SVD/SSM/SM | Customer downline access | `02` §9.6, §10.2 | **DECIDED 2026-11-12** (R4): leaders see own and team customers, sales and pay, within the `02` §10.2 field limits | Customer and commission views scoped to team | Implement record scope in backend later | B06 (backend scope only) |
| D8 | Admin | CMS management | `11` (authorized business users) | **DEFERRED 2026-11-12** (owner, R11): website content editing is deferred | CMS nav hidden | Keep denied | future |
| D9 | All | Audit Logs visibility | `12` §9, §22.1 | **PARTLY DECIDED 2026-11-12:** Admin and Super Admin view (authority rule). Open: which other roles view audit logs | Audit nav for Admin/Super Admin only | Keep other roles denied | B06 |
| D10 | Super Admin vs Admin | Protected privileges | `01` §3.4, §3.7 | **DECIDED 2026-11-12:** Admin can do everything; both may approve own entries. Only the Super Admin may create, give or remove the Super Admin role (`01` §3.4). Only the Super Admin may do both Non-Standard approval steps alone (`05` §10.2) | Nav treats them same | Model the two Super Admin-only exceptions | B05 |

---

## 18. Implementation Dependencies

- B05 (Role-Specific Panel Shells) can begin using confirmed grants (dashboard, organization, accounts, finance, sales-network) if owner accepts current matrix.
- Business modules (B06+) require the open D-series items (the open part of D9; D8 deferred) to be resolved for full nav.
- Backend RBAC enforcement deferred to Phase 3.

---

## 19. Acceptance Criteria for Later Implementation

1. Every retained grant has a canonical source.
2. Unresolved grants remain denied.
3. Disabled modules remain hidden.
4. Multiple-role union preserved.
5. Inactive accounts denied.
6. Record-level scopes enforced in backend later.
7. No developer UI.
8. No business-rule changes without authorization.

---

## 20. Implementation Readiness

- B05 can begin with confirmed grants (dashboard, organization, accounts, finance, sales-network).
- The open D-series items (the open part of D9; D8 deferred) must be resolved before full module navigation.
- Backend security requirements remain separate.

---

## 21. Safety Confirmation

- Documentation-only changes.
- No source code changes.
- No permission resolver modifications.
- No test modifications.
- No business-rule changes.
- Database and backend implementation are outside this proposal.
- No developer-facing UI.
- No deployment.
- No prohibited Git operations.

---

## 22. Final Verdict

**PASS WITH FINDINGS — Ready for owner review with clearly documented gaps.**

## Owner rulings amendment (2026-11-12, rounds R4–R5 and authority rule)

These rulings take precedence over earlier text in this proposal where they differ. Details are in section 1.2 and in `docs/business-rules/01-roles.md` §3.1, §3.7 and §3.8.

1. **Authority rule.** The Administrator can do everything; the Super Administrator has no blocks; both may approve their own entries, and the audit history shows it. Clerks enter only; sellers view only.
2. **Role mapping (R4).** Director = Super Administrator; Supervisor = Administrator; Clerk is a new office job (enter only); Finance = Finance.
3. **Modules for viewing, action permissions for changes (R4).** Section 5 module grants are view grants; section 6 lists action permissions.
4. **Sellers (R4, R5).** SVD, SSM and SM see their own and their team's customers, sales and pay; OST sees only their own. A seller may start a customer draft.
5. **D-series status.** D1, D2, D3, D4, D5, D6, D7 and D10 are decided. D8 is deferred (follow-ups below). D9 is partly decided: which other roles view audit logs is still open (section 17).

## Owner rulings amendment (2026-11-12, follow-ups)

These rulings take precedence over earlier text in this proposal where they differ. Item numbers follow the master follow-up list in `docs/implementation/decision-register.md`; they are not renumbered here.

1. **Super Administrator role.** Only a Super Administrator can create, give or remove the Super Administrator role; an Administrator cannot. Otherwise the Administrator can do everything (`01` §3.4, §3.7). D10 is decided.
2. **Seller payment slip.** Sellers may upload a payment slip photo for their own customer. It is proof only and counts only after a Clerk enters the receipt and Finance, Admin or Super Admin approves it (section 6; `07` §5.1).
3. **Contracts.** Sellers do not prepare contracts; the Clerk prepares and the Admin approves (section 6; `05` §11).
4. **Non-Standard.** The Admin approves and Finance confirms; only the Super Admin may do both steps alone (section 6; `05` §10.2).
5. **Imported receipts.** Marked "Approved (imported)"; the Admin signs off each import batch once (section 6; `07` §20). **Superseded on 2026-12-13: spreadsheet import and batch sign-off are retired.**
6. **Resort bills.** Clerk-entered resort bills are approved by Finance, Admin or Super Admin (section 6; `09` §11).
18. **Bookings.** Front-desk or office staff with the Bookings operation permission make room bookings with points; no separate approval step; every booking audited; Admins can cancel or correct any booking (`10` §9.2).
24. **HR (D3).** HR creates, activates and reactivates office staff accounts (reactivation confirmed by owner answer A4, 2026-11-12); cannot give the Admin or Super Admin role; cannot manage seller accounts (`01` §3.8, §6.2).
25. **Finance reports (D5).** Finance views all reports (sales, collections, pay), view only (`01` §3.8).
26. **CMS (D8).** Website content editing is deferred (CMS deferred by owner, R11).

## Role access by action amendment (2026-12-09)

This section records the owner-approved role action map in `docs/implementation/role-actions.md` and the CRUD model added on 2026-12-09. It adds boxes to the existing proposal; it does not rescind the operation permissions in section 6.

### CRUD boxes

| Box | Grant id | Meaning |
|---|---|---|
| View | `crud:<module>:view` | Open the module's list and detail screens and read records inside the person's record scope. Also the menu rule. |
| Create | `crud:<module>:create` | Add a record in the module. Needs View. |
| Edit | `crud:<module>:edit` | Change a record and its normal non-approval state changes. Never Approve. Needs View. |
| Delete | `crud:<module>:delete` | The module's safe removal action only: archive, cancel, void or deactivate. Needs View. Never a hard delete. |

Any Create, Edit or Delete box implies View. The Super Administrator always passes every check. `audit-logs` has View only; it has no Create, Edit or Delete box.

### Special permissions

`Approve`, `Verify`, `Confirm`, `Pay`, `Payout`, `Clawback`, `Refund`, `Write-off`, `Sign-off`, `Import` and `Export` stay named operation grants (`op:<operation>`), checked by `requireOperation`. They are not boxes, and Edit never implies them. On built-in roles they are editable checkboxes in the role grid.

Rule-required approvals (proposed; owner decision still pending on the five marked "owner decision" in the map): `contracts.approve`, `finance.verify`, `finance.refund`, `customers.approve`, `membership.activate`, `commission.approve`, `commission.payout`, `commission.clawback.collect`. A save that leaves one with no active holder is refused unless the editor confirms the warning.

### Defaults and storage

- Built-in roles: with no `SystemRoleAccess` row, the code defaults are today's `ROLE_MODULE_GRANTS` plus `ROLE_OPERATION_GRANTS`, converted to CRUD boxes by the approved map. A saved row replaces the role's grants and takes effect on the next request.
- Department roles: `DepartmentRole.moduleIds` carries the same `crud:` ids and `op:` ids. A plain module id is read as its View box for backward compatibility.
- Record scope flags (`sales.viewOwn`, `sales.viewTeam`, `commission.viewOwn`, `commission.viewTeam`, `customers.viewOwn`, `customers.viewDownline`) remain unchanged and are not grid boxes.
- The nine open questions in `docs/implementation/role-actions.md` section 5 stay open and are not decided by this amendment.

## Consistency update (2026-11-12)

1. Public Customer Lookup is marked removed from scope (owner ruling R11; `11` §21) in sections 1.1, 3, 5 and 12.
2. Commission rates are dated position DSC/DRI rate periods with optional seller-specific overrides set by Admin or Super Admin and frozen on the sale (`08` §9.1–9.2; supersedes the 2026-11-12 per-person default wording), replacing Finance-set percentages; Stay Points earning is replaced by Annual Welcome Gift tranche release (`09`); receipt approval cites `07` §5.2 (Finance, Admin or Super Admin).

## Report graphs (2026-12-23, approved and built locally, not released)

| View | Super Admin | Admin | Finance | Sellers and others |
|---|---|---|---|---|
| Teams report | View | View | View | No access |
| Commission graphs | View | View | View | No access; sellers keep their current Commission report |
| Allowance graphs | Same as the Leader Allowances report today | | | |

The server enforces these; hiding a tab is not authorization (doc 11 amendment, 2026-12-23).

The Dashboard Sales Performance chart (2026-12-23) follows the Teams report row above: Super Admin, Admin and Finance only.

## Member app code (2026-12-27, member portal stage 1)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. This amendment takes precedence over earlier text in this document only where they differ. Design: `docs/implementation/member-portal/README.md`.

| Action | Super Admin | Admin | Finance | Clerk, HR, GSD, sellers, custom roles |
|---|---|---|---|---|
| Give a member app code (`membership.app-code`) | Yes | Yes | Yes | No, even when the operation is ticked |

The server checks the operation, the role, the Membership Edit box and the record scope. A role with a saved grid does not get the new operation by itself; it must be ticked there. Members themselves hold no role and no operation.

## Card scan and member receipts (2026-12-27, member portal stage 2)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. Design: `docs/implementation/member-portal/README.md`, section "Stage 2".

| Action | Needs |
|---|---|
| Scan a card QR code | `customers.lookup` |
| Enter a bill from a scanned card | `stay-points.enter` and the Stay Points Create box; the code replaces the record scope for that one bill |
| See member receipts, save one as a bill | `stay-points.enter` and the Stay Points View box (Create to save), within the record scope |
| Decline a bill or a receipt | `stay-points.approve`, within the record scope |

## VIP cards, Stay Points and counters (2026-12-27, approved, not built)

Planned permissions. Names and default holders are set when each phase is built; the server enforces them.

| Action | Rule |
|---|---|
| Waiver, points correction, card replacement, date fix, extra years, contact change, upgrade credit | One person requests, another approves. Super Admin may do both with a reason |
| Late payment review (Recheck, Confirm loss) | Administrator and Super Admin |
| POS card list export, bill file upload | Own permission; audited; bills still need approval |
| Counter: approve VIP privilege | VIP Officer; handles no cash |
| Counter: collect payment | Cashier; cannot approve |
| Same-day void of slip or visit, day close | Supervisor |
| Daily counter check and sign-off | Accounting; not as cashier or VIP Officer that day |
| Misuse case decision | Administrator or Super Admin; termination needs management approval and stays off |

New VIP permissions are delegable to Custom roles.

Built (local, 2026-12-27): `vip.change.request` (Finance, Administrator, Super Admin) and `vip.change.approve` (Administrator, Super Admin) cover extra card years, points correction and contact change. Extra years stay off on the live site until `AFHOMES_EXTRA_YEARS_LIVE=true`, which waits for the signed notice.

## Daily follow-up work and old records (2027-01-02)

| Action | Needs |
|---|---|
| Add a follow-up note | `finance.verify`, and the contract must be in the person's record scope |
| See follow-up notes | Finance View, within the record scope |
| See customers with a payment slip to enter | `customers.viewAll` and `payments.submit` |
| See property payments in reports | `finance.reports.view` and the Reports View box |
| Duplicate warning | Searches only the customers the person may already open; it never blocks |
| Record a paid refund to a seller | `commission.payout`; the amount always comes from the server |
| Undo a paid refund | `commission.clawback.writeOff` **and** the Administrator or Super Administrator role |
| Type and submit old records | `history.enter` (Clerk, Administrator, Super Administrator) and `customers.viewAll` |
| Approve old records | `history.approve`, by someone who typed nothing in the batch |
| Give or stop the second cardholder's app code | Same as the main cardholder's app code |
