# AGENTS.md — AFHomes Platform AI Agent Operating Instructions

> Permanent operating instructions for Claude Code, OpenCode, Codex, GitHub Copilot, and other AI coding agents.
>
> This file governs how agents work. It is not the source of business truth. Business behavior is defined by `docs/business-rules/01–14`. Technical design is defined by `docs/development/*.md`. Project context is defined by `docs/project.md`.

---

## Git and Deployment Authorization

The project owner controls Git staging, commits, pushes, merges, branch changes, and deployments. By default, AI agents must not perform these actions. When the project owner directly commands a specific action, that command authorizes the agent to perform only the named action and its necessary steps. Wait for an explicit command before each separate action. Do not infer authorization from task completion, a prior command, a plan, or a general request to prepare or review work. The only exception is the standing permission in the Collaborator Git rules below, which applies to `claud/develop` only.

- A direct command to commit authorizes the necessary Git staging within the requested scope. Push and deploy each need their own explicit instruction. For the GitHub-connected production App Hosting backend, the owner's approved merge into the protected `release/v1.0` branch authorizes the automatic app rollout of that commit. Owner decision, 2026-12-08: the release branch no longer requires a pull request or the Verify release check, and the owner may command a direct push to it ("merge it without PR"); force-push and deletion stay blocked. `develop` is for local development and emulator testing. Production migrations, Storage rules, and recovery actions retain separate authorization.
- The owner authorizes use of their Google Chrome session to open the Firebase Console and inspect the `afhomes-platform` project. Use that session for Firebase schema, private Storage, hosting, or deployment changes when the owner explicitly commands the specific change. Browser access alone does not authorize provisioning, billing changes, migrations, access changes, deletion, or deployment. Follow browser and platform safeguards and hand off any step that requires owner interaction.
- Use localhost Firebase emulators for routine staging and release tests. The launch target is one production app deployment and one production database in `afhomes-platform`. Use restricted production access for final hosted checks. Production test records require explicit approval. A temporary hosted test environment needs separate approval if local testing cannot cover a release risk.

Without an explicit project-owner command, AI agents must not run the following (except the actions the Collaborator Git rules below allow on `claud/develop`):

```bash
git add
git commit
git commit --amend
git push
git push --force
git push --force-with-lease
git merge
git rebase
git cherry-pick
git reset --hard
git clean
git stash
git checkout
git switch
git tag
```

Also prohibited:

- Automatic staging, commits, or pushing, including IDE or tool-triggered Git synchronization.
- GitHub API commits or file updates that create commits.
- Creating or pushing branches through external tools; PR merging.
- Running scripts or tools that indirectly perform prohibited Git operations.
- Deleting, replacing, or rewriting Git history.
- Changing remote Git configuration without authorization.
- Modifying Git hooks or automation to enable commits or pushes.
- Allowing another agent or subagent to perform these operations on behalf of the main agent.

These restrictions apply when the owner has not explicitly commanded the specific action, even when an implementation is complete, tests pass, a tool offers automatic synchronization, or an earlier workflow suggests the action.

Allowed read-only inspection: `git status --short`, `git diff`, `git diff --check`, `git log`, `git show`, `git branch --show-current`, `git rev-parse HEAD`. Other commands only when clearly read-only and safe. Do not automatically run `git fetch` or `git pull`.

### Collaborator Git rules (owner decision, 2026-12-10)

Repository branches are fixed: `develop` (integration), `main`, `release/v1.0` (owner-only), `orlando/develop` (owner's working branch), and `claud/develop` (collaborator's working branch). These rules apply to every agent working for the collaborator, and to the collaborator directly.

- Only the project owner creates branches. Never create, rename, or delete a branch, and never push to a branch that does not exist yet.
- Fixed order of work: (1) get the latest `develop` into `claud/develop` before any change, (2) make the changes, (3) commit and push to `claud/develop`, (4) open a Pull Request into `develop`. Never skip or reorder these stages.
- Work only on `claud/develop`. Before any change, run `git branch --show-current`. If the result is not `claud/develop`, stop and report.
- The collaborator's changes reach `develop` through a Pull Request from `claud/develop` into `develop`. Only the owner merges it, using squash merge. The collaborator and agents working for the collaborator never push to `develop`, `main`, `release/v1.0`, or `orlando/develop`. The owner has full authority over their own changes: they may use a Pull Request or push to `develop` directly, when they directly command it.
- These rules are enforced by this document, not by GitHub settings.
- Allowed on `claud/develop` only: stage and commit the collaborator's own changes, push `claud/develop`, open a Pull Request, and merge `develop` into `claud/develop` to catch up after the owner's merge. When that catch-up produces conflicts, stop and ask the owner.
- Forbidden for agents: force-push, rebase, reset, clean, stash, tag, delete a branch, merge into any branch other than `claud/develop`, deploy, or change repository settings.
- The owner's direct-command rule above still governs the owner's own sessions.

