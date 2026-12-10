# Git Workflow

Owner: Orlando. Collaborator: Claud and any AI agent working for him. This page is the plain-language version of the rules in [AGENTS.md](../../AGENTS.md#collaborator-git-rules-owner-decision-2026-12-10).

## Branch map

| Branch | Who works on it | Purpose |
|---|---|---|
| `develop` | Owner merges only | Integration branch. Claud's changes land here through a Pull Request. The owner may use a Pull Request or push directly for their own changes. |
| `claud/develop` | Claud (and his AI) | Claud's only working branch. |
| `orlando/develop` | Owner | Owner's working branch. |
| `main`, `release/v1.0` | Owner only | Release branches. Not for daily work. |

No new branches are created by anyone except the owner. If you need a branch, ask the owner. GitHub does not block mistakes here, so these rules depend on following this page.

## Daily routine for Claud

Four stages, always in this order:

**1. Get the latest `develop` -> 2. Make your changes -> 3. Commit and push to `claud/develop` -> 4. Open a Pull Request into `develop`**

### Stage 1: Get the latest code from `develop` (before any change)

Never start work before this stage is finished.

```powershell
git branch --show-current
```

It must print `claud/develop`. If not, run `git switch claud/develop`, which checks out the existing branch from `origin`. If Git says the branch is unknown, stop and ask the owner; do not create one. Then:

```powershell
git fetch origin
git merge origin/develop
```

If the merge reports conflicts, stop and ask the owner (see "When something goes wrong").

### Stage 2: Make your changes

Work and test on `claud/develop`. Run the checks in [local-setup.md](local-setup.md#7-check-your-change) before moving on.

### Stage 3: Commit and push to your own branch

```powershell
git add <files you changed>
git commit -m "Short description of the change"
git push origin claud/develop
```

### Stage 4: Request a Pull Request

On GitHub, open a Pull Request from `claud/develop` into `develop`. Write what changed and how you checked it. Then wait: only the owner merges. Do not merge it yourself and do not push to `develop`.

## After the owner merges

The owner merges with **squash merge**, so `develop` gets one new commit per Pull Request. Your branch history is not copied into `develop`, so your branch will differ from `develop` even when your work is in. Before the next task, repeat Stage 1. That catch-up merge is the only merge you may run.

## When something goes wrong

- **Wrong branch:** stop. Do not commit. Switch to the existing `claud/develop` only if your uncommitted work belongs there; otherwise ask the owner. Never create a branch.
- **Merge conflict in Stage 1:** stop and send the owner the file names from `git status --short`. Do not resolve conflicts by guessing.
- **Push rejected:** stop and report the exact message. Do not force-push.
- **Need a new branch:** ask the owner.

## Never do

Force-push, rebase, reset, clean, stash, tag, delete a branch, push to `develop`, `main`, `release/v1.0`, or `orlando/develop`, merge into anything other than `claud/develop`, or change repository settings.
