# AFHomes Platform

Next.js web application for AFHomes: sales network, customers, VIP contracts, payments, commissions, membership and Stay Points. The app calls `/api/v1` and uses Firebase emulators locally. All 20 recorded findings passed on Vercel staging. The Firebase hosting rehearsal and production launch are pending. [Staging QA results](docs/implementation/02-full-stack/02-staging/qa-records/errors.md)

## Stack

Next.js (App Router), React, TypeScript, shadcn/ui on Base UI, Tailwind CSS 4, TanStack Query and Table, Lucide, Vitest and Testing Library. Check `package.json` for exact versions.

Local development uses emulated Firebase Auth, SQL Connect with PostgreSQL, and Storage. The Vercel staging pilot uses hosted Firebase Auth and SQL Connect with private Supabase Storage. Firebase App Hosting is the first production choice after a separate staging rehearsal, with Cloud Run as the fallback. See the [Localhost → Staging → Production roadmap](docs/implementation/02-full-stack/README.md) for the order and required approvals.

## Run locally with saved data

```bash
npm install
npm run emulators -- --import=.firebase/local-baseline --export-on-exit=.firebase/local-baseline
```

Use the import command when the local export exists. Stop the emulators normally so they save changes. In a second terminal, start the app:

```bash
npm run dev                # http://localhost:3000
```

For a fresh setup with no saved data, use `npm run emulators` and see the [local baseline](docs/implementation/02-full-stack/02-staging/qa-records/baseline-cleanup/closeout.md#regular-localhost). **Every seed command clears records on its target.** Keep seed commands out of your normal startup. Use `npm run db:seed` only when you mean to initialize a fresh database or replace its current data.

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
npm run build
npx tsc --noEmit
```

See the [testing guide](docs/development/testing.md#91-local-emulators) for the separate ports and test setup.

## Documentation

- [AGENTS.md](AGENTS.md) sets the operating rules. Only the project owner controls Git staging, commits, and pushes.
- [Documentation index](docs/README.md) groups the rules, technical guides, implementation plans, and QA records.
- [Business rules](docs/business-rules/README.md) are authoritative for business behavior.
- [Development guides](docs/development/README.md) describe the technical design.
- [Implementation index](docs/implementation/README.md) links to the feature roadmap, full-stack environment guides, and decision register.
