# Card Benefits target state

Reviewed against [GitHub main at fce3907](https://github.com/sfan0704/card-benefits/tree/fce3907a02d379caa21a1353926ee83921a3b244) on 2027-01-01. [CAR-167](https://linear.app/shihhao-fan/issue/CAR-167) records this design consolidation.

This is the canonical end-to-end technical design. The [product brief](product-brief.md) and [MVP flows](mvp-user-flows.md) own product scope and journeys. Linear owns planned work, decisions and progress. Exact GitHub source, migrations, tests and run evidence establish implemented behavior. The [privacy contract](privacy-security-contract.md) governs what can be received or shared. Linked specialist references supply field, model, catalog and operating detail within those boundaries. Runbooks govern procedures once authorized. Escalate any material design conflict in Linear before changing the affected behavior. A behavior PR that changes an architectural decision updates this document, applicable contracts and the dated [change history](target-state-changelog.md).

## Scope and status

The manual-first application helps an individual manage a portfolio, act on benefits they can actually use and review whether to keep a card. The agreed direction is one agent as the everyday guide, with the same website for sign-in, enrollment, consent, corrections, export and recovery. Start with one owner's already-planned Resy dinner. An accurate wait, skip or unknown answer is valuable. Avoid a second tracker, benefit-driven extra spending, discretionary booking, new dashboards, general agent orchestration, household access and broader issuer or travel coverage. The [rebuild decision record](https://linear.app/shihhao-fan/document/rebuild-design-agent-guidance-reminders-and-credit-evidence-7bfe551ae510) retains the product rationale and proposals.

| Status | Scope |
| --- | --- |
| **Implemented / verified in repository** | The manual portfolio, exact catalog matching, enrollment and usage, welcome offers, annual review and tracker-only lifecycle outcomes, Use Soon, scoped Best Card, in-app reminders, export and operator-assisted deletion. Fictional Resy decisions and the three in-process rewards reads are synthetic slices. The catalog continuity and attestation checks use disposable fixtures. |
| **Agreed target** | One app and deterministic decision core shared by the manual website, scoped agent reads and, when authorized, a reminder evaluator. Each read explains its evidence, conditions and next step. Preserve the manual path and require separate consent for each new capability. |
| **Proposed / open** | MCP transport, client support, OAuth grant design, wire schema and revocation ([CAR-145](https://linear.app/shihhao-fan/issue/CAR-145)); hosted readiness ([CAR-146](https://linear.app/shihhao-fan/issue/CAR-146)); evidence source and reconciliation ([CAR-147](https://linear.app/shihhao-fan/issue/CAR-147)); scheduler identity and one delivery channel ([CAR-148](https://linear.app/shihhao-fan/issue/CAR-148)); catalog reader and period continuity proof ([CAR-166](https://linear.app/shihhao-fan/issue/CAR-166)). |
| **Disabled / not authorized** | Live financial provider discovery, activity receipt or sync, agent grants against real portfolios, external reminders, catalog publication and hosted operational changes under this design work. Prepared deployment and maintenance automation requires a separate [CAR-153 cutover](https://linear.app/shihhao-fan/issue/CAR-153). |

## System and trust boundaries

Keep one Next.js App Router application, pure TypeScript decision code and Supabase Auth/Postgres. Vercel is the existing web hosting path. Use explicit inputs for dates, amounts and evidence. Favor owner utility, deterministic results, minimum external access and the lowest ongoing operational burden.

```mermaid
flowchart LR
    Owner[Owner in browser] -->|HTTPS and session cookies| Web[Next.js pages, actions and routes]
    Web -->|Compose| Server[Server auth and use-case adapters]
    Server -->|Validated inputs| Domain[Pure TypeScript decisions]
    Server -->|Signed-in user token| DB[(Supabase Data API and Postgres RLS)]
    Server <-->|Server-managed auth| Auth[Supabase Auth]
    Agent[Agent client, proposed] -.->|Separate read grant| MCP[Scoped MCP adapter, proposed]
    Tick[One scheduler, proposed] -.->|Narrow background identity| Worker[Reminder evaluator, proposed]
    MCP -.-> Server
    Worker -.-> Server
    Worker -.->|Neutral consented notification| Owner
```

| Layer | Contract |
| --- | --- |
| [App Router](../src/app) and [components](../src/components) | Pages, route handlers and server actions compose the app. Browser code receives serializable projections and uses the app's interfaces. Server-only adapters, SDKs, credentials and tokens stay out of client imports and bundles. |
| [Server adapters](../src/server) | Derive identity, validate commands and references, allowlist external data, resolve scopes, query the Data API and feed normalized inputs to domain functions. Compose I/O collaborators at the server entry point. Keep adapters independent of presentation and route code. |
| [Domain](../src/domain) | Pure TypeScript and language primitives. Calculate periods, enrollment, usage provenance and freshness, priority, purchase and reminder decisions, earning comparisons and annual review. Inject the instant, currency, dates and evidence. Keep I/O, framework, configuration and the system clock outside this layer. |
| [Catalog tooling](../src/catalog) and [migrations](../supabase/migrations) | Repository validation and compilation produce reviewed public catalog SQL. Append-only migrations define the executable database schema and constraints. For specialized database behavior, verify the actual command and SQL tests. Test-only schemas and records do not define the runtime model. |

```mermaid
flowchart LR
    subgraph Browser[Untrusted client]
      UI[Browser UI and app inputs]
    end
    subgraph App[Server authorization boundary]
      Session[Verify session and derive owner]
      Adapter[Validate ownership and operation]
      Projection[Allowlisted response]
    end
    subgraph Store[Database authorization boundary]
      Public[Reviewed public catalog]
      Private[Owner rows, grants and RLS]
    end
    UI --> Session --> Adapter
    Adapter -->|Owner token and scoped call| Private
    Adapter --> Public
    Public --> Projection
    Private --> Projection
    Projection --> UI
```

**Implemented.** The hosted sign-in code uses the configured Google and Supabase Auth flow. The server resolves and validates sessions per request. Access and refresh material stays in server-managed HttpOnly cookies with Secure on hosted HTTPS and SameSite controls. Owner scope comes from the verified identity, independent of client-supplied resource references. RLS, grants and owner-aware foreign keys add independent database enforcement. Signed-in requests use their own access token. The app uses no service-role key. Separate operator SQL for authorized account deletion follows the runbook. See the [auth entry points](../src/server/auth), [private portfolio SQL](../supabase/migrations/20260803000500_private_portfolio.sql) and [Auth runbook](runbooks/supabase-auth-private-beta.md).

## Environments and data flow

| Environment | Boundary and evidence |
| --- | --- |
| Local and CI | Checkout-scoped Supabase, synthetic owners, explicit test-only auth and stable test clocks where decisions require them. CI uses disposable browser sessions, local migration replay and schema-only evidence. No production data, credentials, real OAuth, providers or recipients. |
| Feature preview | Build and public checks without hosted credentials. A preview must never inherit production access or data. |
| Hosted development | Separate project and explicit, authorized access. Verify identity, health, schema and configuration through CAR-146 before use. Disposable checks remain the evidence for unapproved hosted paths. |
| Production | CAR-146 recorded US East production as ACTIVE_HEALTHY and Development as INACTIVE on 2026-12-30, with all 26 migration version/name pairs matching main at `20a2d5d`. That check covered the migration ledger. Schema parity, current signed-in operation and recovery remain open. CAR-165 recorded the existing Vercel Git path READY on main at `fce3907` on 2026-12-31, with the prepared release jobs skipped. Avoid restoration, reseeding, participant enrollment and promotion before the appropriate readiness and approval gates. |

Manual inputs flow from authenticated server actions into owner-scoped data and back as selected dated facts. Public issuer evidence enters through the reviewed catalog process. A future agent or delivery service receives only its allowed projection. Production and operator secrets stay separated from app runtime, previews and CI.

## Catalog, periods and evidence

**Implemented.** Separate public catalog products, term/benefit versions and source citations from an owner's card, assignment, period, enrollment, reports and lifecycle. Exact catalog confirmation is explicit. The reviewed publication pipeline validates versioned packages and generates insert-only SQL with exact replay checks. Unknown effective dates, disputed terms or expired evidence withhold the affected advice. Best Card is catalog-only and limited to the previously reviewed Platinum flight and prepaid Amex Travel hotel earning rules. It withholds stale or unsupported guidance. [CAR-155](https://linear.app/shihhao-fan/issue/CAR-155) tracks current reverification and publication. See the [logical model](canonical-data-model.md), [catalog standards](catalog-ingestion-verification.md) and [publication runbook](runbooks/catalog-publication.md).

**Agreed target.** Keep money in checked decimal units with explicit currency. Separate benefit-local calendar dates from observation and recording instants. Use half-open periods with an exclusive end date. A new monthly, quarterly, annual or cardmember-year allowance starts Unknown until evidence establishes usage. Preserve historical period IDs, assignments, enrollment and dated reports. Missing dates, terms, eligibility, scope or evidence must stay explicit. Never infer a shared account cap from card count.

Current manual Use Soon projections place catalog review first and require current terms, evidenced enrollment where required and a fresh cumulative manual report for an actionable USD subtotal. Reports can remain visible after losing actionability. Higher confidence evidence for the same period uses the latest cumulative value within each source, then explicit issuer benefit state, owner report and inference in that order. Surface conflicts without summing cumulative totals from different sources. A statement entry is inference, even when it matches a credit. The pure-domain freshness rule uses 7-, 21- or 30-day limits by period length and a final-week cutoff. A supported exhausted period can be omitted from priorities while a direct benefit lookup explains its zero balance.

**Disposable proofs.** [CAR-163](spikes/CAR-163-catalog-reverification-and-period-continuity.md) models append-only evidence refresh for unchanged terms and reviewed immutable successors for semantic changes. [CAR-165](https://linear.app/shihhao-fan/issue/CAR-165) proves selected immutable attestation, replay, ambiguity, rollback and read-isolation invariants in [fictional SQL](../supabase/tests/database/catalog_attestation_persistence_test.sql). No runtime attestation persistence, hosted RLS validation or atomic concurrent command guarantee follows from those fixtures. Existing readers and publication behavior still apply. CAR-166 must prove owner-scoped current-window materialization, grouping, logical cap uniqueness and preserved report history on a disposable schema. Semantic supersession, legacy reader compatibility, unknown boundaries and approved publication and migration remain separate. Stale terms stay stale until a supported path refreshes them.

## Agent and API contract

**Implemented in process.** The [fixture adapter](../src/server/rewards/fixture-rewards-tools.ts) resolves a trusted synthetic principal and uses a fixed instant, normalized fixture snapshots and allowlisted arguments. Anonymous callers are rejected. Unknown and cross-owner references return the same result. The [fixture contract](fixture-rewards-tools.md) defines exact inputs and outputs.

| Read | Verified fixture arguments | Proposed MCP transport in CAR-145 |
| --- | --- | --- |
| `get_priorities` | Empty object | `within_days`, optional `intent`. Return the relevant opportunities, reasons, next steps and deadlines. |
| `get_benefit` | `periodId` | Owner-scoped opaque `period_ref`. Explain allowance, usage or range, evidence, coverage, enrollment, conflicts and reviewed instructions, including exhausted periods. |
| `assess_purchase` | `periodId`, `purchaseId` for a predefined fictional plan | `period_ref`, `amount`, `date`, `channel` for a transient proposed purchase. Validate wire units and return conditions, supported values, conditional cost and unresolved eligibility. |

**Agreed target.** Each independently revocable client grant maps a verified caller to an owner on every request and scopes the three read-only tools. Return the minimum benefit facts. No supplied owner ID, free-form database access, raw activity, credentials, portfolio dump or booking. Reads never write usage, consume reminder state or retain purchase plans. Provider workflows, including any booking approval, are separate. **Proposed / open.** A stateless Vercel MCP endpoint and separate OAuth grants are design proposals. CAR-145 must validate discovery, owner mapping, anonymous and cross-owner denial, immediate revocation, wire schema and preferred client/device on fictional data before any live connection.

## Reminders, consent and reconciliation

**Implemented.** Owner-scoped in-app reminder controls and computed reminders are part of the manual app. The [fictional Resy decision](resy-decision-contract.md) evaluates a cap-wide atomic snapshot at an explicit instant. It separates supported usage from conditional credit and returns `ACT`, `WAIT`, `SKIP` or `UNKNOWN`. Unclear coverage, enrollment, attribution or stale evidence blocks a spend recommendation. A possible prior credit may justify waiting without a second prompt. A reservation supplies no evidence of an eligible charge. Skip a more costly replacement, even when the benefit applies. See [purchase and attention decision](../src/domain/benefits/assess-resy-purchase.ts) and [evidence normalization](../src/domain/benefits/resy-evidence.ts) and the decision contract for exact semantics.

**Agreed target, delivery gated.** One scheduled evaluation and one consented channel should use the same evidence and decision rules as on-demand reads. Bind a narrow background identity to the permitted operation. A spending reminder requires an actionable planned use, current terms and evidence, and opt-in and attention controls. Distinguish repair notices, credit follow-ups and spend reminders. Recheck before sending and reserve a deduplication key by owner, benefit, period and message type across clients. Design retries and interruption handling so a repeated invocation does not duplicate delivery. Cancel queued sends on opt-out, disconnect, exhaustion or disqualifying new evidence. Notification previews carry only a neutral prompt. CAR-148 starts with a dry run and must prove these properties before real delivery.

**Proposed / open source.** Prefer dated, direct issuer benefit state. CAR-147 must distinguish actual credits from refunds, unrelated offers and payments before automatic confirmation. Associate a stable economic payment identity with the eligible purchase date and period. Replays and pending-to-posted updates replace the same estimate once. Ambiguous period assignment, removed matches or merchant refunds suspend advice until resolved. Only a supported, linked issuer reversal restores value. A timeout can trigger a follow-up and never establishes unused credit. A false confirmation blocks automatic delivery. If no source qualifies, keep manual and on-demand guidance and record the gap. A [CAR-149 pilot](https://linear.app/shihhao-fan/issue/CAR-149) requires approvals and an opted-in owner with a plan they already intend to carry out.

## Security and privacy

Strict non-receipt applies across the app, tests, operations and any future adapters. Never receive payment credentials, masked digits or financial activity, including transactions, statements, balances and rewards activity. Dropping a field immediately still constitutes receipt. Provider-assisted discovery remains disabled. A provider response, even one used only for discovery, requires a separate affirmative decision and fully reviewed field boundaries. An activity processor would require an explicit revised contract and consent under [CAR-143](https://linear.app/shihhao-fan/issue/CAR-143).

Agent access, notification destinations and approved evidence access require independent opt-ins. Declining one leaves the manual experience available. Revoke access and stop pending work on disconnect. Keep tokens server-side and out of logs, previews, exports and client bundles. Use allowlisted, content-free diagnostics and synthetic review evidence. Apply the privacy contract to export, access suspension, deletion and backup expiry. The current obligations include primary deletion within 24 hours of verified account deletion, content-free security logs up to 30 days and backups up to 35 days if introduced. The [private-beta runbook](runbooks/private-beta-operations.md) governs support, incidents and operator deletion.

## Quality, delivery and operations

- [Shared validation](remote-development.md) runs static, unit, build, database and browser profiles locally and in read-only CI. Node tests use synthetic domain and adapter inputs. SQL tests cover schema, command and owner isolation. Playwright covers public and signed-in desktop/phone journeys with two synthetic identities and WCAG A/AA checks for serious and critical violations.
- [Quality checks](../scripts/tooling/quality.mjs) enforce unit floors of 95% lines, 79% branches and 98% functions, an 85% per-file line floor with tracked exceptions, and a browser JavaScript gzip budget of 350,000 bytes total and 110,000 bytes per chunk. Key functional targets are owner isolation, explained uncertainty, no invented available amounts and no duplicate or obsolete proactive prompts. Verify applicable targets on the exact revision.
- Follow [worker onboarding and access](worker-onboarding.md), [shared agent instructions](../AGENTS.md) and the [issue workflow](issue-workflow.md). Use one scoped branch and PR, exact-head CI and disposable signed-in review, required CodeQL and build checks, and explicit authorization for squash merge. Verify acceptance on the merged revision. Preserve commit-specific evidence without private rows, credentials or browser session traces.
- [Release and maintenance](runbooks/release.md) are prepared and disabled. Existing Git promotion paths need inventory in CAR-146/CAR-153. An authorized cutover must leave a single production release path. Qualify the exact current main push with CI and CodeQL Analyze, verify schema parity, migrate compatibly, smoke the production alias and tag only on success. Rollback uses a verified compatible app deployment or reviewed forward fix. Catalog-only maintenance uses a separate least-privilege role and does not evaluate reminders.
- Keep one web runtime, one production Auth/database project and the existing GitHub delivery system. Current assumptions are a single operator, a small invited cohort and no paid provider, delivery platform, extra worker service or new dependency for the manual path. Treat past cost estimates as historical. Confirm hosted plan, recovery, backup and cost assumptions in CAR-146 before reuse, paying for capabilities only when their verified operating needs justify them.
- Use [private-beta operations](runbooks/private-beta-operations.md) for monitoring, incidents, support, recovery and deletion, [auth](runbooks/supabase-auth-private-beta.md) for authorization setup or revocation, [migration promotion](runbooks/supabase-migration-promotion.md) for existing schema procedures and [catalog publication](runbooks/catalog-publication.md) for catalog review and corrections. [CAR-169](https://linear.app/shihhao-fan/issue/CAR-169) tracks the operations index and sanitized inventory. The [original architecture decision](architecture-and-stack.md) retains the MVP design history.
