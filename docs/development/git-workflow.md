# Git Workflow

Owner: Orlando. Collaborator: Claud and any AI agent working for him. This page is the plain-language version of the rules in [AGENTS.md](../../AGENTS.md#collaborator-git-rules-owner-decision-2026-12-10).

## Branch map

| Branch | Who works on it | Purpose |
|---|---|---|
| `develop` | Owner merges only | Integration branch. Every change lands here through a Pull Request. |
| `claud/develop` | Claud (and his AI) | Claud's only working branch. |
| `orlando/develop` | Owner | Owner's working branch. |
| `main`, `release/v1.0` | Owner only | Release branches. Not for daily work. |

No new branches are created by anyone except the owner. If you need a branch, ask the owner.

## Daily routine for Claud

1. Check your branch:
   ```powershell
   git branch --show-current
   ```
   It must print `claud/develop`. If not, run `git switch claud/develop`.
2. Catch up with `develop` before starting new work:
   ```powershell
   git fetch origin
   git merge origin/develop
   ```
3. Make your change, then run the checks in [local-setup.md](local-setup.md#7-check-your-change).
4. Commit and push to your branch:
   ```powershell
   git add <files you changed>
   git commit -m "Short description of the change"
   git push origin claud/develop
   ```
5. Open a Pull Request from `claud/develop` into `develop` on GitHub. Fill in what changed and how you checked it.
6. Wait. Only the owner merges. Do not merge it yourself and do not push more to `develop`.

## After the owner merges

The owner merges with **squash merge**, so `develop` gets one new commit per Pull Request. Your branch history is not copied into `develop`, so your branch will differ from `develop` even when your work is in. Before the next task, repeat step 2 above. This is the catch-up step; it is the only merge you may run.

## When something goes wrong

- **Wrong branch:** stop. Do not commit. Run `git switch claud/develop` only if your uncommitted work belongs there; otherwise ask the owner.
- **Merge conflict in step 2:** stop and send the owner the file names from `git status --short`. Do not resolve conflicts by guessing.
- **Push rejected:** stop and report the exact message. Do not force-push.
- **Need a new branch:** ask the owner.

## Never do

Force-push, rebase, reset, clean, stash, tag, delete a branch, push to `develop`, `main`, `release/v1.0`, or `orlando/develop`, merge into anything other than `claud/develop`, or change repository settings.
