# AFHomes Platform

Next.js web application for AFHomes: sales network, customers, VIP contracts, payments, commissions, membership and Stay Points. The app calls `/api/v1` and uses Firebase emulators locally. Production is live on Firebase App Hosting since 2026-12-08.

## Stack

Next.js (App Router), React, TypeScript, shadcn/ui on Base UI, Tailwind CSS 4, TanStack Query and Table, Lucide, Vitest and Testing Library. Check `package.json` for exact versions.

Local development uses emulated Firebase Auth, SQL Connect with PostgreSQL, and Storage. Production uses Firebase App Hosting with the approved Firebase Auth, SQL Connect and private Cloud Storage. See the [Localhost → Production roadmap](docs/implementation/02-full-stack/README.md) for the order and required approvals.

## Run locally with saved data

New to the project? Follow the step-by-step guide in [docs/development/local-setup.md](docs/development/local-setup.md). The commands below are the short version.

```bash
npm install
npm run emulators -- --import=.firebase/local-baseline --export-on-exit=.firebase/local-baseline
```

Use the import command when the local export exists. Stop the emulators normally so they save changes. In a second terminal, start the app:

```bash
npm run dev                # http://localhost:3000
```

For a fresh setup with no saved data, use `npm run emulators`, then run `npm run db:seed` for one Super Administrator and reference data, or `npm run db:seed:sample` for the small sample database and local sign-ins. `npm run db:seed:test` loads the same small dataset on the disposable test emulators only. **Every seed command clears records on its target.** Keep seed commands out of your normal startup. Run a seed only when you mean to initialize a fresh database or replace its current data.

## Run tests in a separate database

Start the disposable test emulators in one terminal:

```bash
npm run emulators:test
```

In a second terminal, load the test records and run the emulator suites:

```bash
npm run db:seed:test
npm run test:emulators
```

Run the remaining checks separately:

```bash
npx vitest run src/panels src/modules src/shared src/data src/proxy.test.ts
npm run lint
npm run check:names
npm run test:names
npm run test:hooks
npm run build
npx tsc --noEmit
```

See the [testing guide](docs/development/testing.md#91-local-emulators) for the separate ports and test setup.

## Documentation

- [AGENTS.md](AGENTS.md) sets the operating rules. The owner controls merges, releases, and deployments; collaborators may stage, commit, and push only `claud/develop`.
- [Git workflow](docs/development/git-workflow.md) explains the branch rules: `claud/develop` and `orlando/develop` feed `develop` through Pull Requests.
- [Documentation index](docs/README.md) groups the rules, technical guides, implementation plans, and the implementation review.
- [Business rules](docs/business-rules/README.md) are authoritative for business behavior.
- [Development guides](docs/development/README.md) describe the technical design.
- [Implementation index](docs/implementation/README.md) links to the feature roadmap, full-stack environment guides, and decision register.
