# Supabase Auth private-beta setup

- Linear: [CAR-13](https://linear.app/card-benefits/issue/CAR-13)
- Historical status: CAR-13 hosted sign-in, isolation, deletion and logical recovery checks completed in August 2026. Current hosted readiness is tracked in [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146).
- Scope: Google-only sign-in for the private beta

This runbook provisions no infrastructure by itself. Do not place project keys, Google secrets, session cookies, user emails, or screenshots in GitHub or Linear.

Database changes after the initial private-beta setup follow the development-first, tracked promotion process in [Supabase migration promotion](./supabase-migration-promotion.md). Do not apply a new hosted migration directly from the SQL editor.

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
- Vercel production branch during initial provisioning: `codex/car-13-supabase-auth-boundary` pending the stacked PRs. See the [documented deployment paths](../reference/infrastructure-inventory.md#release-paths-and-migration-authority) for later evidence.
- Google OAuth client: `Card Benefits Supabase US East`
- database migrations `20260803000100`, `20260803000200`, and `20260803000300`: applied successfully
- authentication providers: Google enabled; email, phone, anonymous, and other social providers disabled
- production environment: switched to the US East Supabase project and redeployed successfully
- anonymous hosted check: passed (`/` redirects to `/sign-in`)
- Google OAuth callback and initial owner provisioning: passed
- initial provisioning integrity: one Supabase Auth user, one internal application user, and one issuer/subject mapping
- authenticated production route: passed after restricting PostgREST to `app, catalog` and reloading its schema cache
- current-device sign-out: passed; the signed-out browser was redirected from `/use-soon` to `/sign-in`
- cross-device session preservation: passed; signing out in the in-app browser left the independent Chrome session authenticated
- simultaneous authenticated requests: passed with two Chrome tabs on the same session
- public response caching: `/use-soon`, `/sign-in`, and `/auth/callback` returned private/no-store policy (the protected route redirected while signed out)
- production bundle inspection: all nine application script bundles passed checks for Supabase project references, publishable/service-role keys, browser Supabase clients, and token-shaped values
- direct deployed cookie inspection: passed for every `card-benefits-auth` cookie chunk; each is host-only, `HttpOnly`, `Secure`, `SameSite=Lax`, and rooted at `/`
- production account controls: signed-in Settings renders the server export link and operator-assisted deletion request form
- production account permissions: authenticated can export and request deletion; authenticated cannot complete deletion; anonymous cannot export
- forced refresh rotation: passed after temporarily setting access-token lifetime to 60 seconds, issuing a fresh session, and loading two protected routes simultaneously after expiry
- production access-token lifetime: restored to the recommended 3,600 seconds immediately after the refresh exercise
- hosted two-user isolation: passed for cards, benefit assignments, benefit periods, usage events, direct references, lists, mutations, and server-generated exports
- hosted deletion and session revocation: passed; deleting the disposable tester's Supabase Auth user revoked both tester sessions, the application deletion removed every tester-owned row, and the identity tombstone prevented stale-session reprovisioning
- deletion safety: passed; the owner account and session remained healthy throughout, and every synthetic hosted validation record was removed after the exercise
- deleted-session behavior: passed after commit `a8bdc2f`; an authoritative Supabase Auth-user check now redirects a deleted user's still-unexpired cookie to sign-in instead of returning a server error
- prior Canada Central project (`fgduswjfaoanaddjrooa`): permanently deleted at the owner's request

The initial owner account has been selected. Keep the tester allowlist outside GitHub and Linear.

## Provisioning choices

1. **Supabase project region.** Use the closest available US East region for the initial private-beta users.
2. **Stable application origin.** Use the Vercel production alias as `APP_ORIGIN`. OAuth callbacks must use an exact allowlist; do not use deployment-preview wildcards.
3. **Google Cloud ownership.** Use the dedicated `Card Benefits` project (`card-benefits-504417`) for the OAuth consent screen and client credentials.
4. **Initial testers.** Begin with the owner only. Keep the Google account allowlist outside the repository.
5. **Reliability point.** Remain on Supabase Free for development; upgrade to Pro only when people rely on the beta and non-pausing service plus daily backups are required.

## Supabase development project

Provisioned on 2026-08-03:

- project name: `Card Benefits Development`
- project reference: `mhppghkxnalfoispkija`
- region: AWS North Virginia (`us-east-1`)
- plan/compute: Free / nano
- migrations `20260803000100`, `20260803000200`, and `20260803000300`: applied successfully
- seed catalog: applied successfully
- PostgREST schemas: restricted to `app, catalog`; private schemas remain unexposed
- synthetic account deletion and logical restore drill: passed and cleaned up
- platform backup state at provisioning: no backup was available in this Free development project

See the [environment inventory](../reference/infrastructure-inventory.md#environments) for the later Development observation. Follow these steps only after CAR-146 records a separately approved replacement decision:

1. Create one free development project in the approved region.
2. Enable only Google under Authentication providers. Keep password, magic-link, phone, anonymous, and other social providers disabled.
3. Configure the site URL and exact additional redirect URLs. Do not use a wildcard production callback.
4. Expose only the `catalog` and `app` API schemas needed by the application. Do not expose `app_private`, `connector_private`, or `audit`.
5. Apply migrations in lexical order and run every database test.
6. Keep the spend cap enabled. Do not add a Supabase custom-domain add-on.

Run `supabase/tests/operator/account_deletion_restore_drill.sql` only against a non-production project. It creates a synthetic tenant, snapshots its private rows, completes deletion, verifies the cascade/tombstone/audit trail, restores the snapshot, verifies authenticated export, and removes every drill row before committing. This is a logical recovery exercise; it does not claim to test Supabase platform backup restoration.

During initial provisioning, the `Add URL` action did not persist an additional redirect URL. The operator configured the exact production callback as the Site URL so Supabase would fall back to that callback. Verify the current exact callback in an approved readiness check and keep wildcard callbacks disabled.

During provisioning the Data API dashboard also did not persist the custom-schema selection. The operator applied Supabase's documented PostgREST override:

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

Set these hosted values only in the Vercel Production environment. Feature previews are intentionally build-only, with no hosted Auth or database values. Any future authenticated preview requires approval, development-project values and an exact preview callback. Keep hosted values out of committed `.env` files.

| Variable | Rule |
| --- | --- |
| `APP_ENV` | `production`; `preview` is supported only for a future explicitly configured non-production environment |
| `APP_ORIGIN` | Exact HTTPS application origin without a path |
| `SUPABASE_URL` | Exact HTTPS Supabase project origin |
| `SUPABASE_PUBLISHABLE_KEY` | Project key beginning with `sb_publishable_`; never a secret/service-role key |

The application deliberately does not use `NEXT_PUBLIC_` Supabase variables. Browser code has no Supabase client.

## Hosted validation gate

Run the following with synthetic data before inviting anyone beyond the two-person validation exercise:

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

### Second-person isolation and revocation exercise

Use a person who agrees that their private-beta account is disposable. Keep their Google account and any screenshots outside GitHub, Linear, and application data.

1. Add the person to the Google OAuth tester allowlist, if the consent screen is still in testing mode, then send them only the production application URL.
2. Have them sign in from their own browser profile or device and create a small, clearly synthetic card/benefit record. Do not use a real card number, statement, balance, or transaction.
3. While both people remain signed in, verify that each dashboard and JSON export contains only that person's synthetic records. Try normal application actions only; do not copy session values or private identifiers between accounts.
4. Have the disposable tester open a second signed-in session, request deletion from Settings, and confirm they understand that the account and synthetic records will be removed.
5. Complete the operator-assisted deletion steps below, then revisit a protected page from both tester sessions. Both must redirect to sign-in and neither may recreate the deleted tenant.
6. Record only pass/fail results and non-identifying row counts in the PR and CAR-13. Remove the tester from the OAuth allowlist when the exercise is complete.

Stop if either person can see the other's data, if any tester session remains usable after Auth-user deletion, or if a stale session reprovisions the tenant. For a new approved hosted exercise, record the failure in CAR-146 and resolve it before considering hosted readiness verified.

Completed on 2026-08-03. The hosted exercise passed for reads, writes, direct and nested references, lists, exports, deletion, two-session revocation, and stale-session reprovisioning prevention. The first post-deletion retry exposed a server error for a deleted Auth user whose signed cookie had not yet expired. Commit `a8bdc2f` added the authoritative Auth-user check, and the tester then confirmed the expected sign-in redirect. Live reminder scheduling and its worker isolation checks remain gated in [CAR-148](https://linear.app/shihhao-fan/issue/CAR-148).

## Private-beta export and deletion

The hosted settings page offers a server-generated JSON export. The database function derives the owner from verified JWT claims and accepts no owner identifier, so a caller cannot select another tenant. The export contains user-maintained records and relationship IDs but omits the internal owner ID, provider identity, email, tokens, and catalog-wide data.

Deletion is intentionally operator-assisted during the private beta:

Before accepting a request, confirm production includes migration `20260822000700`. Earlier deletion logic could not cascade through populated append-only lifecycle/reminder tables and is not safe for a complete MVP account.

1. The signed-in user types `DELETE` on Settings. `app.request_account_deletion()` records the first request time and a content-free audit event; repeated requests are idempotent.
2. In the Supabase SQL editor, confirm the pending owner and its Supabase Auth subject without copying the result into GitHub, Linear, chat, or local files:

   ```sql
   select app_user.id as owner_user_id, identity.subject as auth_user_id, app_user.deletion_requested_at
   from app_private.users as app_user
   join app_private.user_identities as identity on identity.owner_user_id = app_user.id
   where app_user.deletion_requested_at is not null
     and app_user.deleted_at is null
   order by app_user.deletion_requested_at;
   ```

   Stop if more than one active tenant is pending deletion. Resolve any accidental request before continuing, then re-run the query and confirm that exactly the intended disposable account remains. Use only non-identifying record counts in project logs; never copy account identities, session values, or cookies into them.

3. Delete that Auth user in Supabase Authentication first. This revokes the provider-backed account and its sessions. Never place a service-role key in Vercel or browser code.
4. In the SQL editor, replace the placeholder with the verified internal owner ID and run:

   ```sql
   select app_private.complete_account_deletion('00000000-0000-0000-0000-000000000000'::uuid);
   ```

5. Verify that every receipt count matches the expected tenant records, including benefits, welcome offers, annual/lifecycle evidence, reminders, and delivery history. Confirm that no row remains for the owner in any `app` or `app_private` table containing `owner_user_id`; never paste the owner ID or record content into project logs.

6. Revisit a protected route from every known session for the deleted account. Each must redirect to sign-in without a server error, and the deleted application tenant must not be recreated. Confirm separately that an unrelated signed-in account remains healthy.

The completion function is not exposed by PostgREST and is denied to `anon`, `authenticated`, and `service_role`. Its transaction-scoped owner marker permits only that operator-owned cascade to remove append-only tenant history; direct deletion and updates remain blocked. It retains only a one-way identity digest to stop a still-valid old token from recreating the deleted account and writes a content-free completion event. Supabase platform backup restore is the disaster-recovery path, not an account undelete feature. The logical restore drill passes, but a platform backup restoration remains a future reliability gate when backups are available; do not represent it as an account-undelete feature.