The step-by-step routine is in [docs/development/git-workflow.md](docs/development/git-workflow.md).

If a requested action requires an operation beyond the owner's explicit command, stop before that operation and ask the owner to command it directly.

At the end of every implementation task, report the modified files and validation results, then STOP. Include the exact declaration:

Report every Git or deployment operation performed. When none were performed, say so. When the owner explicitly commanded them, identify the action and its result.

Never treat any historical commit as a required HEAD.

---

## 1. Project Identity and Repository Verification

- Official name: **AFHomes Platform**. Company-facing UI spelling: **AFhomes**. Repository: `afhomes-platform`. Branches: `develop` is the integration branch. Working branches: `orlando/develop` (owner) and `claud/develop` (collaborator); both merge into `develop` through Pull Requests. Reported remote: `https://github.com/orlando-afhomes/afhomes-platform.git` (verify, do not assume).
- This is a new standalone application. Do not confuse it with the older Supabase-based AFHomes app, `ClaudAfhomes/AFhomes-ecofarm-v2`, or the earlier MongoDB conversion experiment, and do not use them as an implementation source without explicit owner authorization. Branch policy: see "Collaborator Git rules" above.
- Do not introduce V1/V2/V3/2.0 into application branding or canonical business-rule titles. Technical API versioning such as `/api/v1` is allowed.
- Before authorized file changes, verify `pwd`, `git branch --show-current`, `git status --short`. If the directory or branch is unexpected (not the owner's `orlando/develop` or the collaborator's `claud/develop`), STOP and report.
- Preserve existing tracked and untracked files. Never delete, overwrite, or discard unrelated user work.

---

## 2. Authoritative Documentation

Read the relevant documents before implementation; do not load all of them by default.

- **Company source pack — first reference (owner instruction, 2026-11-26):** `C:\Users\SSD-ORLANDO\Documents\AFHomes Document\Business Rules` — NUM v6.2, the IST Commission and Clawback Addendum, the Upgrade Memorandum with the OCT rulings, the Commission System User Manual v2.3, the workbooks and the signed contracts. It is the company's own manual record and is read **first** for any business-rule question. The `docs/business-rules/` documents restate it for the platform; where they disagree, the source wins and the difference is reported to the project owner.
- Master context: `docs/project.md`.
- Business rules `docs/business-rules/`: `01-roles`, `02-network`, `03-accreditation`, `04-customers`, `05-products`, `06-issuance`, `07-payments`, `08-commissions`, `09-membership`, `10-redemption`, `11-reports`, `12-audit`, `13-performance`, `14-igp`.
- Development specs `docs/development/`: `README`, `architecture`, `frontend`, `database`, `backend`, `security`, `testing`, `implementation`, `deployment`, `permission-matrix`.
- Feature roadmap [docs/implementation/](docs/implementation/README.md) (FP1 to FP16 and `decision-register.md`). Use the [Full-stack implementation roadmap](docs/implementation/02-full-stack/README.md) for local testing, restricted hosted checks, and production release. These planning records do not authorize work.

Precedence: (1) latest verified explicit project-owner instructions, (2) canonical business-rule documents, (3) approved architecture/development specifications, (4) master project context, (5) verified historical material. The Git policy above overrides all of these as an agent-operation restriction.

Business rules are authoritative for business behavior. `AGENTS.md` must not become a competing source of business truth, and must not duplicate authoritative documents. The session snapshot in `workflow/save-session.md` (restored with `/load`) is a progress reference only, not authority over governing documents or code.

Some documentation is stale: claims of "documentation-only" or a specific current phase. Verify against the actual code and `package.json`; section 8 of this file governs the UI stack.

If documents conflict, report the exact files and sections, the conflicting requirements, the affected module, severity, whether it blocks the current task, and a recommended clarification. Never invent missing financial, legal, or security policies.

