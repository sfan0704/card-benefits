# Card Benefits target state

As of 2026-12-30

This index points to the decision that governs each area. Use Linear for planned changes and verify current behavior against the repository at the relevant commit. Date changes here and add an entry to the [change history](target-state-changelog.md) when a PR changes a target-state decision or adds a governing contract.

| Area | Governing documents |
| --- | --- |
| Product scope and flows | [Product brief](product-brief.md) and [MVP flows](mvp-user-flows.md). The private beta is manual-first, with reviewed catalog evidence, owner-scoped tracking and in-app reminders. Use Soon includes a report-based USD subtotal for actionable benefits with current terms and any required enrollment. |
| Privacy and ownership | [Privacy, security and retention contract](privacy-security-contract.md) and [data boundaries](data-boundaries.md). The strict non-receipt boundary and connector approval gates apply across the app, tests and operations. |
| Architecture and decisions | [Architecture and stack](architecture-and-stack.md), [canonical data model](canonical-data-model.md) and [shared instructions](../AGENTS.md). Keep one Next.js application with pure domain decisions and server-only data access. |
| Fictional benefit decisions | [Resy purchase and attention contract](resy-decision-contract.md). See the atomic snapshot, provenance and coverage requirements for purchase decisions. |
| Fictional rewards tools | [Fixture rewards tool contract](fixture-rewards-tools.md). The three in-process reads cover the fixture portion of connector validation. |
| Catalog | [Ingestion and verification](catalog-ingestion-verification.md) and [publication runbook](runbooks/catalog-publication.md). Use reviewed, versioned, cited catalog evidence. |
| Private beta operations | [Operations](runbooks/private-beta-operations.md), [release and maintenance](runbooks/release.md), [private-beta auth](runbooks/supabase-auth-private-beta.md) and [migration promotion](runbooks/supabase-migration-promotion.md). Verify current hosted settings with the operator before release decisions. |
| Agent workflow and CI/CD | [Remote development](remote-development.md), [issue to review](issue-workflow.md) and the [Linear engineering plan](https://linear.app/shihhao-fan/document/engineering-plan-pikachu-agent-workflow-and-cicd-for-card-benefits-5c39e78d85b4). |

The privacy contract governs conflicting guidance about what may be collected or shared. The catalog runbook governs evidence and publication. The operations runbooks govern authorized procedures. For conflicting claims about implemented commands or checks, inspect `package.json`, the lockfile, the test configuration and [CI](../.github/workflows/ci.yml) at the relevant commit. Raise unresolved design conflicts in Linear before implementing the affected behavior.

[CAR-151](https://linear.app/shihhao-fan/issue/CAR-151) uses the same five validation profiles in local checkouts and read-only CI. Signed-in review runs the exact revision with disposable Supabase and two synthetic identities, produces phone and desktop evidence, and tears down the stack. The prepared release and maintenance workflows belong to [CAR-152](https://linear.app/shihhao-fan/issue/CAR-152). Release qualification also requires successful CodeQL Analyze on the exact main push ([CAR-160](https://linear.app/shihhao-fan/issue/CAR-160)). Activation requires a separate owner decision.
