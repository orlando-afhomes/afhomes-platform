# AFHomes Implementation Plan

Index of the implementation records, organized by phase. It does not authorize any work. Per `AGENTS.md` section 7, every phase, milestone and feature still needs explicit project-owner authorization before implementation starts.

## Phases

| Phase | Folder | Status | What it holds |
|---|---|---|---|
| 1 | [`02-full-stack/`](02-full-stack/README.md) | Local build complete; production live on Firebase App Hosting since 2026-12-08. | Authenticated API, Firebase Auth, SQL Connect, Storage, and connected frontend. See the [full-stack roadmap](02-full-stack/README.md). |

Shared record: [`decision-register.md`](decision-register.md), the decision register for all phases.

## Feature plans

- [AFHomes Help Center](help-center/README.md) — public and Staff Panel ticket submission through Google Forms, with private review for Orlando Dela Cruz. Production operations: [runbook](help-center/runbook.md).
- [Dynamic VIP Grant](dynamic-grant/README.md) — Phase 1 review and field mapping for one Grant template driven by finalized contract terms.
- [Member portal](member-portal/README.md) — stages 1 and 2: VIP members see their own card, points and history, show a card QR code, send receipts and claim points. Built locally, not released.

## Folder rules

1. Top level folders are phases, numbered `NN-name/`. A future phase, such as a customer portal or a mobile app, becomes the next numbered folder only when the owner authorizes it. Do not create empty phase folders in advance.
2. Inside a phase that ships, the folders are environments in release order: `01-localhost/`, `02-staging/`, `03-production/`.
3. Inside an environment, the files are numbered steps by layer (database, backend and access, API, frontend and files, modules, verification). Layers are not top-level folders because every layer repeats in every environment. The design of each layer lives in [`docs/development/`](../development/README.md).
4. Folder names describe the purpose and never a vendor. Vendor names appear only in file content.
5. Every folder has a `README.md` that gives its reading order.

## Source and authority

- Business behavior comes from [`docs/business-rules/`](../business-rules/01-roles.md). A prototype behavior or a sample value does not approve a production rule.
- Technical design comes from [`docs/development/`](../development/README.md). The [technical roadmap](../development/implementation.md) maps technical Phases 0–8 to the [full-stack environment guides](02-full-stack/README.md).
- Only the owner stages, commits and pushes.
