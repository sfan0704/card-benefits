# Architecture and implementation stack

- Status: historical CAR-11 architecture decision. The [canonical target state](target-state.md) governs current design and status.
- Decision date: 2026-08-03 (revised after solo-operations and cost review)
- Linear parent: [CAR-11](https://linear.app/card-benefits/issue/CAR-11)
- Scope: transaction-free MVP for an individual account

The August decision below records the original stack, rollout sequence and cost assumptions. Use the [target state](target-state.md) and [validation guide](remote-development.md) for current tooling, repository and release status. The repository uses Node test suites, Playwright and disposable SQL checks. This decision history includes earlier test-stack and scheduling proposals. Hosted reuse and cutover remain with [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146) and [CAR-153](https://linear.app/shihhao-fan/issue/CAR-153).

## Original decision

Build Card Benefits as a single TypeScript web application with:

- **Next.js App Router** for server-rendered pages, server actions, and route handlers
- **Node.js 24 LTS** and npm for a current, supported runtime with minimal tooling
- **Supabase Auth with Google OAuth** for private-beta sign-in, using a strict server-only session pattern
- **Supabase Postgres** for the canonical catalog, private user data, Row Level Security, migrations, scheduled database work, and encrypted connector secrets
- **Vercel** for web deployment, preview deployments, HTTPS, and scheduled HTTP work when needed
- **GitHub Actions** for validation and deployment gates
- **Vitest, React Testing Library, Playwright, and pgTAP** for domain, component, end-to-end, schema, and tenant-isolation tests

The browser never talks directly to the database, and browser JavaScript never receives Supabase session or provider tokens. Next.js is a Backend for Frontend: it resolves Supabase Auth access and refresh tokens from `Secure`, `HttpOnly` cookies in request-scoped server code, validates the request, calls the Supabase Data API with the user's short-lived access token, and relies on Postgres RLS as a second authorization boundary.

Provider-assisted card discovery remains behind a feature flag until CAR-20/21/22 prove an approved metadata-only configuration. The complete manual MVP can ship without any financial-data provider.

## Why this stack

### Solo-project fit

- One language and one deployable application reduce context switching.
- Next.js covers public pages, authenticated UI, server endpoints, and background-trigger endpoints without a separate API service.
- One Supabase project supplies authentication, Postgres, RLS, Vault, and Cron; Vercel supplies the web runtime and TLS. This keeps the deployed stack to two platforms.
- SQL migrations and RLS make the ownership contract inspectable and testable.
- The stack can start locally and on free development tiers, then move to paid production without rewriting the domain.

### Privacy fit

- Supabase documents `HttpOnly` access and refresh token cookies as supported for a traditional server-only web application. Card Benefits adopts that narrower pattern and does not create a browser Supabase client.
- Supabase Auth and the Data API share the same verified JWT and `authenticated` database role, avoiding a second identity vendor and token bridge.
- All application data access stays server-side, so the browser receives rendered/validated data rather than a general database client.
- Supabase Vault supports authenticated encryption for future provider tokens, including encrypted backups.
- A strict schema and allowlisted connector adapter can reject prohibited provider fields before persistence.

### Product fit

- PostgreSQL handles immutable versions, date ranges, append-only ledgers, constraints, and owner-scoped queries well.
- Server rendering supports an action-oriented, accessible UI without making every page a client-side application.
- The architecture supports manual tracking first and connectors later without changing the core card/benefit model.

## Architecture diagram

```mermaid
flowchart LR
    U["User browser"] -->|"HTTPS + Secure HttpOnly session cookies"| W["Next.js on Vercel"]
    W -->|"Server-only PKCE login / refresh / logout"| A["Supabase Auth"]
    W -->|"User-scoped Supabase JWT"| API["Supabase Data API"]
    API -->|"RLS enforced"| P[("Postgres")]

    P --> C["Catalog + citations"]
    P --> D["Owner-scoped cards and benefit ledger"]
    P --> J["Scheduled period, reminder, retention jobs"]
    P --> V["Vault secret references"]

    W -->|"Server-only connector adapter"| F["Approved financial-data provider"]
    F -->|"Allowlisted identity metadata only"| W
    W -->|"Create / rotate / revoke"| V

    G["GitHub Actions"] -->|"Test and validate"| W
    G -->|"Migrations + catalog package"| P
```

The provider path is disabled until its field contract passes CAR-7 and the provider spikes.

## Alternatives considered

| Option | Advantages | Reason not selected |
| --- | --- | --- |
| Auth0 + Next.js + Supabase | Encrypted `HttpOnly` application sessions and a mature identity boundary | Adds a third deployed platform, a separate tenant and SDK, and Auth0-to-Supabase claim/token integration. The MVP can preserve the `HttpOnly` boundary with Supabase Auth's documented server-only web-app pattern. Reconsider Auth0 if that pattern fails the CAR-13 executable security tests. |
| Clerk + Supabase | Excellent UI and straightforward Next.js integration | Clerk's short-lived `__session` token is intentionally browser-readable. Strong for many products, but not the strictest match for this MVP. |
| Auth.js/Better Auth + Postgres | Open source, full control, fewer identity-vendor dependencies | More responsibility for password/email/session operations and security upgrades than this solo project should own initially. |
| Separate React SPA and API service | Clear service boundary | Two deployables, browser token handling, CORS, and duplicated tooling add cost without an MVP benefit. |
| Firebase/Firestore | Fast authentication and managed backend | The temporal/versioned relational model, append-only ledgers, constraints, and owner-scoped joins fit PostgreSQL better. |
| Fully self-hosted Postgres, auth, and app | Maximum control | Backups, patching, monitoring, TLS, incident response, and uptime are too much operational burden for the current project. |

Supabase Auth is replaceable behind an application identity interface. The database stores an internal user UUID plus the verified Supabase issuer/subject mapping, so a future identity migration does not require changing every owner ID.

## Runtime and application structure

Use the current supported Next.js App Router on Node.js 24 LTS. Pin exact package versions in the lockfile and let automated dependency pull requests propose upgrades; do not encode “latest” in production builds.

```text
src/
  app/
    (public)/
    (auth)/
    (product)/
      use-soon/
      cards/
      best-card/
      reminders/
      settings/
    api/
      health/
      connector-callbacks/
      jobs/
  components/
    ui/
    cards/
    benefits/
    lifecycle/
  domain/
    catalog/
    cards/
    benefits/
    periods/
    welcome-offers/
    annual-review/
    reminders/
    connectors/
  server/
    auth/
    db/
    actions/
    jobs/
    logging/
    secrets/
  validation/
  styles/

catalog/
  schema/
  products/
  sources/
  fixtures/
  changes/

supabase/
  migrations/
  seed.sql
  tests/
    database/
    fixtures/

tests/
  unit/
  integration/
  e2e/
```

### Module rules

- `domain` contains pure business rules and knows nothing about Next.js or Supabase clients.
- `server` contains all secrets, session resolution, data access, jobs, and connector adapters.
- `components` receive already-authorized view models; they do not query tables.
- `app` coordinates routing and renders server components by default.
- Client components are used only for local interaction that materially needs browser state.
- Database row types do not flow directly into UI components; explicit view-model mappers prevent accidental field exposure.
- External provider types stop at the connector adapter; normalized allowlisted observations cross into domain/application code.

## Authentication

### Supabase Auth server-only mode

Enable Google OAuth in Supabase Auth for the private beta. Do not enable password, magic-link, phone, anonymous, or additional social providers until there is a product need and their recovery, abuse, delivery, and deletion behavior passes CAR-7.

Use `@supabase/ssr` only from modules marked `server-only`. Card Benefits intentionally adopts Supabase's traditional server-only web-application pattern:

1. A same-origin server action starts Google OAuth using PKCE and redirects to the provider.
2. A server route handles the allowlisted callback and exchanges the one-time code for a Supabase session.
3. Server code stores the access and refresh token cookies with `HttpOnly`, `Secure` in deployed environments, `SameSite=Lax`, a host-only domain, and the narrowest practical path.
4. A Next.js Proxy refreshes the session in request scope and copies every replacement cookie option and no-store response header supplied by `@supabase/ssr`.
5. Server Components, Server Actions, and Route Handlers create a new request-scoped Supabase client; no client is kept in module/global state.
6. Browser code never imports `@supabase/supabase-js`, `@supabase/ssr`, a session token, or a general database client.

The official rich-client examples allow browser-readable cookies because client-side Supabase code refreshes the session. That is not this application's mode. Interactive Client Components may manage form state, but all authentication and data operations cross a same-origin server action or route.

Required configuration and tests:

- exact production and preview callback URL allowlists; no wildcard production redirects
- PKCE, OAuth state, exact redirect, issuer, audience, expiration, and signature verification
- `HttpOnly` and `SameSite=Lax` on every session-cookie chunk and refresh response
- `Secure` on every deployed session cookie; localhost is the only exception
- authenticated and session-refresh routes are dynamic and send `Cache-Control: private, no-store`
- request-scoped clients only; no session/client state survives between Vercel requests
- rolling and absolute session limits when supported by the selected Supabase plan
- recent-authentication check for export, deletion, and connector revocation
- no-cost individual MFA or passkeys on operator accounts where the current provider plan offers them; paid organization-wide enforcement is not required for the constrained private beta

`@supabase/ssr` is still documented as beta, so its exact version is pinned. CAR-13 must prove callback, refresh rotation, concurrent requests, logout, cache headers, cookie attributes, and absence from client bundles. Failure of the server-only `HttpOnly` pattern is a production blocker and reopens the Auth0 alternative; it is not permission to weaken CAR-7.

### Identity mapping

`application_users` stores:

- internal UUID primary key
- verified Supabase Auth issuer
- verified Supabase Auth subject
- account status and timestamps

The unique key is `(auth_issuer, auth_subject)`. No email is required in application tables.

Supabase Auth issues the verified JWT and the literal `role = authenticated` database role. A private Postgres function maps its issuer/subject to the internal application user UUID for RLS evaluation.

The mapping function:

- has an empty, fixed `search_path`
- accepts no user-supplied owner ID
- derives issuer and subject from the verified JWT only
- returns null when the mapping is absent or ambiguous
- is covered by pgTAP tests

Initial user provisioning is an idempotent, narrowly scoped server operation after authentication. It may create only the caller's mapping and no user-owned domain data.

A synthetic local-auth adapter may exist for automated/local development only. It must require an explicit local flag, refuse to start when Vercel or a production environment is detected, use fixed synthetic identities, and be impossible to select through a browser request. Preview and production always use Supabase Auth.

Full-stack browser tests use a separate disposable integration runtime backed by the local Supabase stack. Its two allowlisted synthetic personas may be selected on the local sign-in page so Playwright can exercise the real Auth, server-action, Data API, RLS, and Postgres path. This runtime accepts only loopback HTTP origins, requires an explicit opt-in and local test password, uses a non-`Secure` cookie only because loopback has no TLS, and refuses Vercel or a production Node runtime. The local Supabase database and Auth users are destroyed with the test environment. The integration controls never enable password sign-in in preview or production, where Google remains the only provider.

### Session and CSRF behavior

- State-changing operations use same-origin server actions or route handlers.
- Validate `Origin`/host, use `SameSite`, and include CSRF protection where the framework path does not provide it.
- OAuth/OIDC state, PKCE, exact redirects, issuer, audience, expiration, and signatures are verified by the SDK/configuration.
- Logout runs through a server action, revokes the selected Supabase session scope, and expires every local session-cookie chunk.
- Account recovery and sensitive changes revoke all application sessions.

## Database layout

Use PostgreSQL schemas to make privilege boundaries visible:

| Schema | Purpose | Browser/API exposure |
| --- | --- | --- |
| `catalog` | Immutable public product, benefit, earning, source, and citation data | Authenticated read through allowlisted views/functions |
| `app` | Owner-scoped cards, periods, ledgers, offers, reviews, reminders, mappings | Authenticated access with RLS; server application only |
| `connector_private` | Connection metadata and Vault references | No direct authenticated grants |
| `private` | JWT mapping helpers, privileged job functions, deletion state | Not exposed |
| `audit` | Content-free security/publication events | No user access except export-safe events through an allowlisted view |

Every user-owned table has:

- `owner_user_id UUID NOT NULL`
- an owner index
- RLS enabled and forced where supported
- explicit `TO authenticated` policies for select/insert/update/delete
- both `USING` and `WITH CHECK` on updates
- composite owner-scoped foreign keys for user-owned parents/children
- no public/anonymous grant

Views used by authenticated users are `security_invoker` or inaccessible. Security-definer functions live outside exposed schemas, set an empty search path, qualify every object, validate ownership, and receive explicit grants only.

### Query rule

Application queries include an explicit owner filter even though RLS enforces the same boundary. The server never accepts `owner_user_id` from a request. It derives the internal owner from the verified session/JWT.

### Service credentials

Supabase secret/service keys bypass RLS and therefore:

- never enter browser code or general request-path clients
- are not used for ordinary user reads/writes
- are isolated to catalog publication, retention/deletion, and connector workers that genuinely require cross-row operation
- use separate small modules and, where possible, dedicated least-privilege database functions instead of a general service client
- generate content-free audit events

CI must fail if the secret-key environment name appears in client bundles or client-importable modules.

## Data access pattern

1. A request arrives at Next.js with `Secure`, `HttpOnly` Supabase Auth session cookies.
2. A request-scoped server client validates the token claims and refreshes the session when required.
3. Input is parsed with a strict schema; unknown fields are rejected.
4. The same request-scoped server client sends the short-lived Supabase access token to the Data API.
5. Supabase verifies the signature, claims, expiry, and authenticated database role.
6. The application mapping resolves the verified issuer/subject to the internal owner UUID.
7. RLS compares each row's owner to that resolved internal UUID and authorizes the operation.
8. The server maps the result into an explicit view model.
9. The response logs only request ID, route, outcome, duration, and sanitized error code.

No Supabase client, project URL/key, session token, or provider token is needed by client JavaScript.

## Domain and command pattern

Each mutation is an explicit command, for example:

- `addManualCard`
- `confirmCardMapping`
- `setBenefitUsedTotal`
- `reverseBenefitUsageEvent`
- `setEnrollmentState`
- `upsertWelcomeOfferProgress`
- `recordAnnualReviewDecision`
- `disconnectProvider`
- `deleteAccount`

Commands:

- validate an allowlisted input schema
- resolve the owner from the session
- run in a transaction when multiple rows change
- carry an idempotency key for retryable writes
- append events rather than overwrite ledger history
- return a narrow result/view model
- emit a content-free operational event

Reads use dedicated owner-scoped query functions such as `getUseSoon`, `getOwnedCards`, `getCardDetail`, and `getAnnualReview`. UI code does not assemble domain state through arbitrary table access.

## Period and reminder work

The transaction-free MVP derives current benefit periods during reviewed catalog assignment and synchronizes owner reminders when the authenticated reminder surface is requested. In-app delivery records one append-only receipt for each due occurrence and exposes a bounded failure/retry path. This keeps the first delivery slice inside the existing Vercel + Supabase stack with no queue or messaging vendor.

Do not enable a reminder scheduler or external channel for the MVP. If later requirements need delivery while a user is away, use Supabase Cron/`pg_cron` for database-local scheduled work such as:

- generate future benefit periods idempotently
- create/suppress reminder records
- age out logs and expired export/deletion records
- detect overdue catalog verification
- retry content-free deletion/revocation work

Each job has:

- a database advisory lock or other concurrency guard
- an idempotency key
- a bounded batch size and runtime
- owner scope on every user-row operation
- content-free run status
- safe retry and dead-letter state without raw payloads

Vercel Cron is reserved for later HTTP-level work that must invoke application code. Its plan limits must be rechecked before enabling it. Do not design a benefit deadline that depends on minute-level cron timing.

## Connector boundary

Define a provider-neutral server interface:

```text
createConsentSession(owner, returnUrl) -> providerRedirect
handleCallback(code, state) -> connectionReference
listCardIdentityMetadata(connection) -> normalized observations
refreshCardIdentityMetadata(connection) -> normalized observations
revokeConnection(connection) -> revocation result
```

An adapter owns the provider SDK/schema and applies an explicit projection into:

- institution identifier
- opaque connection/account reference when strictly required
- provider product/display name
- account type/status
- consent expiration and connection state

The adapter rejects unknown fields or prohibited account/product responses before any queue/database write. It never returns raw provider payloads to calling code, exceptions, logs, fixtures, or tests.

Connector access and refresh tokens are stored in Supabase Vault. Only narrowly granted private functions used by the connector worker may create, decrypt, rotate, or delete them. The application table stores the Vault secret UUID and key/rotation metadata, never token text.

Real provider tests run only in the provider's approved sandbox with provider-issued synthetic credentials. Unit and CI fixtures are handwritten allowlisted examples; raw captured payloads are not committed.

## Catalog publication

Catalog records are authored as machine-validated structured files and reviewed in GitHub. A deterministic importer:

1. verifies schema and source citations
2. runs temporal and period fixtures
3. produces an impact preview
4. hashes the package
5. requires an explicit production publication action
6. inserts immutable versions and publication event atomically
7. refuses a previously applied hash

The importer uses a dedicated privileged path. It cannot read user-owned tables except an aggregate affected-card count exposed through a purpose-specific function.

## Validation and types

- TypeScript strict mode is mandatory.
- Runtime request, environment, catalog, and provider projections use strict schemas that reject unknown keys.
- Database-generated types are committed or generated in CI and checked for drift.
- Monetary values travel as decimal strings plus currency, never JavaScript floating-point arithmetic.
- Dates use `YYYY-MM-DD` domain values; instants use UTC ISO timestamps.
- Exhaustive unions model Unknown, Unused, Partial, Used, Skipped, Unavailable, source, and confidence states.
- No `any` at trust boundaries.

## UI approach

- Server Components by default; Client Components only for local forms, dialogs, and progressive interaction.
- Semantic HTML and native form controls first.
- A small project-owned component layer implements the CAR-10 interaction contract.
- Tailwind CSS may provide styling primitives, but component semantics and accessible state remain explicit in project code.
- Avoid a large dashboard/component framework that introduces analytics, session replay, or unnecessary dependencies.
- Target WCAG 2.2 AA and test keyboard, focus, reflow, contrast, labels, errors, and authentication flows.

## Testing strategy

### Pure domain tests with Vitest

- period generation for all schedule kinds
- leap years, month-end, timezone, anniversary, statement-cycle, and rolling windows
- used/remaining derivation and correction/reversal replay
- Use Soon priority and stable tie-breaking
- annual recurring-value calculation excluding first-year offers
- mapping candidate ranking without automatic confirmation
- catalog bitemporal version selection

### Database tests with pgTAP

- required tables, constraints, indexes, and RLS policies exist
- all user-owned tables have and enforce owner IDs
- user A cannot select/insert/update/delete/reference/export user B's rows
- anonymous access returns no private rows
- updates cannot change ownership
- views invoke caller security and private schemas have no unintended grants
- correction/reversal references stay inside the same owner and parent ledger
- service/definer functions have fixed search paths and exact grants

### Integration tests

- Supabase Auth issuer/subject maps to the correct internal owner
- login callback, refresh rotation, concurrent requests, and logout preserve the server-only session boundary
- every session cookie is `HttpOnly`, deployed cookies are `Secure`, and refresh responses are private/no-store
- production builds contain no browser-importable Supabase client or session code
- server actions reject unauthenticated, cross-user, extra-field, duplicate, and stale requests
- idempotency prevents duplicate periods/events
- disconnect preserves the card/ledger and deletes connector references
- account deletion queues and completes every scoped step
- provider adapter rejects prohibited and unknown fields

### End-to-end tests with Playwright

- sign in, first run, and manual card add
- benefit partial update, correction, reversal, skip, and enrollment
- Unknown versus Unused rendering
- welcome offer and annual review separation
- export, disconnect, and delete confirmation
- keyboard-only completion and automated accessibility checks

All test users and cards are synthetic.

## CI/CD

Every pull request runs:

1. dependency lockfile integrity and secret scan
2. formatting and lint
3. TypeScript typecheck
4. unit/component tests
5. local Supabase migrations and pgTAP tests
6. integration tests with two synthetic users
7. production build
8. focused Playwright smoke/accessibility tests
9. catalog schema, citations, freshness, and period fixtures when catalog files change

`main` is protected: pull request, passing required checks, no unresolved review, and no direct production database change. Linear is the work source of truth; every PR links its CAR issue.

Deployments:

- **Local:** local Next.js and disposable local PostgreSQL/Supabase services with synthetic identity/data; no hosted dependency is required for domain and database tests
- **Preview:** Vercel preview + one free development Supabase project containing synthetic users/data only; Google OAuth is enabled only when testing the real login flow
- **Production:** a separate paid Supabase project + Vercel production environment

Preview code can never point at the production Supabase project, Vault, Google OAuth client, or provider credentials.

## Logging and observability

Use an application logging wrapper that only accepts an allowlisted event type and fields. It drops request headers/bodies, cookies, URLs with query strings, database rows, local variables, provider payloads, and user content.

Store content-free security/publication events in Postgres for 30 days and delete them with an automated job. Platform runtime logs may have shorter retention; never increase them beyond the CAR-7 limit without review.

Initial measures:

- route/job success, failure class, and duration
- authentication/authorization denial counts
- catalog freshness/dispute counts
- period generation and reminder job results
- connector aggregate health after connectors launch
- deletion/revocation jobs overdue

Do not add Sentry, session replay, behavioral analytics, support chat, or a log drain until its exact fields, region, retention, deletion, and data-processing terms pass CAR-7.

## Backups, retention, and deletion

- Production requires automated database backups; the Supabase Free plan is not sufficient for production because it has no automatic backups and may pause.
- Keep backup retention at or below CAR-7's 35-day maximum.
- Temporary exports are encrypted and expire within 24 hours.
- Primary deletion completes within 24 hours; deletion tombstones are reapplied after any restore.
- Connector secrets are revoked and deleted immediately on disconnect/deletion, subject to the documented retry window.
- Operational/security events expire after 30 days.
- Restore procedures are tested with synthetic data before launch and after material infrastructure changes.

## Security headers and web hardening

Deploy with:

- strict Content Security Policy with nonces/hashes and no third-party scripts on authenticated pages
- `frame-ancestors 'none'` except reviewed issuer/provider paths that truly require another policy
- `X-Content-Type-Options: nosniff`
- strict referrer policy
- permissions policy disabling unused browser capabilities
- HSTS after HTTPS/domain verification
- private/no-store caching on authenticated responses
- request size limits and rate limits on auth-adjacent, mutation, export, deletion, and connector endpoints

No authenticated response or session-refresh response may enter a public CDN cache.

## Dependency and upgrade policy

- Use Node.js 24 LTS, not a Current non-LTS line.
- Commit `package-lock.json`; CI uses `npm ci`.
- Pin direct dependencies and schedule grouped automated upgrade PRs.
- Apply security patches promptly after tests pass.
- Remove unused dependencies and browser scripts.
- Treat major Next.js or Supabase Auth/SSR SDK changes as architecture/security reviews.
- Run dependency audit and GitHub dependency alerts; never auto-merge authentication, database, connector, or build-system majors.

## Cost and account plan

Development can begin at no infrastructure cost using local services and free development accounts.

Expected initial production baseline, based on published pricing on 2026-08-03:

| Service | Development | Production expectation |
| --- | --- | --- |
| Supabase Auth + Postgres + Vault + Cron | Free development project: 500 MB database, 50,000 MAU, and social OAuth | Pro starts at $25/month and supplies one non-pausing Micro project, 8 GB database allowance, 100,000 MAU, and seven days of daily backups; required when the beta becomes relied upon |
| Vercel | Hobby for personal/non-commercial development | Hobby may be enough for private personal use; Pro is currently $20/month when the project becomes commercial or needs Pro controls/usage |
| GitHub | Free private repository and included Actions minutes | Expected to remain on Free for the solo MVP |
| Google OAuth | No separate application subscription for the selected sign-in flow | Recheck Google platform terms and quotas before public launch |
| Domain/email | Optional during local development | A domain is a separate annual cost; no email-delivery service is needed while sign-in is Google-only and reminders stay in-app |

Expected operating cost is $0/month during development, approximately $25/month for a dependable private beta on Supabase Pro with Vercel Hobby when eligible, and approximately $45/month after Vercel Pro is required. Provider API pricing is separate, can be materially higher, and is not authorized by this decision.

Set provider spend caps and alerts. Pricing and terms must be rechecked immediately before any purchase.

## Delivery sequence

### Slice 1: private manual benefit ledger

- project scaffold and CI
- Supabase Auth server-only session boundary behind an interface, with a local synthetic identity mode only in development
- initial Postgres migrations for user, catalog, user card, benefit period, and usage event
- RLS and two-user isolation tests
- one synthetic catalog card with monthly benefits
- sign-in shell, My Cards, card detail, and manual used-total update
- no provider connection, notifications, welcome offer, or annual review yet

### Slice 2: action queue

- period generator
- enrollment and skip/correction/reversal
- Use Soon read model and UI
- in-app reminders

### Slice 3: lifecycle

- welcome-offer cumulative progress
- annual review and recurring-value explanation
- export and deletion

### Slice 4: catalog operations

- structured catalog packages, validation, citations, fixtures, and publication
- initial supported-card cohort

### Slice 5: connected discovery

- only after one provider passes CAR-6/CAR-7/CAR-20/21/22
- server adapter, Vault, consent, mapping confirmation, refresh, stale, reconnect, and disconnect

## Release gates

No production release until:

- CAR-7 and CAR-8 changes are reviewed and merged
- all owner-scoped schema, RLS, and cross-user tests pass
- Supabase Auth Google OAuth is configured with exact production origins/callbacks
- session callback, refresh, cache, logout, and client-bundle tests prove that browser JavaScript cannot read session tokens
- no-cost individual MFA or passkeys are enabled on operator accounts wherever the current provider plan offers them; a paid enforcement tier becomes a gate only before multiple administrators or materially broader access
- backup, restore, export, deletion, and incident exercises pass with synthetic data
- authenticated responses are no-store and security headers pass
- secret scanning finds no credentials or real provider payloads
- privacy/consent copy matches actual fields and providers
- qualified legal/compliance review occurs before production financial-data-provider access

## Sources and current platform facts

- [Next.js App Router](https://nextjs.org/docs/app)
- [Node.js release schedule](https://nodejs.org/en/about/previous-releases)
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Supabase server-side auth](https://supabase.com/docs/guides/auth/server-side)
- [Supabase session and `HttpOnly` guidance](https://supabase.com/docs/guides/auth/sessions#using-http-only-cookies-to-store-access-and-refresh-tokens)
- [Supabase SSR advanced and cache guidance](https://supabase.com/docs/guides/auth/server-side/advanced-guide)
- [Supabase Google OAuth](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase database testing and pgTAP](https://supabase.com/docs/guides/local-development/testing/overview)
- [Supabase Vault](https://supabase.com/docs/guides/database/vault)
- [Supabase Cron](https://supabase.com/docs/guides/cron)
- [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs)
- [Supabase pricing](https://supabase.com/pricing)
- [Vercel pricing](https://vercel.com/pricing)

## CAR-11 definition of done

- [x] One deployable architecture and exact technology choices are selected.
- [x] The browser, web server, identity provider, database, jobs, Vault, provider, and CI trust boundaries are diagrammed.
- [x] Authentication satisfies the `HttpOnly` session contract and maps to database RLS.
- [x] User-owned RLS, privileged-service, connector, catalog, logging, backup, and deletion boundaries are explicit.
- [x] Local, preview, and production environments cannot share production identity/data/secrets.
- [x] Unit, database, isolation, integration, end-to-end, accessibility, and catalog tests are defined.
- [x] CI/CD, dependency upgrades, costs, release gates, and incremental delivery slices are documented.
- [x] The manual MVP can ship before any financial-data provider.