---

## 3. Architecture

Single Next.js application: **Panel-Based + Feature-Based Modular Monolith**. Verify actual versions from `package.json`.

| Layer | Technology |
|---|---|
| Framework | Next.js App Router, React, TypeScript |
| UI | shadcn/ui on Base UI primitives + Tailwind CSS 4 + namespaced custom CSS; TanStack Table; Lucide |
| Validation | Zod (used for `/api/v1` contracts and shared schemas; form migration pending) |
| Frontend async state | TanStack Query |
| Tests | Vitest + Testing Library |
| REST API | `/api/v1` via Next.js Route Handlers, exercised locally and on Vercel staging |
| Authentication | Firebase Auth, verified by the Next.js server, using local emulators or the production project |
| Authorization | Centralized RBAC plus record-level restrictions |
| Database | Firebase SQL Connect with PostgreSQL. SQL Connect Emulator for local testing, Cloud SQL for PostgreSQL for production. |
| File storage | Firebase Storage Emulator locally, private Cloud Storage for Firebase in production |
| Hosting | Local Next.js for routine testing. Firebase App Hosting for production if restricted launch checks pass, with Cloud Run as the fallback. The Vercel pilot is scheduled for retirement after an approved cutover. |

Do not introduce a separate Express or NestJS backend, microservices, separate frontend/backend repositories, Kubernetes, Turborepo, or unnecessary distributed infrastructure.

Source layout: `src/app/` (routes, layouts), `src/panels/` (panel UI), `src/modules/` (domain contracts, validation, rules), `src/data/` (typed contracts, HTTP repositories and seed data), `src/shared/` (composed shared components, forms, hooks, providers, utilities; `src/shared/ui/` for reusable shadcn/ui primitives), `src/theme/` (design tokens). `src/server/` holds the server services, API, auth and repositories; `src/config/` is planned and may not exist yet. Do not restructure existing files unnecessarily, generate empty files or directories in advance, or create files outside the authorized task.

Panels: Public (website, public accreditation verification, login entry; there is no public customer or card lookup) and Admin/Operations (Super Administrator, Administrator, HR, Finance, authorized staff, sales network). Sales hierarchy: **SVD → SSM → SM → OST**. OST must not receive unrestricted team-wide access. A Customer Portal and React Native/Expo app are future capabilities and must not be implemented without separate authorization. Business logic must not be duplicated across panels.

---

## 4. Frontend-First Development Policy

Frontend-first development is approved. The local full-stack build is committed; staging, production, migrations, infrastructure and deployment require separate explicit authorization.

Local development on the working branch uses the emulator database through `/api/v1`. Do not add browser-memory mock records or mock login to the application.

Backend (built locally; hosted environments when authorized): thin Route Handlers, centralized domain services, typed contracts, Zod validation, centralized authorization with record-level filtering, and server-only SQL Connect repositories using the Firebase Admin SDK. Use safe structured errors, duplicate-request protection, concurrency control, and audit logging for sensitive operations. Frontend navigation restrictions never substitute for server authorization. Critical multi-record operations and their audit events use a verified database transaction. Rehearse approved imports before production. Never run unauthorized database resets or migrations or auto-migrate records from the previous Supabase system. Synthetic mock data is not production data.

Sample records use the email domain `@sample.afhomes.test` (see `src/data/seed/sample-marker.ts`). When the owner or collaborator says “delete sample data”, run `npm run db:sample:clear` as a dry run, show the result, then run it with `--apply` once they confirm. Never delete the two Super Administrator accounts or any non-sample data. Never run it against a non-local target.

---

## 5. Critical Business Invariants

Summary only; canonical documents govern. Never assume module visibility grants authority for sensitive operations.

