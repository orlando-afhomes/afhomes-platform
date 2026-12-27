# AFHomes Platform — Frontend Design

> Authoritative frontend architecture and design specification for the AFHomes Platform.
> Read `docs/development/architecture.md` for system architecture and `docs/business-rules/` (01–14) for authoritative business behavior.
> This document is the frontend design reference. The local full-stack build implements much of it against the Firebase emulators and `/api/v1`; where this document and the code differ, trust the code and `AGENTS.md` section 8.

---

## 1. Purpose and Scope

This document specifies the complete frontend architecture and design for the AFHomes Platform. It explains how the frontend should be organized, how panels interact with the shared application, where frontend code belongs, how data is accessed, and how the UI implements approved business workflows without violating backend authorization or domain boundaries.

It is specific to AFHomes, not a generic React guide.

---

## 2. Approved Frontend Technology Stack

| Category | Approved technology/approach |
|---|---|
| Application framework | Next.js |
| Router | Next.js App Router |
| UI library | React |
| Programming language | TypeScript |
| Styling | Tailwind CSS 4 utilities plus namespaced regular CSS per feature |
| Additional styling | None (no CSS Modules, no new project-authored CSS-in-JS) |
| UI foundation | shadcn/ui on Base UI primitives; TanStack Table; Lucide (Ant Design was removed in commit 22c9b4f; see `AGENTS.md` section 8) |
| Validation | Zod for `/api/v1` contracts and shared schemas; form migration pending |
| Client asynchronous state | TanStack Query |
| Local UI state | React state/hooks |
| Data access | Typed repository and HTTP API adapter interfaces |
| Frontend development | Full-stack against `/api/v1` |
| Local data | SQL Connect Emulator through `/api/v1` |
| REST integration | `/api/v1` |
| Backend | Server-side services within the Next.js application |
| Production database | PostgreSQL through server-side Firebase SQL Connect |
| Authentication | Firebase Auth with authoritative server-side session and permission checks |
| Authorization | Centralized RBAC and record-level policies |
| Hosting | Vercel for the authorized demo, Firebase App Hosting or staging-verified Cloud Run for production |

Next.js App Router is the approved target frontend framework. The repository's current implementation status must be verified separately; absence of installed application code does not change the approved decision.

Zod is the selected validation approach and validates the `/api/v1` contracts and shared schemas; form validation remains hand-written, for example `src/modules/customers/field-validation.ts`. Do not introduce a different validation framework without authorization.

---

## 3. Current Repository Status

The repository contains the local full-stack build: a Next.js frontend, `/api/v1` and the Firebase emulators. Every screen uses the shadcn/ui on Base UI foundation (`src/shared/ui/`); Ant Design was removed in commit 22c9b4f (`AGENTS.md` section 8). Verify versions in `package.json`.

---

## 4. Frontend Architectural Principles

1. Single Next.js application, panel-based and feature-based modular monolith.
2. Feature-based organization over route-file bloat.
3. Shared domain contracts; no duplicated business logic.
4. Typed interfaces throughout.
5. Typed HTTP repositories and `/api/v1`; no browser-memory business data.
6. Backend authorization is authoritative; UI visibility is not security.
7. Repository adapters isolate data access.
8. Panel-scoped design identities.
9. Responsive and accessible by default.
10. Minimal unnecessary complexity.

---

## 5. System Context and Panel Boundaries

Three logical panels in one Next.js application:

1. Admin and Operations (MVP).
2. Public (limited MVP, expandable to approved public website/CMS).
3. Future Customer (documented only; no scaffolding during MVP).

Do not create separate applications solely because layouts differ.

---

## 6. Next.js App Router Structure

`src/app/` owns routing and thin composition. Route groups organize layouts without changing URL paths. Page files compose feature pages. Error/loading boundaries where appropriate. Server Components by default; `"use client"` only where interactivity needed. API Route Handlers under `api/` delegate to backend services.

Example: `src/app/admin/customers/page.tsx` composes `src/panels/admin/pages/customers-page.tsx`.

---

## 7. Target Frontend Folder Organization

(See architecture.md target layout.) Key directories: `src/app/`, `src/panels/`, `src/modules/`, `src/data/`, `src/shared/`, `src/theme/`; `src/server/` and `src/config/` are planned and do not exist yet. This is a target layout, not an instruction to create directories now.

### File and folder naming

Frontend folders and source files use lowercase kebab-case with at most two words: `customer-detail.tsx`, `sales-network/`, `record-dialog.test.tsx`. A word is a hyphen-separated part. Numeric ordering prefixes and file-type markers (`.test`, `.spec`, `.d.ts`, `.generated`, `.config`, `.fixture`, `.stories`) do not count as words; the React `use` prefix does count. A test file keeps its subject and adds `.test`. Only the owner creates exceptions, recorded in `naming-ignore.json` with a reason. `scripts/check-names.mjs` enforces the rule through `npm run check:names`, which `npm run lint` runs.

---

## 8. Dependency and Import Rules

| From | May depend on | Must not depend on |
|---|---|---|
| App routes | Panel presentation, shared UI, authorized server composition | Arbitrary feature internals |
| Panel features | Shared UI, domain contracts, client-safe adapters | Server-only infrastructure |
| Shared UI | Generic types, UI utilities | Domain-specific finance/customer modules |
| Domain modules | Pure types, business rules, contracts | Browser APIs, React components, database drivers |
| Client adapters | Client-safe repository contracts, HTTP client | Firebase Admin SDK, server-only SQL Connect operations, credentials |
| Server infrastructure | Domain contracts, database and auth integrations | Client-only presentation components |

Prohibit circular dependencies, shared UI importing feature pages, domain logic importing panel components, client imports of privileged database operations, duplicate business logic, hardcoded secrets, and uncontrolled cross-panel internal imports.

---

## 9. Admin and Operations Panel

Location: `src/panels/admin/`. Supports Super Admin, Admin, HR/staff, Finance, SVD, SSM, SM, OST, other approved roles sharing a common shell with different permissions and visible modules.

UI for: Dashboard, Organization/Departments/Staff, Roles & Permissions, Sales Network, Genealogy, IST/OST Accreditation, Customer Management/Search, VIP Products, VIP Contracts, VIP Cards, Sales, Finance, Commission Management, VIP Membership, Stay Points, Reports & Analytics, Audit Logs. Redemption and Services hidden/disabled.

UI patterns: sidebar, top nav, breadcrumbs, tables, search, filters, pagination, detail dialogs, forms, status badges, summary cards, charts, user menus, loading/error states.

---

## 10. Public Panel

