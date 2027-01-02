# Private-beta operations

- Linear: [CAR-19](https://linear.app/card-benefits/issue/CAR-19/prepare-the-private-beta-and-operating-checklist)
- Scope: constrained manual-first private beta
- Operator: one project owner; no delegated household or participant administration
- Cohort limit: five invited participants outside the operator

This runbook is the solo operator's release, support, incident, recovery, and expansion checklist. It does not authorize connected discovery, external notifications, public signup, billing, or household collaboration.

## Release boundary

The beta may offer Google sign-in, manual cards, exact reviewed-product confirmation, manual cumulative benefit and welcome-offer tracking, Use Soon, catalog-only Best Card guidance for reviewed categories, in-app reminders, annual-review evidence, tracker-only lifecycle outcomes, export, and operator-assisted deletion.

Keep these controls unavailable:

- issuer or financial-data-provider connect, refresh, reconnect, and disconnect;
- email, SMS, push, webhooks, or background external notification delivery;
- any purchase, merchant, transaction, statement, balance, payment, budget, card-number, masked-digit, security-code, expiration, or issuer-credential field.

The reviewed catalog currently supports only the U.S. consumer American Express Platinum cohort. An unsupported manual card remains unmatched and gets no invented benefits.

## Environment and access inventory

Use the [infrastructure and access reference](../reference/infrastructure-inventory.md) for environment boundaries, dated provider observations and access tiers. Use the [Auth runbook](supabase-auth-private-beta.md#application-environment) for the exact production variable and OAuth configuration requirements.

The August 2026 provisioning record identifies Supabase Development as `mhppghkxnalfoispkija` and US East production as `atgnooivdbdrihxwfelf`. Confirm project identity and readiness before any approved hosted operation.

The approved environment boundary requires the following configuration. Preview builds receive no hosted Auth/database variables and cannot authenticate. Production has only `APP_ENV`, `APP_ORIGIN`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY`, with no service-role key or database password in app environment. The infrastructure reference records when the provider scopes were last inspected.

Rules:

1. Keep production URLs and credentials out of local and preview configuration. Feature previews are intended to have no hosted Auth or database variables. Use the local synthetic app for non-production validation and follow the [development-project runbook](supabase-auth-private-beta.md#supabase-development-project) only after approved hosted readiness checks.
2. Never expose `SUPABASE_SECRET_KEY`, a service-role key, an access token, or a database URL to Vercel application code. Current server requests use the user's cookie-backed Supabase session and owner-derived database functions.
3. Keep GitHub App access limited to this repository and Supabase production deployment limited to `main` with working directory `.`.
4. Store credentials only in their provider settings or the operator's password manager. Never paste them into GitHub, Linear, chat, screenshots, shell history, or project files.
5. Use no-cost individual MFA or passkeys on GitHub, Supabase, Google Cloud, and Vercel wherever the current plan offers them. A paid MFA or team-enforcement tier is not a gate for this five-person, single-operator cohort. For any provider without a no-cost option, use a unique password stored in the operator's password manager, retain provider security alerts, and review active sessions monthly. Revisit paid enforcement before adding another administrator or materially broadening access.
6. Review access monthly and immediately after any lost device, suspicious sign-in, or collaborator change. The current beta has no collaborator role.
7. Keep the Google OAuth consent screen in Testing and cap its private tester allowlist at the operator plus five participants. Add an invited Google account immediately before its first sign-in and remove it when the participant leaves or deletion completes. Do not publish the OAuth app; a future move out of Testing requires an application-level admission gate and a new privacy review.

## MVP readiness and invitation steps

The completed checks below record earlier beta readiness. Before admitting participants, close the applicable hosted-readiness checks in [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146) and complete the pre-invitation smoke checks below.

- [x] CAR-18 two-user isolation, export, deletion, stale-session, responsive, and production smoke checks passed.
- [x] CAR-18 verified production migration `20260822000700 safe_complete_account_deletion`.
- [x] The hosted Best Card review passed for owner-scoped evidence and fail-closed comparisons. Provider and external reminder controls were disabled.
- [x] A synthetic logical deletion and restore drill passed outside production and cleaned up its rows.
- [x] Privacy language is linked before Google sign-in and from the disabled connection boundary.
- [x] Read-only Vercel inventory on August 22, 2026 showed only the four expected production-scoped variables and no service-role key or database credential; values were not opened or copied.
- [x] Read-only Google Auth inventory on August 22, 2026 showed an External app in Testing, incomplete brand configuration, and zero test users; no email address was copied.
- [x] Operator accepted the free-plan security posture on August 23, 2026: no paid upgrade solely for MFA or team enforcement during the first five-person cohort.
- Optional: enable individual MFA or passkeys wherever the current provider plan includes them and store recovery codes separately.
- [x] Google Auth brand settings contain the production homepage, deployed `/privacy` URL, and exact production app domain; the Audience page reported configuration complete and remained External/Testing rather than published after the CAR-19 deployment on August 22, 2026. No personal contact field was changed or copied.
- [x] Direct replies to the one-to-one invitation are the default MVP support path; no separate support tool or channel decision is required.
- [x] The participant guide discloses the free-plan backup and catalog limits; no separate acknowledgement is required for this MVP.
- Once CAR-146 clears the applicable hosted checks, add only the exact invited Google account to the private OAuth tester allowlist at invitation time and confirm the consent screen remains in Testing. Adding that account is a just-in-time technical step, not a readiness blocker after those checks have passed.

Invite one participant first. Complete the core exercise and review support load before inviting the next. Stop at five outside participants. While the consent screen remains in Testing, a forwarded signup URL does not admit a Google account that is absent from the private tester allowlist.

## Deployment gate

For an approved release, use these beta acceptance checks. The [release runbook](release.md) covers the prepared controlled path and its separate cutover gate.

1. Link the PR to one Linear issue and state the product outcome, explicit exclusions, privacy effect, and rollback.
2. Require all five [validation profiles](../remote-development.md#validation) and passing CI, [signed-in review](../remote-development.md#exact-revision-review), CodeQL and Vercel checks on the exact PR head. Follow the [issue workflow](../issue-workflow.md) for the merge gate.
3. Confirm the Vercel preview build is Ready and public changed routes such as `/privacy` render. Authenticated preview routes are intentionally unavailable without credentials; use only synthetic local/development records for mutation tests.
4. Merge only a green, mergeable PR by squash. Do not bypass failing checks or weaken an authorization boundary to make a deployment pass.
5. Confirm the Vercel production deployment for the merge commit is ready.
6. When a migration exists, confirm its exact version/name in Supabase production. Never run a production seed or deletion/restore drill.
7. Reload a signed-in read-only production card page and any changed read-only route. Do not create, edit, or delete participant data for smoke testing.
8. Record only pass/fail, commit, migration version, and public deployment state in Linear. Do not record user IDs, emails, card labels, exported data, or screenshots.

## Monitoring rhythm

No third-party analytics, session replay, support widget, Sentry, or log drain is approved. Use the minimum provider dashboards and sanitized application states.

### Before each invitation and after each release

- confirm the production Vercel deployment is Ready and the intended commit is current;
- confirm Supabase database/API/Auth health and expected latest migration;
- complete a read-only sign-in, My Cards list/detail, Use Soon, Reminders, Settings, export-link-presence, and Best Card reviewed-category/fail-closed smoke check;
- review Vercel and Supabase error summaries for unexpected rates or sanitized codes, without copying request bodies, cookies, user identities, or query results; and
- confirm provider connection and external notification controls remain disabled.

### Weekly during the beta

- triage all support reports and catalog freshness dates;
- review account deletion requests and complete each verified request within 24 hours;
- review GitHub, Supabase, Google Cloud, and Vercel active access and security alerts;
- record uptime/deployment incidents, failed in-app reminder states, and rollbacks as counts only; and
- check database size and hosting quotas without inspecting participant rows.

## Support intake and triage

Participants reply directly to their one-to-one invitation. The operator creates a sanitized Linear issue only after removing identity and portfolio details.

| Severity | Example | First response |
| --- | --- | --- |
| Sev 0 — privacy/isolation | Another user's data appears; prohibited provider/payment data is received; a secret is exposed | Stop invitations and normal operations immediately; follow the isolation incident procedure below |
| Sev 1 — data loss/security | Owner data disappears, deletion is incomplete, sign-in bypass is suspected | Freeze affected workflow, preserve sanitized evidence, and produce a reviewed forward fix before resuming |
| Sev 2 — core function | Sign-in, card list, benefit update, export, or reminder consistently fails | Acknowledge privately, identify a safe workaround, and prioritize the smallest fail-closed fix |
| Sev 3 — correctness/usability | Public catalog assertion looks wrong; copy or layout is confusing | Sanitize, reproduce without private data, and schedule a versioned correction or ordinary product fix |

Never request an export, session cookie, OAuth page, issuer screenshot, statement, card image, transaction, balance, or issuer credential. A safe report contains a route, action, expectation, sanitized error code/copy, browser class, and time window.

## Incident playbooks

### Data-isolation or prohibited-data incident

1. Treat it as Sev 0 even if only one user reports it.
2. Stop invitations. Disable the affected route or authentication entry point using a reviewed fail-closed deployment; if containment cannot be deployed safely, disable Google sign-in in Supabase until it can.
3. Do not browse participant rows to investigate casually. Preserve provider audit timestamps, deployment identifiers, migration versions, and sanitized error codes only.
4. Determine whether the issue is display-only, database authorization, export, logging, or provider ingestion. Run the two-user isolation suite before any reopening.
5. Rotate any potentially exposed secret in its provider dashboard, invalidate affected sessions, and verify old credentials no longer work.
6. Contact affected participants privately with facts, scope, containment, and next steps. Do not disclose another participant's identity or data.
7. Reopen only after a reviewed fix, complete database/isolation suite, production verification, and a written incident record. Any confirmed cross-tenant exposure blocks beta expansion.

### Connector outage or unsafe payload

Connections are disabled today. If a future connector is introduced and becomes unavailable, keep manual portfolios and history readable, mark the connection stale, stop refresh attempts after bounded retries, and never fall back to transaction ingestion or credential collection. If a prohibited field appears, persist no raw payload, revoke/delete the token reference, disable that connector, and use the Sev 0 path.

### In-app notification failure

Keep Use Soon and source records readable. Surface the bounded in-app failure state, allow the owner-scoped idempotent retry, and do not send email, SMS, push, or add a third-party channel as a workaround. Investigate reminder generation and delivery separately; never infer a deadline or duplicate an occurrence.

### Application regression and rollback

1. Stop further merges and identify the first bad application commit and any accompanying migration.
2. If the database is compatible with the previous app, promote the last known healthy Vercel deployment.
3. Never reverse or edit an applied migration merely to match older code. Prefer a new reviewed forward-fix migration. Keep the affected feature unavailable when compatibility is uncertain.
4. Re-run the changed feature, auth/isolation boundary, build, and production read-only smoke checks.
5. Record the bad commit, healthy deployment, user-visible impact, and fix without private data.

### Deletion failure

Leave the request pending and keep the account inaccessible only when Auth revocation has already occurred. Do not mark deletion complete, edit append-only history, or rerun blindly. Compare migration state with the runbook, use the operator-only function once, verify every owner-scoped table and receipt count, and confirm an unrelated tenant remains healthy.

## Backup and recovery

The August 2026 private-beta plan recorded no automatic platform backup on the Free project. Current backup and platform restore readiness remain open in [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146). The private beta offers no platform recovery promise.

- The disposable PostgreSQL suite and `supabase/tests/operator/account_deletion_restore_drill.sql` have passed with synthetic data outside production. The drill snapshots one synthetic tenant, completes deletion, validates tombstone/audit/cascade behavior, restores the logical snapshot, verifies export, and cleans up.
- Run the logical drill only on local or a designated non-production project. Never run it on production and never use real participant data.
- Do not represent logical row restoration as a platform point-in-time restore or account undelete feature.
- Before the beta becomes relied upon, upgrade to a plan with automatic daily backups, keep retention at or below 35 days, and execute one documented platform restore rehearsal into an isolated non-production target.
- After a real platform restore, reapply deletion tombstones and deletion requests that occurred after the restore point before reopening access.

Until automatic backup and a platform restore rehearsal pass, keep the cohort at five, call the beta reconstructable rather than durable, and do not expand access.

## Catalog correction and rollback-by-supersession

1. Accept only the public product name, questioned field, and an issuer-controlled public source URL. Never accept authenticated issuer screenshots or participant portfolio data.
2. Reproduce the current assertion in the reviewed package and determine its effective date/cohort.
3. Create a new package and immutable product/benefit version. Do not edit an already published package, migration, or historical owner period.
4. Complete the evidence/model reviews, compile deterministic SQL, and run the full catalog/database gates in [Reviewed catalog publication](./catalog-publication.md).
5. Publish through a reviewed forward migration. Existing owner history remains tied to its historical version; future confirmation/period generation uses the superseding version according to explicit effective rules.
6. If the assertion is unsafe before a correction is ready, fail closed by marking the product unsupported through a reviewed forward migration. Do not invent a replacement value or destructively roll back history.

## Deletion and privacy response

Follow [Supabase Auth private-beta setup](./supabase-auth-private-beta.md) exactly. A participant can export at any time and request deletion from Settings. Acknowledge through the direct invitation reply, complete the verified request within 24 hours, and record only a content-free completion status. Never paste the owner ID, Auth subject, email, receipt contents, or export into Linear or GitHub.

The user-facing `/privacy` route and Settings boundary must remain accurate before any connection control is enabled. A connector PR is blocked unless it updates the actual field contract, consent, provider identity, retention, disconnect/revocation, deletion, cost, and incident language together.

## Expansion exit criteria

Do not grow beyond five outside participants until all criteria hold for at least 14 consecutive days:

### Reliability

- no unresolved Sev 0 or Sev 1 incident;
- ten consecutive pre-invitation/release smoke checks pass;
- sign-in, manual card, supported mapping, benefit update, Use Soon, in-app reminder, export, and deletion complete without an operator data repair;
- no duplicate reminder occurrence or unexplained owner-state loss; and
- automatic platform backup plus one isolated platform restore rehearsal pass before the beta is described as durable.

### Privacy and security

- every participant can correctly state that connections and transactions are not enabled;
- no participant submits prohibited financial data through app fields or support after the onboarding reminder;
- zero cross-tenant observation, secret exposure, or incomplete deletion;
- current-plan individual account protections and least-privilege access remain confirmed; paid team enforcement is required only if the operating model grows beyond one administrator; and
- privacy, export, deletion, and support copy match actual production behavior.

### Usefulness

- at least four of five participants can identify an available supported benefit, the next deadline, and an annual-review action without assistance;
- at least three participants record one real cumulative tracker update without trying to enter a transaction;
- feedback identifies no recurring confusion between Unknown and unused or between tracker outcomes and issuer actions; and
- expansion is justified by benefit/lifecycle usefulness, not transaction volume, spend, balances, budgets, engagement time, or advertising metrics.

If any privacy criterion fails, reset the 14-day observation window after containment and correction. Expansion requires a new written go/no-go decision; passing this checklist does not authorize public launch.
