# Local Setup: Run AFHomes on Your Computer

This guide starts the whole app on `http://localhost:3000` using local Firebase emulators. Nothing here touches the production Firebase project. Follow the steps in order.

## 1. What runs where

| Part | What it is | Where it runs | Port |
|---|---|---|---|
| Frontend | Screens (Next.js, React) | `src/app/`, `src/panels/` | 3000 |
| Backend | API at `/api/v1` and server services | `src/app/api/v1/`, `src/server/` (runs inside the Next.js app) | 3000 |
| Login | Firebase Auth emulator | local | 9099 |
| Database | SQL Connect with PostgreSQL emulator | local | 9399 |
| Files | Storage emulator (receipts, documents) | local | 9199 |

You run two terminals: one for the emulators (login, database, files), one for the app (frontend and backend).

## 2. Install the tools (once)

1. **Node.js 24** (the project requires `24.x`, see `package.json` `engines`). Check: `node -v`.
2. **Git**. Check: `git --version`.
3. **Java 21 or newer**. The Firebase database emulator needs it. Check: `java -version`.
4. **Firebase CLI**: installed with the project by `npm install` (step 3). After that, check with `npx firebase --version`. No global install is needed.

Restart the terminal after installing, so the new commands are found.

## 3. Get the code

```powershell
git clone https://github.com/orlando-afhomes/afhomes-platform.git
cd afhomes-platform
git switch claud/develop
npm install
```

Collaborators work only on `claud/develop`. The switch above checks out the existing branch from `origin`; if Git says the branch is unknown, stop and ask the owner instead of creating one. See [git-workflow.md](git-workflow.md).

## 4. Start the emulators (terminal 1)

```powershell
npm run emulators
```

This restores the saved data in `.firebase/local-baseline` and saves everything back when the emulators stop. Entered records survive a normal stop and the next start.

To save a snapshot at any time while the emulators run, use `npm run db:save`. Stop the emulators with a single `Ctrl+C` and wait, because closing the terminal window or force-killing skips the automatic save.

A fresh clone has no saved data, so its first start is empty. Load the sample records once, in a **second** terminal:

```powershell
npm run db:seed:sample
```

This loads made-up sample records (sellers, customers, contracts, sales, payments) and 11 emulator sign-ins. It is the one to use for development. `npm run db:seed` alone loads only the Super Administrator account and the confirmed reference data (products, price schemes, lists), with no customers or sales.

A seed command clears what is in the emulator, so run it only on a fresh setup or when you mean to reset. To reset later, stop the emulators, start them empty with `npm run emulators:fresh`, run the seed again, then stop with `Ctrl+C` once so the seeded data is saved.

When the seed finishes, go on to step 5. Leave the emulators running.

## 5. Start the app (terminal 2)

```powershell
npm run dev
```

Open **http://localhost:3000** in your browser. On Windows, `npm run dev` disables Node's source-map flag for Turbopack to avoid a CSS worker crash. Automatic reload still works, but server stack traces may point to compiled code. If Turbopack still fails, use `npm run dev -- --webpack` instead.

### Fast preview for demos and performance checks

With the local emulators still running, use `npm run preview:local` and open **http://localhost:3100** after the build finishes. This builds the app before you open it, so the first visit doesn't wait for development compilation. It uses the same local emulator data, including any edits you make in the preview.

The preview only listens on this computer. It does not reload code changes: stop it with `Ctrl+C` and rerun the command to pick up edits. Use `npm run dev` when you want changes to reload as you work.

## 6. Sample accounts

