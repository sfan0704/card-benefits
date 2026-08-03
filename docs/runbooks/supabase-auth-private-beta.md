# Supabase Auth private-beta setup

- Linear: [CAR-13](https://linear.app/card-benefits/issue/CAR-13)
- Status: US East production cutover and initial owner provisioning complete; remaining hosted security exercises pending
- Scope: Google-only sign-in for the private beta

This runbook provisions no infrastructure by itself. Do not place project keys, Google secrets, session cookies, user emails, or screenshots in GitHub or Linear.

## Approved defaults and provisioning state

Approved on 2026-08-03:

- use the closest available US East Supabase region;
- use the stable free Vercel production alias before adding a custom domain;
- use a dedicated Google Cloud project;
- begin with the owner as the only tester;
- automate export but use operator-assisted account deletion during the private beta; and
- remain on free plans until reliability requirements justify an upgrade.

Provisioned on 2026-08-03:

- Google Cloud project name: `Card Benefits`
- Google Cloud project ID: `card-benefits-504417`
- billing/free-trial activation: not enabled
- Supabase production project: `Card Benefits US East`
- Supabase project reference: `atgnooivdbdrihxwfelf`
- Supabase region: AWS North Virginia (`us-east-1`)
- Vercel production origin: `https://card-benefits-snowy.vercel.app`
- Vercel production branch: `codex/car-13-supabase-auth-boundary` until the stacked PRs merge
- Google OAuth client: `Card Benefits Supabase US East`
- database migrations `20260803000100` and `20260803000200`: applied successfully
- authentication providers: Google enabled; email, phone, anonymous, and other social providers disabled
- production environment: switched to the US East Supabase project and redeployed successfully
- anonymous hosted check: passed (`/` redirects to `/sign-in`)
- Google OAuth callback and initial owner provisioning: passed
- initial provisioning integrity: one Supabase Auth user, one internal application user, and one issuer/subject mapping
- authenticated production route: passed after restricting PostgREST to `app, catalog` and reloading its schema cache
- prior Canada Central project (`fgduswjfaoanaddjrooa`): permanently deleted at the owner's request

The initial owner account has been selected. Keep the tester allowlist outside GitHub and Linear.

## Provisioning choices

1. **Supabase project region.** Use the closest available US East region for the initial private-beta users.
2. **Stable application origin.** Use the Vercel production alias as `APP_ORIGIN`. OAuth callbacks must use an exact allowlist; do not use deployment-preview wildcards.
3. **Google Cloud ownership.** Use the dedicated `Card Benefits` project (`card-benefits-504417`) for the OAuth consent screen and client credentials.
4. **Initial testers.** Begin with the owner only. Keep the Google account allowlist outside the repository.
5. **Reliability point.** Remain on Supabase Free for development; upgrade to Pro only when people rely on the beta and non-pausing service plus daily backups are required.

## Supabase development project

1. Create one free development project in the approved region.
2. Enable only Google under Authentication providers. Keep password, magic-link, phone, anonymous, and other social providers disabled.
3. Configure the site URL and exact additional redirect URLs. Do not use a wildcard production callback.
4. Expose only the `catalog` and `app` API schemas needed by the application. Do not expose `app_private`, `connector_private`, or `audit`.
5. Apply migrations in lexical order and run every database test.
6. Keep the spend cap enabled. Do not add a Supabase custom-domain add-on.

Current dashboard limitation: the `Add URL` action did not persist an additional redirect URL during provisioning. The exact production callback is therefore also configured as the Site URL, so Supabase's safe default is the same callback. Re-test and add the same exact URL to the redirect allowlist when the dashboard action is available; do not substitute a wildcard.

The Data API dashboard also did not persist the custom-schema selection during provisioning. The production database therefore uses Supabase's documented PostgREST override:

```sql
alter role authenticator set pgrst.db_schemas = 'app, catalog';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
```

The migrations grant authenticated access only to the required `app` and `catalog` objects. `app_private`, `connector_private`, and `audit` are not in the PostgREST allowlist. Any future schema change must update this explicit override and reload both configuration and schema cache.

## Google OAuth client

1. Configure the consent screen for the selected Google Cloud project.
2. Create a Web application OAuth client.
3. Add the Supabase Google callback displayed by the Supabase dashboard as an exact authorized redirect URI.
4. Store the Google client ID and secret in the Supabase provider settings only.
5. Request no extra Google scopes. Card Benefits does not need Google APIs or Google provider refresh tokens.

## Application environment

Set these only in the Vercel preview/production environment, never in a committed `.env` file:

| Variable | Rule |
| --- | --- |
| `APP_ENV` | `preview` or `production` |
| `APP_ORIGIN` | Exact HTTPS application origin without a path |
| `SUPABASE_URL` | Exact HTTPS Supabase project origin |
| `SUPABASE_PUBLISHABLE_KEY` | Project key beginning with `sb_publishable_`; never a secret/service-role key |

The application deliberately does not use `NEXT_PUBLIC_` Supabase variables. Browser code has no Supabase client.

## Hosted validation gate

Run the following with synthetic accounts before inviting a friend:

- Google login begins only from the application and returns through `/auth/callback`.
- Every session and PKCE cookie is host-only, `HttpOnly`, `Secure`, `SameSite=Lax`, and rooted at `/`.
- Auth callback, refresh, sign-in, and authenticated responses are private/no-store.
- Two simultaneous refresh requests do not swap, lose, or expose sessions.
- Sign out revokes the current session, clears every cookie chunk, and leaves another device session intact.
- An anonymous request redirects to `/sign-in` and cannot call `app.ensure_current_user`.
- User A cannot read, mutate, reference, export, or delete User B's records.
- Production browser bundles contain no Supabase client, project key, service key, or session token.
- No email address is copied from Supabase Auth into application tables.
- Account deletion and restore exercises pass before the feature is enabled.

If the `HttpOnly` callback/refresh model fails any gate, stop production work and reopen the Auth0 alternative in CAR-11. Do not make the session cookies browser-readable.
