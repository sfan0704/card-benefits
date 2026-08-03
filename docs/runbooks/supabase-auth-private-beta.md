# Supabase Auth private-beta setup

- Linear: [CAR-13](https://linear.app/card-benefits/issue/CAR-13)
- Status: implementation complete with synthetic tests; hosted validation pending
- Scope: Google-only sign-in for the private beta

This runbook provisions no infrastructure by itself. Do not place project keys, Google secrets, session cookies, user emails, or screenshots in GitHub or Linear.

## Decisions required before provisioning

1. **Supabase project region.** Choose the region closest to the initial users. This is the production data-residency and latency decision.
2. **Stable application origin.** Choose the Vercel production domain or custom domain used as `APP_ORIGIN`. OAuth callbacks must use an exact allowlist.
3. **Google Cloud ownership.** Choose or create the Google Cloud project that will own the OAuth consent screen and client credentials.
4. **Initial testers.** Name the small set of Google accounts allowed into the private beta. Do not copy that list into the repository.
5. **Reliability point.** Remain on Supabase Free for development; upgrade to Pro only when people rely on the beta and non-pausing service plus daily backups are required.

## Supabase development project

1. Create one free development project in the approved region.
2. Enable only Google under Authentication providers. Keep password, magic-link, phone, anonymous, and other social providers disabled.
3. Configure the site URL and exact additional redirect URLs. Do not use a wildcard production callback.
4. Expose only the `catalog` and `app` API schemas needed by the application. Do not expose `app_private`, `connector_private`, or `audit`.
5. Apply migrations in lexical order and run every database test.
6. Keep the spend cap enabled. Do not add a Supabase custom-domain add-on.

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