Open [the local sign-in page](http://localhost:3000/login). All 11 sign-in accounts use `P@ssword`. These accounts exist only after `npm run db:seed:sample`; the clean seed (`npm run db:seed`) has one account only: `orlandodelacruz@afhomes.com.ph` / `Afhomes@2026`. These accounts and these passwords are for local emulators only. Never use or copy them into production.

| Name | Email | Role | What you can try |
| --- | --- | --- | --- |
| Orlando Dela Cruz | orlandodelacruz.afhomes@gmail.com | Super Administrator | Manage platform settings and access. Heads Smart System. |
| Claud Mars Jimenez | claudmarsjimenez.afhomes@gmail.com | Super Administrator | Manage platform settings and access. |
| Antonio Sample Reyes | antonio.reyes@sample.afhomes.test | Administrator | Review and approve records. |
| Beatriz Sample Lopez | beatriz.lopez@sample.afhomes.test | Clerk | Complete customer applications and enter receipts. |
| Carlos Sample Mendoza | carlos.mendoza@sample.afhomes.test | GSD | Sign in to the staff area. |
| Diana Sample Cruz | diana.cruz@sample.afhomes.test | Finance | Verify receipts and review collections. |
| Elena Sample Garcia | elena.garcia@sample.afhomes.test | HR | View and manage staff within HR permissions. |
| Ramon Sample Villareal | ramon.villareal@sample.afhomes.test | SVD | View the sample sales team. |
| Sofia Sample Aquino | sofia.aquino@sample.afhomes.test | SSM | View the team below the SVD. |
| Miguel Sample Navarro | miguel.navarro@sample.afhomes.test | SM | View the team below the SSM. |
| Lucia Sample Torres | lucia.torres@sample.afhomes.test | OST | View her own sales records. |
| Patricia Sample Bautista | patricia.bautista@sample.afhomes.test | Gold member | Find her fully paid contract in the app. She has no login. |

### How to load sample data

1. Start the local emulators as shown in step 4.
2. Run `npm run db:seed:sample` once. It replaces all data on the target emulators. Use it only on a fresh setup or when you intend to reset.
3. Start the app and sign in with an account above.

### How to delete sample data

1. Stop the app so nobody changes records during cleanup. Keep the local emulators running.
2. Run `npm run db:sample:clear` and review what it would remove.
3. Run `npm run db:sample:clear -- --apply` when you are ready to remove those records.

Both Super Administrators, their staff records, and reference data stay. If other records depend on sample data, the command stops and reports the dependency. To restore the sample data, run `npm run db:seed:sample` when you are ready to reset the local database.

### Sample data on the live website

Owner only. `npm run live:sample` rehearses on the test emulators (`npm run emulators:test`, then a clean seed with `node --env-file=scripts/test-api.env node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/db-seed.ts`). The live steps are in the [deployment runbook](../deployment/deployment-record.md).

## 7. Check your change

Run these before you open a Pull Request:

```powershell
npm run lint
npm run check:names
npm run test:names
npm run test:hooks
npx tsc --noEmit
npm test -- --exclude "src/server/**" --exclude "src/app/api/**"
npm run build
```

Integration tests use a separate set of emulators so your normal data is not touched:

```powershell
npm run emulators:test
```

In a second terminal:

```powershell
npm run db:seed:test
npm run test:emulators
```

Stop the test emulators when done.

## 8. Stop everything

1. In the app terminal, press `Ctrl+C`.
2. In the emulator terminal, press `Ctrl+C` once and wait so the data saves.

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `port 3000 is already in use` | Another app is running. Stop it, or close the old terminal. |
| `port 9099`, `9399` or `9199` in use | An emulator is still running. Stop it with `Ctrl+C`, then start again. |
| `java` not found, or the database emulator fails to start | Install Java 21 or newer, restart the terminal, and check `java -version`. |
| Login fails or the screen shows no data | Emulators are not running, or they were started without data. Run `npm run db:seed:sample` on a fresh setup. |
| Page errors after a pull or branch switch | Stop `npm run dev`, delete the `.next` folder, run `npm run dev` again. Ask the owner before deleting anything else. |
| `npm install` fails | Confirm `node -v` shows `v24`. |

## 10. Rules for local work

- **Seed commands clear data.** `npm run db:seed` and the other seed commands replace the records on the emulator. Run them only when you mean to reset.
- **Never point local work at production.** The `.env` files used here point at this computer. Do not copy production settings into them.
- **Do not commit secrets.** Keep local `.env*` files out of Git.