Location: `src/panels/public/`. Separate presentation experience within the same app. Supports company branding, public website, content sections, accreditation verification, login entry, public CMS integration, approved public contact/payment inquiry info.

Public verification follows approved rules: official AA number, no unauthorized discovery, no public "Valid Until" for either class, and staff screens keep it, private details restricted. There is no public customer or card lookup (owner ruling R11; doc 11 §21).

Responsive sections, public nav, content presentation, search, accessibility, SEO, media, CMS-driven content where approved. Public styling isolated from Admin.

### Public website design

Use the [public website brief](../project.md#public-website-brief) for the audience, brand, and content rules. Public pages use the framework and component stack in [AGENTS.md §8](../../AGENTS.md#8-ui-standards). Keep public-site CSS in the `site-*` namespace and use the shared [design tokens](../../src/theme/tokens.css). The [AFhomes logo](../../public/images/logo.png) uses the multicolor `--gradient-brand-logo`. Let the logo gradient and brand green lead, with gold as an accent. The owner approves changes to the existing palette.

Build pages around real photographs and the existing [typed public content](../../src/modules/public-site/content/). Keep the architectural rendering note wherever a rendering appears. Keep the villa images with room rates printed on them, as approved by the owner.

Support keyboard navigation, visible focus, labelled controls, enough contrast over photography, reduced-motion preferences, and touch targets of at least 44 px.

---

## 11. Future Customer Panel

Location: `src/panels/customer/`. Architecturally planned, not authorized for implementation in initial phase. Future: customer profile, membership info, VIP Card info, benefits, personal transactions, Stay Points, authorized self-service. Enforce customer-specific access. Do not scaffold during Phase 1 unless authorized. Stage 1 was built locally on 2026-12-27; see the amendment at the end.

---

## 12. IST and OST Portal Experience

IST designations: SVD, SSM, SM. Hierarchy: SVD → SSM → SM → OST, with OST directly attachable to authorized SVD/SSM/SM.

### 12.1 IST Interface

Authorized IST members access: personal sales, authorized team sales, genealogy, team performance, relevant customer records, accreditation info, commission info where permitted, reports, dashboard. IST may be eligible for commissions per Commission Management policies (do not restore older "IST never earns commission" assumption).

### 12.2 OST Interface

OST experience follows common operational design style with narrower data scope: proper sidebar, personal sales, own authorized customer records, personal commission info, own accreditation info, permitted upline names, appropriate dashboard metrics. OST sales reporting limited to own permitted sales. No exposure of unrelated sellers, branches, customer records, or commission records.

### 12.3 Genealogy Interface

Tree presentation, collapsible branches, permitted profile access, read-only upline names, descendant navigation, historical attribution, restricted personal info. Visual tree is not a substitute for record-level authorization.

### 12.4 Reporting Filters

Support where approved: Today, Past 7 Days, Past 28 Days, Past 6 Months, custom Start/End Date. Do not reintroduce obsolete "Period preset" label. Use authoritative reporting definitions from 11 and 13.

---

## 13. Feature Folder Conventions

Feature-based organization (see example in architecture.md). Pages compose feature UI; components render/collect; hooks manage local UI/form/data; styles scoped; index exposes controlled API. Avoid excessive nesting for trivial features; avoid giant unrelated shared folders.

---

## 14. UI Design System

- shadcn/ui on Base UI, Tailwind CSS 4, CSS variables from `src/theme/tokens.css`, namespaced regular CSS per feature; no CSS Modules. Ant Design is no longer used.
- Shared primitives in `src/shared/ui/` when genuinely reusable; panel-specific variants with panel; feature-specific UI within feature.
- Panel-scoped CSS variables sourced from `src/theme/tokens.css`; avoid global overrides.
- Responsive design across desktop/tablet/mobile; data-intensive Admin screens use responsive tables, overflow, mobile filters, accessible sidebars, touch targets, responsive forms.
- Accessibility: semantic HTML, keyboard nav, focus visibility, screen readers, form labels, error announcements, dialog focus, contrast, reduced motion, zoom, WCAG alignment.

### 14.0 Foundation (M1-A)

- Packages: `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge`, `sonner`, `tailwindcss` 4 with `@tailwindcss/postcss`, `tw-animate-css`. TanStack Table 8.21.3 is installed and used by `DataTable`. Every confirmation, discard prompt and notice pop-up uses SweetAlert2 through the shared `AppAlert` (`src/shared/components/modern/app-alert.tsx`) and its wrappers `ConfirmDialog`, `NoticeDialog` and `useConfirmRun` (owner decision 2026-11-12). Form dialogs with fields stay on the shadcn Dialog; toasts stay on Sonner. S6 (owner decision 2026-11-23): `useConfirmRun` stays the confirmation convention for future Admin work; `useActionRunner` is not adopted. Feature code never calls SweetAlert2 directly. The shadcn `alert-dialog` primitive remains in `src/shared/ui/` but is no longer used by screens.
- Configuration: `postcss.config.mjs`, `components.json` (style `base-nova`; aliases `@/shared/ui`, `@/shared/lib/utils`), `src/shared/lib/utils.ts` (`cn`). Primitives live in `src/shared/ui/`; compose them in `src/shared/components/`.
- Prefix: Tailwind is namespaced with `tw` (`tw:flex`, `tw:size-4`) in both `globals.css` and `components.json`. Unmigrated screens contain leftover utility-looking class names (for example `size-4` on icons) that were inert; unprefixed utilities restyled them during M1-A verification. Always write utilities with the prefix in new code.
- Preflight shims: generated shadcn components assume Tailwind's preflight. Where that mattered, the generated file carries a small shim and this list must be kept current: `button.tsx` adds `tw:bg-transparent` (otherwise link and ghost buttons show the browser button background) and `table.tsx` adds `tw:border-collapse` (otherwise row borders do not render). Re-apply both after `shadcn add --overwrite`.
- Default border color: `globals.css` sets `border-color: var(--border)` for `[data-slot]` elements (every generated component) because preflight is absent; hand-written markup must add `tw:border-border` to bare border utilities.
- Reset layer: the minimal reset in `globals.css` sits in `@layer base`, under Tailwind utilities, so utilities win over it (for example `tw:mt-1` on a paragraph, `tw:text-primary-foreground` on a button). Feature CSS is unlayered and still wins over it.
- Cascade: `src/app/globals.css` declares `@layer theme, base, components, utilities` and imports Tailwind's theme, preflight (in `base`) and utilities into those layers; Ant Design is gone, so preflight is imported. `tokens.css` and feature CSS are unlayered and outrank Tailwind. Utilities are prefixed `tw:`.
- Tokens: `tokens.css` stays the single source. `@theme inline` maps Tailwind color names to the shadcn variables in `:root`, which resolve to `tokens.css`. Never put hex values in components.
- No dark mode: `@custom-variant dark` binds `dark:` variants to a `.dark` ancestor that the application never sets.
- The CLI is run only with `add`; do not run `shadcn init` (it rewrites `globals.css`). Review generated files and keep imports on `@/shared/lib/utils`.

### 14.0.1 Buttons, tables and page actions (owner rulings UI5 to UI7, 2026-11-15)

Presentation rules only; tokens in `tokens.css` are unchanged (see `docs/implementation/decision-register.md`).

- **Button colors by purpose** (`src/shared/ui/button.tsx` variants):
  - `default` (dark green): the main action of a page or form.
  - `success` (green): Approve, Confirm, Verify.
  - `destructive` (red): Reject, Cancel a record, Delete, Decline.
  - `warning` (amber): Send back, Return, Adjust, Correct, Hold.
  - `info` (blue): Print and guidance. `indigo`: View records. `teal`: Export. `cyan`: Download.
  - Use an explicit purpose color for each distinct action shown together, and carry it into overflow menus. Use a distinct red treatment for an additional destructive action. Tabs, filters, and pagination communicate selection.
- **Status badges:** use the shared status presentation for state labels. Keep the pill shape and use distinct colors plus icons or border treatments for different states shown in the same workflow.
  - `outline` (neutral white): Cancel and Close inside pop-ups.
- **Tables:** use `DataTable` (`src/shared/components/modern/data-table.tsx`) with `onRowOpen` so the whole row opens the record. No underlined links in cells and no "View full details" item in the row menu. Keep the row "..." menu only on table rows; a full details page shows its action buttons once, in the page header.
- **Empty values:** render `EMPTY` or `displayValue(value)` from `src/shared/lib/empty-value.ts` (a hyphen, `-`); never a blank cell. One value per column; a details view shows every value of the row.
- **Page actions:** pass buttons through the `actions` prop of `AreaPage` (`src/shared/components/admin/area-page.tsx`), which places them at the right of the page heading, not under the tabs. `actions` may be a function of the active tab for per-tab buttons.
- **Staff wording (UI8):** no "version" labels or technical IDs on screens; reports use a From and To date range.

### 14.1 Production UI Standards

Application-facing screens must not display developer notes, debug controls, temporary design-preview links, milestone labels, mock diagnostics, or internal implementation commentary. Development-only tooling must remain isolated from normal application experiences and unavailable in production builds. Every visible control must serve a legitimate purpose, and incomplete functionality must be represented honestly without misleading production behavior.

### 14.2 Class Naming Standard (regular CSS, corrected Stage 4)

shadcn/ui on Base UI is the component foundation (`AGENTS.md` section 8); Tailwind utility classes are exempt. AFHomes uses regular `.css` files, not CSS Modules, for custom styling. Every developer-authored custom (non-utility) class on headings, paragraphs, spans, labels, sections, wrappers, and containers must be a descriptive kebab-case class with feature namespacing (e.g. `organization-page__title`, `staff-profile__name`, `account-page__toolbar`). Numbered, random, or bare generic names are prohibited. Import feature CSS at the narrowest server route/layout boundary; root CSS keeps tokens, resets, and base only. Global styles persist across navigation, so every feature selector must be namespaced and order-independent. Verify class names in browser DevTools, not only source. No automated class-name lint is enforced (brittle for framework-owned DOM); compliance is verified in code review + browser DOM.

---

## 15. Shared UI Components

Potential primitives: Button, Input, Textarea, Select, Checkbox, Radio Group, Dialog, Alert Dialog, Drawer, Tabs, Table, Badge, Card, Pagination, Dropdown Menu, Tooltip, Popover, Date Picker, Skeleton, Toast. Representative, not mandatory in first milestone. Avoid uncontrolled duplication.

---

## 16. Panel-Scoped Themes

Scoped CSS variables per panel. Do not create global overrides affecting other panels.

---

## 17. Responsive Design

Mobile-first responsive layouts. Progressive disclosure for complex business info. Do not remove complex information merely to fit mobile.

---

## 18. Accessibility

As in Section 14.

---

## 19. Server and Client Components

Server Components by default where appropriate; `"use client"` only for interactivity (forms, dialogs, interactive tables, client state, hooks, TanStack Query). Avoid unnecessary client bundles. Protect server-only data. API Route Handlers distinct from page components.

Error/loading boundaries: `loading.tsx`, `error.tsx`, `not-found.tsx`, nested layouts, Suspense where appropriate. No mandatory placeholder files without need.

---

## 20. Frontend Routing

Route files thin; compose feature pages. Route groups organize layouts. Avoid conflicting/duplicate URL paths. Intended namespaces: public, login, admin, status, future customer.

---

## 21. State Management

Three types: local UI state (React state/hooks), asynchronous data state (TanStack Query), canonical business data (authenticated backend API and persistent data; local emulators in development). TanStack Query caches are not permanent source of financial/membership truth. Do not store important server business records only in local React state.

---

## 22. TanStack Query Conventions

Query key organization, feature-specific hooks, typed results, mutation handling, cache invalidation, pagination, search, error mapping, loading states, cache isolation between identities, session transitions, sensitive data protection. On identity change (dev demo switch or real login/logout): invalidate permission-sensitive queries, clear inappropriate cached data, refresh authorized navigation, prevent previous user data leakage.

---

## 23. Local Data Architecture

The local full-stack build uses HTTP repositories under `src/data/http/` that call `/api/v1`; the server persists through the SQL Connect Emulator. The browser-memory mock store was removed in F9. Use `db:seed:sample` for local sample records and `db:seed:test` for the same small dataset on the disposable test emulators. Use synthetic customer information, keep identifiers consistent across related records, and make database changes through repository adapters.

### 23.1 Next.js runtime boundary

Server data access stays in `src/server/`; do not create mutable server singletons that share business records across requests. Use the typed repositories and SQL Connect operations. TanStack Query caches are not the source of truth.

### 23.2 Synthetic data relationships

The fixture seed supports realistic relationships among staff/roles, Sales Network, genealogy, accreditations, customers, VIP products, contracts, sales, finance records, commissions, memberships, Stay Points and audit events.

### 23.3 Development identities

The local seed creates synthetic Firebase Auth identities for Super Admin, Admin, Finance, Staff, SVD, SSM, SM and OST. They are development fixtures, never production impersonation. Changing identity invalidates permission-sensitive caches.

### 23.4 Repository and service behavior

HTTP repositories support authorized CRUD, filtering, search, pagination, related-record lookup, validation outcomes, domain state transitions, error scenarios, permission-aware results and audit events. The server enforces the same domain contracts; the client is not a business-rule authority.

---

## 24. Repository Contracts and API Adapters

Frontend communicates through typed data access contracts. Document repository interfaces, HTTP API adapters, typed inputs/outputs, domain service interfaces, error handling, cache integration.

Local data flow: Feature UI → Frontend Hook/Application Interface → Repository Contract → HTTP Adapter → `/api/v1` → verified Firebase session → AFHomes authorization → domain service → server-side SQL Connect repository → SQL Connect Emulator.

Production API flow: feature UI → frontend hook and HTTP adapter → REST `/api/v1` → verified Firebase session → AFHomes authorization → domain service → server-side SQL Connect repository → PostgreSQL.

Frontend components use the AFHomes API to access protected business records.

### Adapter migration

Preserve stable interfaces when replacing adapters. Avoid rewriting every component, recreating business rules in hooks, duplicate source-of-truth stores, inconsistent identifiers, incompatible error handling, stale permission-sensitive caches.

---

## 25. Type Safety and Validation

TypeScript throughout frontend. Domain types from shared contracts; avoid conflicting versions per feature. Zod for shared API payloads and future form contracts; current form validation is hand-written. Client validation improves UX; server validation authoritative. Do not allow a valid frontend form to bypass backend eligibility checks.

Do not make frontend-calculated financial values authoritative. UI may display provisional amounts, calculated previews, pending summaries. Authoritative payment, commission, activation, points outcomes follow backend business rules.

---

## 26. Forms and User Input

Architecture for controlled inputs, shared validation, required/optional/dynamic fields, dropdowns, searchable selections, date selection, numeric input, phone input, file uploads, submission states, validation errors, duplicate-submission prevention, draft saving, form resetting, accessible labels.

### 26.1 Existing AFHomes input preferences

Where supported by canonical business documents: normalize names appropriately, apply approved capitalization, validate Philippine mobile-number formats, use approved ID-type choices, use authorized geographic/address selections, system-managed postal code where supported, avoid invalid characters in numeric-only fields. Do not enforce blindly on every international/non-phone field; use domain-specific validation.

### 26.2 Customer drafts

Draft records may contain incomplete information. Distinguish Save Draft vs Submit Application. Do not require fully completed application validation merely to save an authorized partial draft.

### 26.3 Financial submissions

Payment submission UI must not falsely indicate Finance has verified the payment. Use accurate submission and verification status presentation.

---

## 27. Authentication-Aware Frontend

Use Firebase Auth with the approved server-side session flow. Cover sign-in, logout, protected navigation, loading, expired sessions, unauthorized screens, disabled accounts, and authorized role selection. Keep demo identities separate from real authentication and enforce access through the AFHomes server.

---

## 28. Module RBAC and Record Visibility

Distinguish Module Access, Operation Permission, Record Visibility. Permission-aware components: navigation guards, permission-aware actions, disabled actions, authorized toolbar buttons, secure record filtering, protected detail views, status-based workflows.

Frontend is not ultimate permission enforcement layer. Backend independently authorizes sensitive operations and data access. Do not assume hidden button protects an API.

Visibility scopes: preserve approved own/team/all concepts and actual genealogy rules. Do not assume all managers may view all sellers or all customer details.

Privacy-aware displays: implement authorized masking and field access. Do not expose private government IDs, bank records, payment proof, or unrelated customer information simply because available in a frontend response.

---

## 29. Business Module Frontend Responsibilities

(As in Part 20 of task: Organization Management, Roles & Permissions, Sales Network, Genealogy, Accreditation, Customer Management, VIP Products and Contracts, Sales, Finance, Commission Management, VIP Membership and Card Issuance, Stay Points, Reports and Analytics, Audit Logs, Redemption (disabled), Services (disabled).) Each with UI concerns. Do not equate sales creation with Finance verification; do not apply new product config to historical finalized contracts; do not automatically distribute commissions from genealogy; do not equate Confirmed Sale with Active Membership; frontend must not directly mutate authoritative points balances; reports use approved source metrics; audit not editable table; redemption/services preserved but disabled.

---

## 30. Dashboard Design

Shared approach for role-specific dashboards: page heading, filter toolbar, date-range control, summary cards, data tables, charts, activity history, status indicators, empty states, drill-down navigation. Business correctness: do not invent metric calculations; use approved definitions. Role-specific summaries follow authorized account scope; OST should not see organization-wide reporting; IST access respects hierarchy; Finance reporting access does not automatically grant unrestricted admin capabilities.

---

## 31. Tables, Search and Filtering

Common standards: typed columns, pagination, search, sorting, status filters, date filters, responsive overflow, loading skeletons, empty/error states, accessible headings, appropriate row actions, permission-aware columns, server-driven filtering when integrated.

Search correctness: search interfaces must not reveal unauthorized records through autocomplete, counts, filter options, hidden columns, error messages, pagination totals, export results.

Company terminology: consistent AFhomes terminology; do not revive removed UI labels without approved need.

### Unread row inventory

Only eligible actions already visible in Activity count (business rules 12), including the viewer's own actions (owner decision, 2026-12-13). Match the exact audit type and ID below, never a label or related ID. Use a pale green row tint and a red circular badge before the first data value, with space reserved on read rows and an accessible Unread description. Sidebar dots sit on the top-right corner of the navigation icon, not beside the label or chevron. Filtered and off-page rows stay unread. Record opens clear known events after the authorized view is available, not when navigation starts.

| Surface | Audit type and stable ID | Actions and successful opener |
|---|---|---|
| Customers | `customer` / ID | Application, review and correction changes; loaded customer detail. |
| Contracts, Cancellation Requests, Payment Status | `contract` / contract ID | Contract lifecycle, changes, cancellation and issuance; loaded contract or populated collection view. |
| VIP Sales and IGP Property Sales | `sale` / ID | Sale lifecycle, changes and document actions; populated sale sheet. |
| Finance queue, exceptions, payments and nested VIP Payments | `payment` / ID | Receipt lifecycle and corrections; loaded receipt details. |
| Unmatched receipts | `unmatched-receipt` / ID | Submission, match and rejection; populated receipt view or Match form. |
| Sales Network and Registration Applications | `member` / canonical ID; `registration` / ID | Member and application lifecycle; loaded member detail or populated application sheet. An AA number is not the audit ID. |
| Staff & Access, Departments and Roles | `staff`, `account`, `department`, `department-role` / ID; `system-role` / role key | Profile, account and access changes; matching profile, role or account dialog. A linked account is not a staff record. |
| Commission register and payout lists | `commission` / entry or payout list ID | Commission lifecycle or payout-list preparation and approval; matching sheet. |
| Commission rate periods | `commission-rate-period` / period ID | Added or edited periods; matching populated rate-period sheet. Removed periods remain in Activity only. |
| Memberships and To Activate; Stay Points Pending Bills | `membership`, `resort-spend` / ID | Membership lifecycle and membership-keyed points activity; bill enter, approve and refund; matching populated detail. |
| Stay Points Member Receipts | `member-receipt` / ID | Receipt sent by a member, saved as a bill or declined; populated receipt details. Bell and red dot. |
| Product Catalog, Payment Plans and Card Levels | `product` / code; `payment-scheme` / ID; `tier-level` / level key | Setup create, edit, approval and status changes; matching populated sheet. |
| Reference Lists, Outlets and Experiences | `reference-entry`, `outlet`, `experience` / ID | Setup edits and lifecycle; matching populated details or edit dialog. |
| Closed Months and Spreadsheet Comparison Decisions | `closed-month` / YYYY-MM; `reconciliation` / decision ID | Close, sign-off and variance decisions; populated sheet. |
| IGP Projects and Units/Lots | `igp-project`, `igp-unit` / ID | Create, edit and status changes; project sheet or matching unit view. |
| Individual Customer Growth, Sales Performance, Collections, Commission and Membership report rows | `customer`, `sale`, `payment`, `commission`, `membership` / respective record ID | Same eligible events as the corresponding register; populated per-record report sheet. |
| Activity | Audit event ID only | Opening the event sheet reads that event, not the whole record. |

No indicator on totals, comparison or preview rows, unavailable tier-code examples, schedule/ledger lines, deleted records, relationship history, or retired modules. Paybacks, seller rates, allowance reviews and child Stay Points rows do not inherit parent markers. No stand-alone Accreditation or embedded IGP receipt row has a verified matching opener; do not substitute a member or standard payment ID. Audit-only events such as exports remain in Activity, but do not count toward the bell or sidebar/tab dots. An unread event must have a stable record ID and an accessible row view or action.

---

## 32. File Uploads and Media Presentation

Frontend behavior for payment proofs, customer ID documents, accreditation photographs, contract attachments, public website media. Cover file selection, type restrictions, size validation, upload progress, error handling, private previews, authorization, download/access links, responsive presentation. Client-side validation not sufficient; backend independently validates authorized uploads and access. Do not expose private file URLs in public interfaces. Do not assume production storage provider selected.

---

## 33. Frontend Error Handling

Present validation errors, authentication and authorization errors, missing records, duplicate requests, invalid state transitions, timeouts, expired sessions, unavailable dependencies, and unexpected API failures consistently. Show safe recovery options and hide database details, stack traces, and secrets. Show success after the authoritative operation succeeds.

---

## 34. Loading, Empty and Success States

Every major feature defines appropriate presentation states: initial loading, background refresh, empty data, no search matches, no permission, pending approval, successful submission, verification pending, completed transaction, request rejected, recoverable error. User-facing status must match underlying business lifecycle (e.g., do not use generic success banner for payment merely submitted and awaiting Finance verification).

---

## 35. Responsiveness and Accessibility

Mobile-first responsive layouts; desktop operational efficiency; responsive sidebar; tables with appropriate overflow; form layouts; dialog accessibility; keyboard navigation; screen reader labels; focus management; error announcements; sufficient contrast; reduced-motion support; responsive text and controls. Do not remove complex business information merely to fit mobile; use progressive disclosure and responsive presentation.

---

## 36. Performance Architecture

Frontend performance requirements: route-level splitting, lazy loading when justified, Server Components, appropriate client boundaries, image optimization, large-table pagination, avoiding unnecessary rerenders, cache management, search request handling, bundle-size awareness, performance measurement. Potential heavy features: genealogy visualization, advanced reporting charts, complex operational tables, staff history-entry batches, large financial forms. Do not introduce performance libraries without clear justification.

---

## 37. Frontend Security

No privileged database access in browser code; no secrets in client bundles; safe handling of authenticated data; secure session-aware UI; authorization-aware navigation; proper logout cleanup; permission-sensitive cache isolation; input validation; safe file upload presentation; sensitive field masking; public/private interface boundaries; production demo-mode restrictions. Do not claim client-side RBAC alone provides secure access control.

---

## 38. Feature Flags

Frontend architecture must support feature availability controlled by approved backend/configuration rules. Current target status: Redemption Disabled, Services Disabled. Document behavior for sidebar visibility, direct navigation, feature pages, feature actions, API calls, role permissions, disabled-state presentation. Feature flag must be enforced by backend for protected workflows. Hiding a menu item is not sufficient. Do not implement or activate these modules during this task.

---

## 39. Frontend and Backend Integration

Frontend consumes versioned API `/api/v1`. Document integration architecture for authentication, requests, typed API clients, query parameters, pagination, filtering, mutations, validation responses, error handling, query invalidation, idempotent submission patterns, file uploads, authorization failures.

### 39.1 Integration migration

Use the HTTP adapters and the local emulators. Integrate hosted adapters in the approved environment sequence while keeping feature interfaces stable. Privileged Firebase and SQL Connect code belongs on the server.

### 39.2 Secure server integration

Frontend must not bypass server-side payment verification, membership activation, commission approval, genealogy restrictions, Stay Points balance validation, official identifier generation.

---

## 40. Future Customer and Mobile Compatibility

Approved architecture allows future extension. Customer Portal: future web panel in same Next.js app; do not implement prematurely. Mobile: future React Native + Expo in same repository; uses shared REST APIs; potentially shares domain types, Zod schemas, API contracts, platform-neutral utilities; does not directly share Next.js page components, browser-specific hooks, DOM-based UI components, Ant Design web components, web navigation. Do not create mobile files or packages now.

---

## 40.8 Organization & Staff Management (Frontend)

Historical phase notes: the current implementation is described by the organization and staff pages and repositories. Do not treat historical test counts below as current.

Department transfer count update is covered by the department and staff repository tests. Browser visual verification remains pending owner review.

Department edit/save/cancel, staff edit/save/cancel, search, filter, sort, and department counts are covered by React Testing Library interaction tests. Unsupported Department Head assignment and staff employment-status editing are blocked at repository level.

Department create/edit, staff create/edit, search/filter/sort, employee counts, and profile view are implemented. Department Head assignment and staff employment-status editing were removed because canonical eligibility/policy is undefined. Department active/archived status is supported. Tests: 5 department + 5 staff repo tests + 4 RTL interaction tests.

Organization Management is implemented at `/admin/organization` with departments and staff tabs. Departments support create/edit, search, filter, sort, and employee counts. Staff supports create/edit, search, filter, sort, and profile view. Repositories enforce authorization (super_admin/admin/hr). Tests: 5 department + 5 staff repository tests. That phase had no backend/DB/auth; the current local build includes them.

## 40.7 Account Management (Frontend)

Account status transitions are enforced in the organization service via `ACCOUNT_STATUS_TRANSITIONS`. Protected Super Administrator accounts cannot be modified by non-super-admin actors. Super Administrator role assignment/revocation is restricted to super-admin actors. Dashboard KPI cards remain gated by module grants. (R3 corrections applied.)

Account Management is part of **Staff & Access** at `/admin/organization/staff` (`/admin/accounts` remains only as a hidden, permission-guarded compatibility route: holders of the `accounts` grant are forwarded to `/admin/organization/staff?view=account`, the Account-only view; everyone else sees an access restriction; it is never listed in the navigation). One directory lists employees with their linked accounts plus accounts that no staff record links to, with All / Employees / Account only / Pending chips. Every row action (Edit, Activate, System roles, Change status, suspend/deactivate, Delete) lives in the row's three-dots menu; Delete is always listed and is disabled with the reason when blocked. New accounts are created only through **Add staff**, which provisions a linked Pending account; Super Admin/Admin may also grant system roles to it there. Account columns, chips, activation, system-role assignment/revocation, status transitions, and are gated by the non-delegable `accounts` module grant (Super Admin/Admin only); Staff holders see employees and linked-account status, with suspend/deactivate only. Hard deletion of accounts and staff records is disabled for everyone: Delete stays visible but unavailable, with the reason shown as visible text in the menu, until the owner approves the archive and retention policy (open item R8, doc 01 section 8). Rejected deletions change nothing and write no audit event. This now runs over the HTTP repositories and `/api/v1`; the backend, auth and database are part of the local full-stack build. Forms use inline validation and duplicate-email checks. Dashboard KPI cards are gated by their own module grants (sales-network/customers).

## 40.6 Dashboard and Analytics (Frontend)

`/admin` renders one of three role-based dashboards, chosen by `resolveDashboard` in `src/panels/admin/dashboard/` (inactive accounts are restricted; Super Admin/Admin get the Admin dashboard; Finance gets the Finance dashboard; SVD/SSM/SM/OST get the Sales dashboard; other roles such as HR get an honest "No dashboard metrics" note). The layout choice grants nothing: every KPI, chart, activity list, and queue checks its own module or operation grant, and every list comes from the identity-scoped repositories.

- **Shared kit** (`src/shared/components/dashboard/`): KPI card and grid, native-SVG trend chart with caption and data table, donut distribution, date filter (doc 11 presets, Asia/Manila), activity list, pending-actions card, split layout, and empty/error states. Components take values as props and never fetch.
- **Admin kit** (`src/shared/components/admin/`): the same visual language for every admin page — page shell with dashboard-scale heading (`AdminPage`), KPI grid/cards (`AdminKpiGrid`/`AdminKpiCard`), icon status pills (`StatusPill`, also served through `BizBadge`), underline tabs (`AdminTabs`), filter bar (`AdminFilterBar`), numbered step and explainer cards (`StepBlock`, `InfoSplitCard`, `InfoMiniCard`). Global `DataTable` carries the beige header, even-row tint, rounded-2xl card and soft shadow, so all directory tables match with no per-page CSS (deviation from draft plan: no separate `AdminTableCard` wrapper was needed). `BizBadge` now delegates to `StatusPillForStatus`, preserving every legacy tone/label.
- **Calculations**: sales values and counts from `src/modules/sales/rules.ts` (doc 13 section 3.1: Confirmed Count by period, Pending and Overall Recorded as current snapshots); collections and receivables from `src/modules/finance/rules.ts`; dashboard selectors (daily series, tier mix, queues, team contributions, activity feed) in `src/panels/admin/dashboard-metrics.ts`. Money stays in integer centavos.
- **Admin**: customers, sales network members, contracts requiring review, confirmed sales value; sales trend (plus verified collections with `finance.reports.view`); contracts by tier; activity; Contract Review, Payment Verification, and Membership Activation queues by grant.
- **Sales**: my and team confirmed sales value (OST: my customers instead of team), confirmed and pending counts; my/team trend; confirmed sales by tier; activity; own returned contracts and customer drafts; account, upline, and direct-downline contributions by recording-time team.
- **Finance**: pending verifications, verified collections (gross with net note), outstanding receivables (with overdue), approved unpaid commissions; gross/reversals-and-refunds/net trend; receivables by state; payment and payout activity; six gated Finance queues.

The visual design uses KPI cards with a tinted icon chip, a comparison or "Current" pill, and a faint decorative corner wave; chart cards with a segmented series switch (one series at a time, monotone curve, full-peso axis, hover tooltip, and a screen-reader-only summary and data table); equal-width activity and pending-approval cards. Period KPIs (Confirmed Sales Value, Verified Collections, Confirmed Sales Count) compare with the preceding period of equal length via `src/modules/reports/kpi-comparison.ts` (doc 11 section 32.1); snapshot KPIs never show a percentage.

Historical phase notes: sections 40.1–40.5 describe earlier phases. Current grants are in `src/modules/identity/permissions.ts` and include customers, sales, commissions, membership, stay-points, reports and audit-logs for the roles shown there.

## 40.5 Sales Network Panel Shells (Phase 1B-B06)

The `/admin` dashboard title adapts to Sales Network designations (SVD, SSM, SM, IST, OST) in addition to Admin/HR/Finance. Shared layout/navigation/permission components are reused. No dedicated Sales Network routes or business modules are introduced; full Sales Network panels are deferred.

## 40.4 Admin and Operations Panel Shells (Phase 1B-B05)

The `/admin` dashboard is a role-sensitive shell: title and description adapt to effective active roles (Super Administrator, Administrator, HR, Finance, Sales Network, Sales, Staff) and inactive accounts see a restricted state. No fake KPIs or unimplemented module links are rendered. Shared layout/navigation/permission components are reused. Sales Network dedicated panels and business modules remain deferred.

## 40.3 Role-Aware Navigation Baseline (Phase 1B-B04-R3)

R3 aligns the resolver with the approved scoped baseline. Super Admin/Admin receive Dashboard, Organization, Accounts, and VIP Products. HR receives Dashboard and Organization. Finance receives Dashboard and Finance. SVD/SSM/SM/IST/OST receive Dashboard and Sales Network. All other modules remain denied pending canonical grants. Owner decision (2026-11-10) supersedes the Super Admin part of this baseline: Super Admin holds the union of every role's module and operation grants, including Finance; Admin grants are unchanged. Operation-level permissions are modeled separately (`hasOperationPermission`) for Finance verification/refunds/reconciliation, commission approval/payout, HR staff vs role administration, and sales/customer visibility. Dashboard is a neutral landing, not a business-module grant.

## 40.2 Role-Aware Navigation (Phase 1B-B04)

Phase 1B-B04-R1 reconciled grants with canonical docs: Super Admin/Admin receive Dashboard plus Organization and Accounts; HR receives Dashboard plus Organization; Finance receives Dashboard plus Finance; SVD/SSM/SM/IST/OST receive Dashboard plus Sales Network. All other modules (accreditation, customers, VIP products, sales, commissions, membership, stay points, reports, audit logs) are denied by default pending canonical grants, except that owner decision (2026-11-10) grants Super Admin the union of every role's grants including Finance. Dashboard is a neutral landing page, not a business-module permission.

Role-aware navigation is resolved in `src/modules/identity/permissions.ts` and consumed through `useRoleAwareAdminNavigation`. Effective active roles are derived from the signed-in account and its active assignments, including multiple active roles and inactive assignments. Grants are deny-by-default; inactive accounts receive no modules. Super Admin holds the union of every role's module and operation grants, including Finance (owner decision, 2026-11-10); Admin receives the provisional module set without Finance; HR, Finance, and Sales Network roles receive only the documented/approved subsets. Desktop and mobile navigation share the same filtered result. Breadcrumbs are filtered through `getRoleAwareAdminBreadcrumbs`. The server enforces the same grants; navigation is presentation only. The grants remain provisional pending the canonical role matrix (see `permission-matrix.md`).

## 40.1 Navigation System (Phase 1B-B03)

The Admin navigation is centralized in `src/panels/admin/navigation.ts`. It defines available and future module entries, recursive availability filtering, normalized route matching (`normalizePath`, `isAdminNavItemActive`), and breadcrumb resolution (`getAdminBreadcrumbs`). Only available destinations render as links; future modules remain unavailable until implemented. Nested groups are supported through `AdminNavList` and `NavGroup`, with accessible disclosure controls and `aria-current`. Unknown routes use the global `src/app/not-found.tsx`. Navigation rendering accepts a filtered item list so role-aware filtering can be added without changing rendering components. The historical mock providers are gone; the current data layer is HTTP and emulator-backed. The full customer data export lives in Reports → Customers; the former Customers → Export tab and `/admin/customers/import-export` redirect there.

## 41. Frontend Testing Strategy

The initial method was frontend-first and manual-first. Production readiness requires automated verification. Relevant tests: component behavior, navigation, forms, validation, HTTP repository behavior, permission-aware UI, data visibility, Finance workflow presentation, customer draft behavior, Sales Network genealogy, VIP status presentation, commission lifecycle states, Stay Points balance presentation, loading/error states, accessibility, responsive behavior, API integration, security-sensitive cache clearing. Refer to `docs/development/testing.md`. Do not claim test suites exist or have passed unless verified.

---

## 42. Frontend Implementation Phases

Align with `implementation.md`. Phase 0 documentation; Phase 1 frontend foundation (scaffold, shared components, Admin layout, Public layout, auth UI placeholders, typed contracts, mock repository foundation, demo identities, role-aware navigation, initial selected module interfaces) — exact authorized Phase 1 scope must be approved separately; do not interpret as blanket authorization to build every module at once. Phase 2 database design (frontend contracts aligned); Phase 3 backend foundation (API contracts, real auth/authz); Phase 4 business modules; Phase 5 integration; Phase 6 testing; Phase 7 deployment readiness; Phase 8 stabilization. Do not invent dates or staffing.

---

## 43. Frontend Business Invariants

1. One Next.js application.
2. Panel-based modular architecture.
3. Feature-based organization.
4. React and TypeScript.
5. Next.js App Router.
6. shadcn/ui on Base UI, Tailwind CSS 4, and namespaced regular CSS (effective November 8, 2026; Ant Design later removed; the Stage 5 removal of Tailwind/shadcn is superseded).
7. Zod validation.
8. TanStack Query for appropriate async state.
9. Thin route composition.
10. Shared domain contracts.
11. No business rules duplicated unnecessarily in components.
12. Protected business records are accessed through the AFHomes API.
13. No client-side production secrets.
14. Typed HTTP repositories and `/api/v1` as the data path.
15. No browser persistence of business records; TanStack Query is cache only.
16. Local database records survive browser refresh and use the SQL Connect Emulator through `/api/v1`.
17. Development identities never become production authentication.
18. Permission-aware navigation.
19. Server-side authorization remains authoritative.
20. Record-level privacy remains protected.
21. Historical genealogy attribution remains intact.
22. Payment submission is not Finance verification.
23. Confirmed Sale is not necessarily Fully Paid.
24. Fully Paid does not automatically mean Active Membership.
25. Commission approval is manual.
26. Approved Commission is not automatically Paid Commission.
27. Stay Points earning capacity is not spendable balance.
28. Reserved points are not finally consumed points.
29. Gold supplementary holders share one membership points pool.
30. Official identifiers come from the authoritative backend process.
31. Reports use approved source metrics.
32. Public verification respects disclosure restrictions.
33. Public CMS architecture remains supported.
34. Live Redemption remains disabled; the staff prototype was retired on 2026-11-26.
35. Services remains disabled.
36. Customer Portal stages after stage 1 (2026-12-27) are a future implementation phase.
37. Mobile is a future implementation phase.
38. Frontend configuration must accommodate authorized business-policy changes.
39. Existing signed contract rights are not overridden by current UI defaults.
40. Documentation does not authorize application implementation.

---

## 44. Cross-Document References

- `docs/development/architecture.md` — system architecture.
- `docs/development/backend.md` — backend architecture.
- [Database guide](database.md) for PostgreSQL and server-side SQL Connect.
- `docs/development/security.md` — security.
- `docs/development/testing.md` — testing.
- `docs/development/implementation.md` — phases.
- `docs/development/deployment.md` — deployment.
- `docs/development/README.md` — navigation.
- `docs/business-rules/01–14` — authoritative business rules.

---

## 45. Implementation Acceptance Criteria

### Architecture
- [ ] Next.js App Router explicitly selected.
- [ ] React and TypeScript.
- [ ] Single modular monolith.
- [ ] No unapproved separate frontend/backend applications.
- [ ] Panel boundaries.
- [ ] Shared domain architecture.
- [ ] Server-only database boundaries.
- [ ] Future Customer/Mobile correctly deferred.

### Frontend Stack
- [ ] shadcn/ui primitives in `src/shared/ui/`, Tailwind CSS 4 configured with the preserved tokens; no Ant Design anywhere.
- [ ] Namespaced feature-scoped CSS for custom classes, no CSS Modules.
- [ ] Zod.
- [ ] TanStack Query.
- [ ] Typed API adapters.
- [ ] HTTP repositories and emulator-backed data.

### Panels
- [ ] Admin/Operations.
- [ ] Public.
- [ ] IST/SVD/SSM/SM.
- [ ] OST.
- [ ] Future Customer.
- [ ] Panel-specific design themes.
- [ ] Role-aware navigation.

### Business Modules
- [ ] Organization and Roles.
- [ ] Sales Network.
- [ ] Genealogy.
- [ ] Accreditation.
- [ ] Customers.
- [ ] VIP Products.
- [ ] Contracts.
- [ ] Sales.
- [ ] Finance.
- [ ] Commissions.
- [ ] Membership.
- [ ] Stay Points.
- [ ] Reports.
- [ ] Audit.
- [ ] Redemption staff prototype retired 2026-11-26; live use disabled.
- [ ] Disabled Services.

### Data and Security
- [ ] Local database records survive browser refresh.
- [ ] No browser persistence of business records; TanStack Query is cache only.
- [ ] No direct database mutation in components.
- [ ] Cache isolation.
- [ ] Server-authoritative validation.
- [ ] RBAC.
- [ ] Record-level visibility.
- [ ] Public privacy.
- [ ] No client database credentials.
- [ ] No unauthorized automatic financial transitions.

### Quality
- [ ] Responsive design.
- [ ] Accessibility.
- [ ] Loading/error/empty states.
- [ ] Typed forms.
- [ ] Frontend testing.
- [ ] Performance.
- [ ] Implementation phase alignment.
- [ ] Cross-document consistency.

Only mark criteria complete if actually documented. Documentation completion is not proof of implemented functionality.

---

## Completion Report

- **File created/updated:** `docs/development/frontend.md` (rewritten/expanded).
- **Frontend architecture coverage:** Next.js App Router, React/TypeScript, folder structure, panel architecture, UI design system, state management, HTTP data and API integration, typed adapters, security, frontend testing.
- **Portal coverage:** Admin/Operations, Public, IST, OST, Future Customer.
- **Business module coverage:** Organization/Roles, Sales Network, Genealogy, Accreditation, Customers, VIP Products, Contracts, Sales, Finance, Commissions, Membership, Stay Points, Reports, Audit, retired Redemption staff prototype (historical), disabled Services.
- **Cross-document consistency:** Aligned with architecture.md and business rules 01–14. No material conflicts.
- **Frontend implementation readiness:** Sufficient direction for future Phase 1 frontend task. Material unresolved dependencies: auth framework compatibility, exact API contracts, storage provider selection, feature flag mechanism.
- **Validation results:** Markdown structure validated; relative links verified; architecture and business-rule consistency checked; git diff inspection performed.
- **Execution safety:** Application code modified: No. Application scaffold created: No. Database modified: No. APIs implemented: No. Other documentation modified: No. New development files created: No. Git commit: No. Git push: No. Git merge: No. Deployment: No. Redemption live use enabled: No; staff prototype retired 2026-11-26. Services enabled: No.

Historical note: this stop point applied before Phase 1 implementation. The local full-stack build now exists; staging, production and deployment still require authorization. Status note (2026-11-28): the local build is committed as `d821855`; the Redemption staff prototype was retired on 2026-11-26 (doc 10 amendment).

## 41. Official UI Component Standard — shadcn/ui on Base UI (supersedes Ant Design first, effective November 8, 2026)

`AGENTS.md` section 8 is the authoritative UI standard; this section summarizes it. The foundation is shadcn/ui on Base UI primitives, Tailwind CSS 4, and namespaced custom CSS, with TanStack Table for advanced directories and Lucide icons. `class-variance-authority`, `clsx`, and `tailwind-merge` are permitted supporting utilities. CSS Modules, project-authored CSS-in-JS, and competing component systems remain prohibited.

1. Reusable primitives live in `src/shared/ui/`; composed shared components, forms, and hooks live in `src/shared/`; feature interfaces stay in `src/panels/`.
2. Compose existing primitives first; build a new primitive only when none can be composed and document the reason.
3. Tailwind utilities for layout, spacing, and typography; regular CSS for specialized presentation; custom classes use namespaced kebab-case names (utility classes exempt). Preserve `src/theme/tokens.css` until a visual redesign is approved.
4. Ant Design was removed in commit 22c9b4f; do not reintroduce it.
5. Each migration milestone requires explicit owner approval, must preserve CRUD behavior, validation, permissions, business rules, and repository contracts, and is verified with tests, TypeScript, lint, production build, and browser workflows.
6. Accessibility and responsiveness are mandatory. Future AI coding agents must follow `AGENTS.md`.

*Supersession note:* the earlier "Ant Design First" standard (Stage 5), which removed Tailwind, shadcn/ui, and Base UI, is superseded by the November 8, 2026 owner decision above.

## Consistency update (2026-11-12)

Aligned with the business-rule documents as rewritten on 2026-11-12. No architecture decision changed.

1. Section 10: Public Customer Lookup removed from the Public Panel (owner ruling R11; doc 11 §21).

## Plain screen words (2026-11-16)

Screens use plain words, not the official terms of the business-rule documents (owner decision UI19). The mapping lives in `docs/implementation/decision-register.md` (UI19). New screens use the screen word; code identifiers, routes and stored values keep the official names.

## Amendment (2026-12-27, member portal stage 1)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. This amendment takes precedence over earlier text in this document only where they differ. Design: `docs/implementation/member-portal/README.md`.

1. The Customer Panel now has sign-in, activate, home, card, points, yearly gifts, history, purchases and profile pages, in English and Filipino.
2. Pages are rendered on the server from one member read. Sign-out loads a new page, so no member data stays on a shared phone.
3. Nothing from later stages is shown: no claim, booking, buying or QR.