- **Roles (01):** centralized RBAC; multiple active roles where authorized; module permissions plus record-level scopes; protected Super Administrator; account-status restrictions; auditable role/access changes.
- **Network (02):** canonical SVD/SSM/SM/OST hierarchy; validate sponsor/parent links; prevent cycles; role-dependent upline/downline visibility; preserve historical sale attribution.
- **Accreditation (03):** AAI = IST, AAO = OST; follow approved creation, sponsorship, approval, renewal, suspension, expiry rules. Public verification: exact identifier search, restricted fields; no "Valid Until" is shown publicly for either class; staff screens show it.
- **Customers (04):** the customer identity and the VIP Number are distinct; keep draft versus submitted distinct; a seller starts a draft, the Clerk completes it and the Administrator approves; validate imports and prevent duplicates; there is no public customer or card lookup (owner, 2026-11-12).
- **Products/contracts (05):** tiers Bronze B1, Silver S1, Gold G1; configuration changes never rewrite finalized contracts; do not activate unapproved tier codes or schemes; never fabricate prices or terms.
- **Card issuance (06):** one VIP Number `YYMMDDNNNNNVTPMMS` for the Reservation Agreement, the Grant and the Card, issued when the signed Reservation Agreement is recorded, with a monthly sequence; validity starts on the Card Claim Date; prevent duplicates; never reuse or renumber issued numbers; no competing serial allocator. IGP uses a separate Series Number (doc 14).
- **Finance (07):** distinct states: payment submitted, Finance-verified, contract finalized, sale confirmed, fully paid, membership officially activated. Receipts are entered by a Clerk and approved by Finance, the Administrator or the Super Administrator; a sale counts at 25% approved collection. Receipt approval never auto-activates membership. Reversals preserve traceable history.
- **Commissions (08):** per-sale commission goes only to the closing seller (DSC) and the referrer (DRI), at each person's set rate frozen on the sale; VIP releases at 40% collected and is paid at month-end; leaders earn monthly BA, PA and PB; approved is not Paid, only confirmed disbursement is Paid; clawback recovery follows doc 08; prevent duplicate payouts.
- **Membership/Stay Points (09):** approved activation lifecycle; ledger-controlled points under the signed Grant's Annual Welcome Gift (fixed yearly tranches with weekday and weekend parts, released only when the yearly qualifying spend is met); preserve contractual benefits; prevent duplicate or invalid credits.
- **Redemption (10) and Services:** the staff QR/Stay Points prototype was retired on 2026-11-26 together with the mock layer (owner decision, F9): its repositories, screens, navigation entries and routes are retired with it as honest not-connected stubs — no navigation entry reaches them and every repository call is rejected — and Promo Points, member-QR scanning and restaurant reservations are retired with it. Live Redemption and Services remain disabled and require separate authorization before any build begins.
- **Reporting (11, 13):** authoritative source records, correct business event dates, historical attribution, no double-counting, role-based access, approved date filters.
- **Audit (12):** centralized history for sensitive actions; append-only for every role except the Super Administrator's permanent delete while Testing mode is on, which also keeps an append-only delete note; never log credentials or unnecessary sensitive data; preserve corrections; invent no retention durations.

### Unresolved decisions

Do not silently resolve these during development; verify canonical documents before treating a historical blocker as open or closed:

- Decided by the owner on 2026-11-12 (decision rounds R1 to R13; see `docs/implementation/decision-register.md` and the dated amendments in docs 01 to 14):
  - Gold price (₱390,000 installment, decided 2026-11-10), Silver ₱240,000, and Non-Standard authorization (doc 05).
  - One VIP Number for the RA, Grant and Card under NUM v6.2, and validity from the Card Claim Date (doc 06).
  - Expired accreditation does not block selling, and renewal issues a new AA number (doc 03).
  - Module versus operation permissions, and the Administrator and Super Administrator authority rule (doc 01).
  - Receipts, sale counting at 25%, commissions, allowances and clawback (docs 07, 08, 13).
  - Points under the signed Grant Welcome Gift rule (doc 09), Redemption rules (doc 10; staff prototype authorized 2026-11-17, live use still separately unauthorized), and IGP in scope (doc 14).
  - No public card lookup (doc 11). The November 12 interim retention rule was superseded by the working schedule below (doc 12).
  - Decided by the owner on 2026-11-22 (recorded in the dated amendments to business rules 08, 10, 12 and 14): IGP band digit `0` above ₱9M, `SUPERSEDED` means `Replaced`, and the Formal VIP Grant card level by price (editable); per-IST clawback offset once the Administrator records the signed addendum date; the starting points-per-night table, holiday calendar and venue cut-offs; a working ten-year retention schedule and the public Privacy Policy. Legal and the Data Protection Officer may still replace the retention and privacy wording, and Legal should confirm the clawback addendum before real payouts.
