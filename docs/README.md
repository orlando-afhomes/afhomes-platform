# AFHomes documentation

| Start here | What it contains |
| --- | --- |
| [Project context](project.md) | Application scope, architecture, and current phase |
| [Business rules](business-rules/README.md) | Numbered rules for how AFHomes operates |
| [Development guides](development/README.md) | Technical design, setup, security, testing, and deployment |
| [Local setup](development/local-setup.md) | Step-by-step guide to run the app on localhost |
| [Git workflow](development/git-workflow.md) | Branch rules and the Pull Request routine for collaborators |
| [Implementation roadmap](implementation/README.md) | Feature plans and the order from localhost through production |
| [Decision register](implementation/decision-register.md) | Owner decisions and open questions |
| [Help Center](implementation/help-center/README.md) | Support ticket design and operating runbook |
| [Testing](development/testing.md) | Test levels, fixtures, and verification rules |
| [Implementation review](review/implementation-review.md) | Findings and review history |

## Naming

Use one or two short words for Markdown filenames. Use lowercase and a hyphen between words. Keep README.md for indexes and a numeric prefix where a folder has an established reading order.

The same one-or-two-word rule applies to every project folder and source filename, not only Markdown. The full rule, including markers and exceptions, is in [AGENTS.md section 8](../AGENTS.md) and is enforced by `npm run check:names`.
