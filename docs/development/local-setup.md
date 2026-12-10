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
4. **Firebase CLI**: `npm install -g firebase-tools`. Check: `firebase --version`.

Restart the terminal after installing, so the new commands are found.

## 3. Get the code

```powershell
git clone https://github.com/orlando-afhomes/afhomes-platform.git
cd afhomes-platform
git switch claud/develop
npm install
```

Collaborators work only on `claud/develop`. See [git-workflow.md](git-workflow.md).

## 4. Start the emulators (terminal 1)

**First time, with no saved data:**

```powershell
npm run emulators
```

Keep the emulators running. Then, in a **second** terminal, load the sample records. This clears what is in the emulator, so run it only on a fresh setup:

```powershell
npm run db:seed
```

When the seed finishes, go on to step 5. Leave the emulators running.

**Later, with saved data** (after the owner or you saved a baseline):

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

Sample accounts (emails and passwords) are in `src/data/seed/dev-credentials.ts`. Use the sales accounts for seller screens and the staff or admin accounts for office screens. Do not use real customer data in the emulator.

## 7. Check your change

Run these before you open a Pull Request:

```powershell
npm run lint
npx tsc --noEmit
npx vitest run src/panels src/modules src/shared src/data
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
| Login fails or the screen shows no data | Emulators are not running, or they were started without data. Run `npm run db:seed` on a fresh setup. |
| Page errors after a pull or branch switch | Stop `npm run dev`, delete the `.next` folder, run `npm run dev` again. Ask the owner before deleting anything else. |
| `npm install` fails | Confirm `node -v` shows `v24`. |

## 10. Rules for local work

- **Seed commands clear data.** `npm run db:seed` and the other `db:` commands replace the records on the emulator. Run them only when you mean to reset.
- **Never point local work at production.** The `.env` files used here point at this computer. Do not copy production settings into them.
- **Do not commit secrets.** Keep local `.env*` files out of Git.