- Recorded 2026-11-23 (D-B reconciled): the mock stamps commission timing from the counted receipt date — late receipts are admitted to the first open month — and payout-list preparation requires the release month closed; remaining payout walkthroughs are tracked under Stage 5/6, not as a rule gap. Technical readiness checks are tracked in the [Full-stack roadmap](docs/implementation/02-full-stack/README.md), including hosted SQL Connect transaction behavior, hosting compatibility, and production domain, location, sizing, and cost review.

Unresolved commercial or infrastructure decisions do not automatically block independent frontend work.

---

## 6. Financial, Date, and Privacy Safety

- Philippine business context: use Asia/Manila business-date semantics; avoid timezone shifts for date-only fields.
- No uncontrolled JavaScript floating-point for authoritative money; follow the approved exact-money and rounding specifications.
- Keep sensitive documents and payment evidence out of unrestricted public locations. Prevent unnecessary personal-information exposure.
- Never reveal database credentials, authentication secrets, private tokens, government IDs, private financial details, or unapproved customer information.

---

## 7. Workflow, Authorization, and Testing

Every implementation milestone, task, phase, or feature requires explicit project-owner authorization before work begins. Documentation, a roadmap, planning, or prior verification is not authorization. Do not begin any phase, subphase, or feature automatically, silently expand scope, implement later phases, activate disabled modules, provision infrastructure, or perform Git operations. Use the [Full-stack environment guides](docs/implementation/02-full-stack/README.md) and [technical phase mapping](docs/development/implementation.md). Check the session snapshot (`/load`, `workflow/save-session.md`) and the code for current progress. `AGENTS.md` may be changed only when the owner authorizes it.

For every authorized task:

1. Confirm repository and branch; inspect the working tree.
2. Read relevant authoritative documents; determine boundaries, dependencies, and blockers.
3. Implement only authorized changes; preserve behavior outside the task. Never change approved business rules as a side effect or substitute an unapproved architecture.
4. Run appropriate tests; inspect changed files for regressions.
5. Produce the final report, then STOP.

When a requirement is ambiguous, distinguish a blocker for the current task, an issue affecting only a later module, and a nonblocking improvement.

Testing follows `docs/development/testing.md` (TypeScript, ESLint, build, component, unit, integration, API, security, transaction, end-to-end, accessibility, regression). Do not claim tests passed unless they ran. Do not claim browser visual verification from compilation alone. For financial operations verify idempotency, duplicate prevention, concurrency, reversal handling, reconciliation, and audit integrity. Use isolated test data; never erase ordinary developer records.

---

## Clarification Protocol (all AI harnesses)

When using `grill-me`, `writing-plans`, or any planning/interview workflow, ask the project owner before proceeding:

- Answered by click only: use the harness's selection UI (OpenCode `question` tool; Claude Code AskUserQuestion; Codex interactive choice prompt). Where a harness has no selection UI, print numbered options and accept a single number. Never require typing.
- Ask one question, or batch the independent questions whose prerequisites are already settled, up to 4 per call or the harness limit if lower. A question that depends on an unanswered question waits for the answer.
- Every question offers 2 to 4 concrete options, each with a one-line description of its effect.
- The recommended option is listed first and labelled "(Recommended)", with one line saying why.
- Never ask something the agent can determine from the repository, tools, or authoritative documents.
- Wait for the answers before proceeding or asking anything that depends on them. Never proceed on an assumption.

This applies to OpenCode, Codex, Claude Code, and any other agent reading this file.

---

## 8. UI Standards

**Production UI:** application-facing screens must not show developer notes, debug controls, temporary design-preview links, milestone labels, mock diagnostics, or internal commentary. Development-only tooling stays isolated and unavailable in production builds. Every visible control must serve a legitimate purpose; incomplete functionality is represented honestly.

### Official Frontend UI Architecture (owner decision, effective November 8, 2026)

The approved UI foundation is **shadcn/ui on Base UI primitives, Tailwind CSS 4, and namespaced custom CSS**. TanStack Table is approved for advanced directories and Lucide is the standard icon library. A future UI migration needs explicit owner approval.

**Component architecture**

