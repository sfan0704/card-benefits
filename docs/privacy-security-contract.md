# Privacy, security, and retention contract

- Decision status: adopted and verified for the manual, transaction-free private-beta scope; connector-specific controls remain gated until a provider is approved
- Effective date: 2026-08-02
- Linear parent: [CAR-7](https://linear.app/card-benefits/issue/CAR-7/define-the-privacy-security-and-retention-contract)
- Applies to: Card Benefits MVP, operator tooling, background jobs, logs, exports, backups, and external connectors

## Contract decision

The MVP follows a **strict non-receipt boundary** for payment credentials, balances, transactions, statement data, and rewards balances.

Card Benefits may identify a user's card through a consent-based provider only when the selected provider configuration can avoid requesting those prohibited data classes. Receiving prohibited fields and immediately discarding them is not approved for the MVP.

Manual card entry and manual benefit usage remain complete fallback paths. An unsupported issuer or provider must reduce convenience, not weaken the privacy contract.

[CAR-23](spikes/CAR-23-benefit-utilization-automation.md) may research a future, separately opt-in transaction-inference tier. That research does not authorize receipt or implementation. Any future tier requires a new contract version, field-level review, explicit user consent, threat model, retention schedule, and implementation approval.

## Security principles

1. **Minimize first.** Do not request data that the product does not need.
2. **Deny by default.** No user, worker, support path, or connector may access a record unless an explicit policy allows it.
3. **Authorize every request.** Authentication alone never grants access to a user-owned object.
4. **Separate identity from ownership.** The server derives the authenticated user; clients never choose an ownership identifier.
5. **Keep secrets server-side.** Authentication sessions and connector tokens never enter browser-readable storage or client code.
6. **Allowlist telemetry.** Logs, analytics, traces, and error reports record only approved fields.
7. **Make deletion real.** Disconnect and account deletion revoke external access and delete local secrets on a defined schedule.
8. **Fail closed.** Unknown fields, account types, connector states, or authorization outcomes are rejected or quarantined without raw-payload persistence.

## Data classification

| Class | Examples | MVP treatment |
| --- | --- | --- |
| Prohibited credentials | PAN, CVV/CVC/CID, PIN, expiration date, magnetic-stripe or chip data, issuer username/password | Must not be requested, received, retained, displayed, or logged. |
| Prohibited financial activity | Transactions, merchant data, balances, credit limits, amounts due, statements, payments, reward balances and activity | Must not be requested, received, retained, displayed, or logged. |
| Restricted connector secrets | Provider access tokens, refresh tokens, client secrets, webhook signing secrets | Server-side only; encrypted with a managed key; never displayed or logged. |
| Restricted user-owned data | User cards, benefit usage, enrollment, opening/anniversary dates, welcome-offer progress, lifecycle notes, valuations | Persisted only for the owning user; encrypted in transit and at rest; never used in third-party analytics. |
| Conditionally allowed connector metadata | Provider connection/account IDs, institution ID, product name, account status, consent expiry | Retain only when required for discovery, refresh, mapping, revocation, or reconnect. |
| Public catalog data | Issuer, card product, benefit terms, effective dates, source URLs | Versioned global data; not user-owned until referenced by a user's card. |
| Security metadata | Random request ID, event type, timestamp, result, coarse client metadata, internal actor ID | Allowlisted and time-limited; must not contain card or connector content. |

## Field-handling matrix

`Receive` describes whether the application may accept the field at its trust boundary. `Retain` describes primary application storage, not a provider's own systems.

| Field or record | Receive | Retain | Display | Log / analytics | Delete |
| --- | --- | --- | --- | --- | --- |
| Application user ID | Yes, from trusted authentication | While account is active | No | Internal ID only in security audit events | Primary store within 24 hours of verified account deletion; logs age out within 30 days |
| Email and authentication factors | Authentication provider only | Prefer authentication provider only | Account settings only | Never | Propagate account deletion to the authentication provider within 24 hours |
| Session identifier | Secure cookie only | Server/session provider until expiry or revocation | Never | Never; use a separate random request ID | Revoke at logout, credential reset, suspicious activity, or account deletion |
| Provider access/refresh token | Server callback only | Encrypted secret store while connection is active | Never | Never | Immediately on disconnect/deletion after a revocation attempt; retry revocation for up to 24 hours |
| Provider institution ID | Yes | While connection or retained user card needs provenance | Issuer label through catalog mapping | Never in analytics; allowed in sanitized connector-health metrics only when aggregated | Within 24 hours when the connection and its provenance are deleted |
| Opaque provider connection ID | Yes | While connection is active | Never | Never | Within 24 hours of disconnect or deletion |
| Opaque provider account ID | Yes | Encrypted only if required for refresh or reconnect | Never | Never | Within 24 hours of disconnect; keep the user card without the external identifier |
| Provider product/display name | Yes | Only as mapping evidence and last-known label | Yes | Never | With the user card or mapping observation |
| Masked account suffix or last four digits | No | No | No | No | Reject at the trust boundary; treat any receipt as an incident |
| Account status and consent expiry | Yes | While connection is active; last-known stale state may remain on the user card | Yes | Aggregated connector-health event without user/card identifiers | With connection/card deletion |
| Canonical card and benefit catalog | Yes, from reviewed public sources | Versioned indefinitely while referenced; retired versions remain immutable | Yes | Source/verification operations may be audited | Remove only through documented catalog-retirement policy |
| User card and lifecycle data | User input or approved mapping | While account is active | Owner only | Never in third-party analytics | Primary store within 24 hours of deletion; when automatic backups are introduced, they must age out within 35 days |
| Manual benefit usage and enrollment | User input | While account is active | Owner only | Event name may be counted only in anonymous aggregate; never value or benefit identity | Primary store within 24 hours of deletion; when automatic backups are introduced, they must age out within 35 days |
| Notification preference | User input | While account is active | Owner only | Delivery result may be retained without card/benefit content | With account deletion |
| Notification destination | Authentication/notification provider | Minimum required by delivery provider | Account settings only | Never | Delete from application and delivery provider within 24 hours of account deletion |
| Transaction, merchant, balance, payment, statement, or reward activity | No | No | No | No | Reject before persistence; treat receipt as a security/privacy incident |
| Raw provider payload containing only contract-approved fields | Only in process memory after an approved endpoint call whose response contract excludes prohibited fields | No | No | No | Discard after allowlist projection; must not enter queues, traces, exception bodies, or crash dumps |
| Export archive | Generated from allowed user-owned data | Encrypted temporary object for at most 24 hours | Owner through a short-lived authenticated download | Export event only; no archive content | Automatically within 24 hours or immediately after confirmed download when practical |
| Support attachment or financial screenshot | Not accepted in MVP support tooling | No | No | No | Reject and instruct the user to provide a non-sensitive issue description and request ID |

## Authentication and session requirements

- Use a dedicated authentication provider or a mature, reviewed authentication library; do not implement password storage directly.
- Use server-managed sessions delivered through `Secure`, `HttpOnly`, and appropriate `SameSite` cookies.
- Do not place session, access, refresh, or connector tokens in browser local storage, URLs, client-visible JavaScript, or analytics.
- Protect state-changing browser requests against cross-site request forgery.
- Rotate the session after authentication, account recovery, and privilege changes.
- Revoke all sessions after account recovery, suspected compromise, or account deletion.
- Require an authenticated session for account export and deletion. Require recent reauthentication before connector revocation is enabled or the service expands beyond the constrained private beta.
- Use no-cost individual multi-factor authentication or passkeys for operator accounts wherever the current provider plan offers them. Paid organization-wide enforcement is not an MVP gate while there is one operator and no financial-data connector.
- Before enabling connector creation or expanding beyond the constrained private beta, add and verify explicit application-level rate limits and monitoring for sign-in, account recovery, connection creation, export, and deletion endpoints.

## Tenant-isolation requirements

Every user-owned table or document must have an immutable owning application user ID.

The server must:

- derive ownership from the verified session, never a request body or query parameter
- deny access when no policy matches
- scope reads, writes, updates, deletes, exports, notifications, and background jobs by owner
- validate ownership even when an object identifier is a random UUID
- prevent user-controlled filters, includes, sort keys, or relationship expansion from bypassing ownership
- prevent service credentials from reaching the browser
- separate public catalog queries from user-owned joins
- map connector callbacks and webhooks to a connection on the server before touching user-owned state
- stop processing when a connector callback maps to zero or multiple connections

There is no household, shared portfolio, delegated user, public profile, or friend-access permission in the MVP.

### Required isolation tests

For two synthetic users, A and B, automated tests must prove that A cannot:

- list, read, create under, update, or delete B's user card
- access B's benefit periods, usage events, enrollments, welcome offer, or lifecycle notes
- access B's connector, consent state, provider IDs, or mapping observations
- cause a reminder or background refresh to operate on B's data
- export or delete B's data
- access B's data using a guessed UUID, stale URL, alternate HTTP method, nested relationship, or batch endpoint
- retain access after logout, session revocation, or account deletion

The same tests must run against application authorization and database-level isolation when the selected database supports row-level policies.

## Connector and OAuth requirements

- Prefer provider-hosted OAuth/OIDC authorization; the application must never collect issuer credentials.
- Use authorization code flow with PKCE when supported.
- Validate exact redirect URIs, state, issuer, audience, nonce where applicable, and token signatures.
- Exchange authorization codes and refresh tokens only on the server.
- Request the narrowest provider products, scopes, institutions, and accounts that satisfy card discovery.
- Require the provider or an infrastructure boundary outside Card Benefits to omit prohibited fields before the response reaches the application. An application adapter that receives and discards them is insufficient.
- Maintain an explicit allowlist from provider response fields to the normalized connector observation.
- Reject unsupported account types and unknown response shapes without storing the raw response.
- Encrypt connector tokens with a managed key or vault. Store ciphertext, key version, connector, owner, and rotation metadata separately from ordinary user-card fields.
- Restrict secret decryption to the connector worker path and production break-glass procedure.
- Prefer short-lived, audience-restricted, sender-constrained tokens and refresh-token rotation when providers support them.
- Verify webhook signatures, timestamps, replay protection, and payload size before processing.
- Make disconnect idempotent: revoke provider access, delete local secret material, stop refresh jobs, and mark the card as manually maintained or stale.

## Logging, analytics, and diagnostics

Logging uses an allowlist, not post-hoc redaction.

Allowed operational fields:

- timestamp
- environment and service name
- random request/correlation ID generated by Card Benefits
- event type and severity
- route or job name without query strings
- success/failure class and sanitized error code
- internal actor ID for security events
- connector name and aggregated health result when no user/card identifier is included

Never log or send to analytics:

- passwords, sessions, authorization codes, tokens, cookies, signing secrets, or encryption material
- provider request/response bodies or headers
- account numbers, masked suffixes, provider account/connection IDs, product names, card nicknames, or issuer-provided descriptions
- transactions, merchants, balances, statements, payments, reward data, or benefit usage amounts
- email addresses, notification destinations, lifecycle notes, valuations, exports, screenshots, or support attachments
- full URLs, query strings, request bodies, database rows, or unfiltered stack-trace locals

MVP authenticated pages must not load third-party behavioral analytics, advertising pixels, session replay, or support-chat scripts.

Security events such as authentication failure, authorization denial, token rotation, disconnect, export, deletion, and operator access may be logged without content. Application-controlled operational logs and security audit events are retained for at most 30 days, then deleted. Access is limited to the operator account, using no-cost MFA or a passkey where the provider plan supports it and otherwise a unique password, provider security alerts, and active-session review.

## Support and operator access

- The MVP has no support impersonation or routine operator data browser.
- Support uses a random request ID, time window, connector name, and sanitized error code.
- Users must not send card statements, account screenshots, credentials, tokens, transaction exports, or full account numbers.
- Any future privileged support access must be time-limited, purpose-bound, explicitly approved, audited, and visible to the affected user.
- Production database access is break-glass only. Every use requires a recorded reason and post-access review.
- Synthetic data must be used in development, automated tests, screenshots, documentation, demos, and issue trackers.

## Retention and deletion schedule

| Data | Retention |
| --- | --- |
| Active user-owned data | Until the user deletes the record or account |
| Connector token | Until disconnect, expiry without renewal, revocation, or account deletion |
| Connector and provider IDs | Until disconnect or the related card/connection is deleted, whichever is earlier |
| Sanitized operational/security logs | 30 days |
| Notification delivery result without content | 30 days |
| Temporary export | Maximum 24 hours |
| Job queue and cache entries | Maximum 24 hours; no prohibited or raw provider data allowed |
| Primary-store deleted records | Remove within 24 hours of verified deletion |
| Encrypted backups, when enabled | Maximum 35-day rolling retention; deletion completes through natural backup expiry. |

Retention jobs must be automated, observable, idempotent, and tested before their corresponding data class or connector is enabled. A failed deletion or revocation job must alert the operator without including the affected secret or record content. The manual private beta uses the documented operator-assisted deletion procedure and has no connector tokens. The beta makes no automated backup recovery promise. See [backup and recovery](runbooks/private-beta-operations.md#backup-and-recovery) for dated backup evidence and readiness checks.

## Disconnect procedure

1. Verify a recent authenticated session and ownership of the connection.
2. Stop new connector refresh jobs.
3. Attempt provider revocation immediately.
4. Delete local access and refresh tokens regardless of provider response.
5. Retry provider revocation safely for up to 24 hours using a revocation handle only if the provider design permits it without retaining an active token.
6. Delete provider connection/account identifiers within 24 hours.
7. Preserve the user's card, catalog mapping, benefit ledger, and lifecycle notes as manually maintained data unless the user also deletes them.
8. Record a content-free disconnect audit event.

## Account export

The export includes only the authenticated user's:

- card and canonical catalog references
- manually maintained dates, valuations, and lifecycle notes
- benefit enrollment and usage events
- welcome-offer and annual-review records
- notification preferences
- connection name, state, and consent dates without tokens or provider account identifiers

The export excludes secrets, raw provider data, internal security events, other users' data, and proprietary operational configuration.

## Account deletion procedure

1. Require an authenticated session and a clear confirmation. Add recent reauthentication before automated deletion or connector revocation is enabled.
2. Revoke sessions and stop new background work.
3. Run the disconnect procedure for every provider connection.
4. Delete user-owned records, notification destinations, exports, and pending jobs from primary systems within 24 hours.
5. Request deletion from authentication and notification providers within 24 hours.
6. Leave only content-free operational/security events to age out within 30 days.
7. When automatic backups are introduced, allow encrypted backups containing deleted records to expire within 35 days and reapply deletion tombstones after a restore before serving traffic. The private beta makes no automatic-backup recovery promise.
8. Show a deletion receipt that does not expose internal identifiers or secrets.

## Incident triggers and response

Treat any of the following as a security/privacy incident:

- receipt or persistence of a prohibited field
- secret, session, provider payload, or user-owned content in logs, analytics, traces, crash reports, or support tooling
- cross-user access or an authorization policy bypass
- connector token replay, unexpected scope, unverified webhook, or failed revocation beyond 24 hours
- data retained past its schedule
- production access without a recorded break-glass reason

Immediate response:

1. Stop the affected ingestion, job, endpoint, or release.
2. Preserve content-free security evidence while preventing further sensitive logging.
3. Revoke affected sessions and connector tokens and rotate application secrets or keys when relevant.
4. Determine affected users and data classes without copying raw data into issue trackers.
5. Notify affected users and providers when required by the incident plan or applicable obligations.
6. Delete improperly retained data and verify downstream deletion.
7. Add a regression test and update this contract before re-enabling the path.

## Release gate

No feature that handles authentication, user-owned data, connector data, exports, notifications, logs, or deletion may ship until its review proves:

- every received field appears in the field-handling matrix
- every user-owned operation enforces ownership in application code and the database where supported
- secrets are absent from browser code, logs, analytics, exceptions, and fixtures
- provider payloads are projected through an explicit allowlist
- required isolation, disconnect, export, deletion, and retention tests pass
- synthetic fixtures cover success, unknown field, cross-user, expired consent, revoked token, and deletion failure cases
- the user-facing consent and privacy text matches actual behavior

## Legal and compliance review triggers

This contract is an engineering policy, not legal advice. Obtain qualified review before:

- production access to financial-data providers
- claiming that the product is outside PCI DSS or another regulatory scope
- receiving any transaction, balance, statement, rewards, identity, or payment data
- using data for recommendations, advertising, model training, sale, sharing, or purposes beyond the user's benefit tracker
- serving users outside the initially reviewed jurisdictions
- changing deletion, backup, incident-notification, or consent commitments

## Supporting standards

- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- [OAuth 2.0 Security Best Current Practice, RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html)
