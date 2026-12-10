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

**First time, with no saved data** (a fresh clone always starts here: the folder `.firebase/` is not stored in Git, so there is no baseline to import):

```powershell
npm run emulators -- --export-on-exit=.firebase/local-baseline
```

A fresh clone has an empty database. Keep the emulators running. Then, in a **second** terminal, load the sample data. This clears what is in the emulator, so run it only on a fresh setup:

```powershell
npm run db:seed:fixtures
```

This loads made-up sample records (sellers, customers, contracts, sales, payments) and one sign-in account for each role. It is the one to use for development. `npm run db:seed` alone loads only the Super Administrator account and the confirmed reference data (products, price schemes, lists), with no customers or sales.

When the seed finishes, go on to step 5. Leave the emulators running.

**Later, with your own saved data** (only after you have run the first-time steps once and stopped the emulators once with `Ctrl+C`, which saves your data to `.firebase/local-baseline` on your computer):

```powershell
npm run emulators -- --import=.firebase/local-baseline --export-on-exit=.firebase/local-baseline
```

Stop with `Ctrl+C` once, and wait a few seconds. This saves your changes back to `.firebase/local-baseline`.

Leave this terminal open while you work.

## 5. Start the app (terminal 2)

```powershell
npm run dev
```

Open **http://localhost:3000** in your browser.

## 6. Sign in

After `npm run db:seed:fixtures`, sign in at http://localhost:3000/login with a sample account. The account list and the shared sample password are at the top of `src/data/seed/dev-credentials.ts`. These accounts exist only on your computer.

- `dev-super-admin`, the first row: full access.
- Rows marked `admin`, `staff` and `sales`: Administrator, office staff (Finance, HR, Clerk) and the sales network (SVD, SSM, SM, OST).

Sign in with different accounts to see each role's screens. Do not put real customer data in the emulator.

## 7. Check your change

Run these before you open a Pull Request:

```powershell
npm run lint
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
| Login fails or the screen shows no data | Emulators are not running, or they were started without data. Run `npm run db:seed:fixtures` on a fresh setup. |
| Page errors after a pull or branch switch | Stop `npm run dev`, delete the `.next` folder, run `npm run dev` again. Ask the owner before deleting anything else. |
| `npm install` fails | Confirm `node -v` shows `v24`. |

## 10. Rules for local work

- **Seed commands clear data.** `npm run db:seed` and the other `db:` commands replace the records on the emulator. Run them only when you mean to reset.
- **Never point local work at production.** The `.env` files used here point at this computer. Do not copy production settings into them.
- **Do not commit secrets.** Keep local `.env*` files out of Git.