1. `src/shared/ui/` holds reusable shadcn/ui primitives. `src/shared/` holds composed shared components, forms, hooks, and utilities. Feature interfaces stay in `src/panels/`; business rules stay in `src/modules/`; repository contracts stay in `src/data/`.
2. Preserve the existing validation helpers and the TanStack Query architecture. Zod is used for `/api/v1` contracts and shared schemas; form validation remains hand-written unless separately migrated.
3. Compose existing primitives first; build a new primitive only when none can be composed, and document the reason. No raw custom interactive controls where a suitable primitive exists.
4. Do not introduce another competing component system, CSS Modules, or new project-authored CSS-in-JS. SweetAlert2 is the approved library for confirmation pop-ups (see item 5) and is not a competing system.
5. Every confirmation, discard prompt and notice pop-up uses SweetAlert2 through the shared components in `src/shared/components/modern/` (`AppAlert`, `ConfirmDialog`, `NoticeDialog`, `useConfirmRun`), themed by `app-alert.css` and the shadcn button classes (owner decision, 2026-11-12). Do not call SweetAlert2 directly from feature code, and do not build another confirmation dialog. Form dialogs with fields stay on the shadcn Dialog, and toasts stay on Sonner.
6. Accessibility and responsiveness are mandatory: semantic HTML, keyboard navigation, visible focus, labels, dialog focus management, contrast, reduced motion, and appropriate loading, empty, and error states.

**Styling standards**

1. Use Tailwind CSS 4 utilities for layout, spacing, typography, and component styling; use regular CSS for specialized or complex presentation.
2. `class-variance-authority`, `clsx`, and `tailwind-merge` are permitted as supporting utilities.
3. Preserve the design tokens in `src/theme/tokens.css` and the existing brand palette until the owner approves a visual redesign. Add new tokens there; do not inline them.

**Class naming.** All developer-authored custom (non-utility) classes use descriptive kebab-case, feature-namespaced names (e.g. `account-page__toolbar`). Tailwind utility classes and React Fragments are exempt.

1. Prefer plain string classes. Never use numbered/random names (`div1`, `box2`) or bare generic names (`wrapper`, `container`, `title`).
2. Remove unnecessary wrappers instead of naming them.
3. Shared components (`PageContainer`, `PageHeader`) forward `className`.
4. Use theme tokens, component props, or narrow documented overrides. Move long, repeated utility strings into a shared component or a namespaced class.
5. Feature CSS lives beside its feature and is imported at the narrowest server route/layout boundary; root CSS keeps tokens, resets, and base only. Global styles persist across navigation: namespace everything, avoid order-dependent overrides.
6. Verify class names in browser DevTools; compliance is checked in review and browser DOM.

**File and folder naming.** Project-authored folders and files use lowercase kebab-case with at most two words, for example `customer-detail.tsx` and `sales-network/`. A word is a hyphen-separated part. Numeric ordering prefixes are markers and do not count. File-type markers do not count: `.test`, `.spec`, `.d.ts`, `.generated`, `.config`, `.fixture`, `.stories`. The React `use` prefix does count. Test files keep their subject and add `.test` (`record-dialog.test.tsx`). Only the owner creates exceptions; list them in `naming-ignore.json` with a reason. `npm run lint` enforces this through `scripts/check-names.mjs`.

---

## 9. Required Agent Reporting Format

Every completed implementation task starts with a short, plain-language summary of what changed, what was checked and found, and anything that needs attention. Use item A for this summary. Put items B through I below it as the required project record.

- **A. Task Summary:** what was implemented and why.
- **B. Files Changed:** created, modified, deleted.
- **C. Business-Rule Compliance:** relevant canonical documents and unresolved differences.
- **D. Technical Verification:** commands executed and actual results.
- **E. Security and Data Safety:** confirm no unauthorized access, persistence, or secret exposure.
- **F. Known Limitations:** unfinished work, blockers, deferred improvements.
- **G. Git Status:** current branch, initial HEAD, ending HEAD, working-tree state.
- **H. Unauthorized Operations Check:** whether any Git or infrastructure operation occurred unexpectedly.
- **I. Final STOP Declaration:** end with exactly:

**"Implementation completed within the authorized scope. Git and deployment actions were performed only when directly commanded by the project owner. STOP — awaiting further instructions."**

If any prohibited action occurred unexpectedly, disclose it instead of claiming compliance.

---

`AGENTS.md` is itself subject to the absolute Git policy.

**FINAL RULE: Perform Git or deployment operations only when the project owner directly commands each specific action. Otherwise, wait for the owner's command.**
