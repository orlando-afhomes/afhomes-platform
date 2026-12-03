# AFHomes Platform

Next.js web application for AFHomes: sales network, customers, VIP contracts, payments, commissions, membership and Stay Points. The local build is a full-stack application: the Next.js app calls `/api/v1` and runs against the Firebase emulators (Auth, Data Connect/PostgreSQL and Storage). Staging, production and deployment are planned.

## Stack

Next.js (App Router), React, TypeScript, shadcn/ui on Base UI, Tailwind CSS 4, TanStack Query and Table, Lucide, Vitest and Testing Library. Check `package.json` for exact versions.

The local full-stack setup uses Firebase Auth, SQL Connect with PostgreSQL, and private Cloud Storage for Firebase through the emulators. Staging and production use hosted Firebase services. The owner can use Vercel for a sample-data demo. Firebase App Hosting is the first production choice after staging verification, with Cloud Run as the fallback. See the [Localhost → Staging → Production roadmap](docs/implementation/02-full-stack/README.md) for the order and required approvals.

## Run

```bash
npm install
npm run emulators   # Firebase Auth, Data Connect, Storage (keep running)
```

In a second terminal, choose the data set and start the app:

```bash
npm run db:seed            # true data only: one Super Admin and reference data
npm run dev                # http://localhost:3000
```

For the test suites, load the synthetic records first:

```bash
npm run db:seed:fixtures
npm test
npm run lint
npm run build
npx tsc --noEmit
```

Business data lives in the local emulator database. `db:seed` and `db:seed:clean` load the true data only; `db:seed:fixtures` adds the synthetic records used by the emulator test suites. Every seed variant clears the local tables first. Run `db:seed:fixtures` before `npm test`; use `db:seed` for a clean manual walkthrough. Sign-in runs through Firebase Auth with a server-verified session.

## Documentation

- [AGENTS.md](AGENTS.md) sets the operating rules. Only the project owner controls Git staging, commits, and pushes.
- [Documentation index](docs/README.md) groups the rules, technical guides, implementation plans, and QA records.
- [Business rules](docs/business-rules/README.md) are authoritative for business behavior.
- [Development guides](docs/development/README.md) describe the technical design.
- [Implementation index](docs/implementation/README.md) links to the feature roadmap, full-stack environment guides, and decision register.
