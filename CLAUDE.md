@AGENTS.md

# CLAUDE.md — AFHomes Platform

Claude Code entry point. `AGENTS.md` (imported above) is mandatory governance and wins on any conflict, especially the Git rules and owner-approval gates.

## Project
- Repository `https://github.com/orlando-afhomes/afhomes-platform`; active development branch `full-stack` (the `develop` branch holds the verified localhost pilot; the `prototype` branch is frozen).
- The repository contains the full-stack app. Local development uses Firebase emulators. All 20 recorded findings passed on Vercel staging. Firebase hosting rehearsal, production, migrations, infrastructure and deployments require explicit owner authorization. [Staging QA results](docs/implementation/02-full-stack/02-staging/qa-records/errors.md)
- Progress: run `/load` to restore the latest session snapshot (`workflow/save-session.md`), then check the code. Neither overrides governing documents.
- Start every reply with my nickname. My nickname is Dos.

## Stack (verify in package.json)
- Next.js App Router, React, TypeScript; target UI is shadcn/ui on Base UI, Tailwind CSS 4, and namespaced custom CSS, with TanStack Table and Lucide (`AGENTS.md` section 8, effective November 8, 2026). Ant Design was removed in commit `22c9b4f`.
- TanStack Query, typed repository contracts, Vitest + Testing Library.
- Zod validates `/api/v1` contracts and shared schemas; form validation is still hand-written.
- Local stack: Firebase Auth, server-only SQL Connect with PostgreSQL, and private Firebase Storage through the emulators. Staging and production use hosted Firebase services. See the [Full-stack environment roadmap](docs/implementation/02-full-stack/README.md) for the Vercel demo and the Firebase App Hosting or Cloud Run release sequence.
- Do not reintroduce Ant Design. Never add CSS Modules, project-authored CSS-in-JS, or another component system. A future UI migration needs explicit owner approval.

## Source map
- `src/app/`: routes and layouts; keep thin.
- `src/panels/`: panel UI (`admin`, `public`).
- `src/modules/`: domain types, rules, logic per feature.
- `src/shared/`: composed components, forms, providers, utils; `src/shared/ui/` for shadcn/ui primitives.
- `src/data/`: repository contracts, HTTP repositories, seed data, query keys and hooks.
- `src/theme/`: `tokens.css` (preserved).

## Where to look (load only what the task needs)
- Business rules: `docs/business-rules/NN-*.md`. Roles 01, network 02, accreditation 03, customers 04, products 05, card issuance 06, finance 07, commissions 08, membership and points 09, redemption 10, reports 11, audit 12, sales reporting 13, IGP 14.
- [Implementation index](docs/implementation/README.md) for feature checklists and the decision log. Start the full-stack sequence from the [Full-stack roadmap](docs/implementation/02-full-stack/README.md). Planning documents do not authorize work.
- Technical design: `docs/development/` (`frontend.md` for UI, `testing.md` for tests, `implementation.md` for phases).
- Decision register: `docs/implementation/decision-register.md`. Read the relevant decision when a rule or status is unclear; it does not override the business rules.
- Some docs may still describe the project as documentation-only or Ant Design as present. Trust the code and `AGENTS.md` section 8.

## Working method
1. Inspect relevant files before changing them.
2. Substantial work: present a focused plan and wait for approval.
3. Build approved features through the existing typed HTTP repositories, authenticated API and server services on `full-stack`. Browser-memory mocks belong to the frozen prototype.
4. Validate forms, relationships, permissions, and lifecycle transitions.
5. Verify each module before advancing.
6. Report conflicting or incomplete rules; never invent behavior. Respect signed contracts, effective dates, and approved decisions. Do not apply V2 assumptions.
7. Reusable typed components, centralized validation and formatting, consistent design, responsive and accessible UI, no unfinished or developer-only controls in user pages.

## Verification
- Use `npm run lint`, `npm run build` and `npx tsc --noEmit`. Use the [disposable emulator setup](docs/development/testing.md#91-local-emulators) for integration tests.
- Run targeted tests first (`npx vitest run <path>`); the full suite is slow.
- Some pre-existing lint, typecheck and test failures were recorded during the UI migration. Separate pre-existing failures from new regressions and report real results only.
- A stale `.next` can cause false typecheck errors. Do not delete `.next` or generated files without permission.

## Reports
- Significant plans, audits, implementation reports, and QA reviews end with the Execution Recommendation block defined in the global `~/.claude/CLAUDE.md`. Do not copy the template here.
- Plan, Build, and QA are workflow phases. They are separate from the actual Claude Code permission mode, which is reported separately or as "not verified".

## Token efficiency
- Model and effort follow the global routing guidance. Avoid model switching and needless subagents.
- Grep paths and symbols, then read targeted ranges. No full-repo scans or repeated reads.
- Skip `node_modules`, `.next`, `tsconfig.tsbuildinfo`, and lockfiles unless needed.
- Keep output short: changed files, verification, blockers.
- Suggest compaction or a new session when switching major tasks.
