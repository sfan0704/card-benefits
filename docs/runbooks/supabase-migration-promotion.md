# Supabase migration promotion

- Linear: [CAR-28](https://linear.app/card-benefits/issue/CAR-28/establish-tracked-supabase-migration-promotion-before-enabling-my)
- Scope: one-time hosted migration-history reconciliation and the repeatable database-first release path
- Hosted projects and current evidence: [infrastructure and access reference](../reference/infrastructure-inventory.md)

This runbook changes schema only through committed migrations. Never copy a database password, access token, connection string, user identifier, or SQL result containing user data into GitHub, Linear, chat, logs, or shell history.

Use disposable checks by default while hosted Development readiness is open. Hosted recovery, verification and migration promotion require approval for the relevant operation. [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146) owns readiness and [CAR-153](https://linear.app/shihhao-fan/issue/CAR-153) owns the cutover decision. A Supabase check on `main` alone establishes integration activity. Verify actual automatic promotion settings before choosing the production path.

## Invariants

1. Use the Supabase GitHub App with access limited to `sfan0704/card-benefits`.
2. Keep `supabase/` at the repository root, so the integration working directory is `.`.
3. The CAR-28 integration setup targeted `main` for production. Verify the effective **Deploy to production** setting in an approved check. Coordinate any change through CAR-153 so exactly one path owns production promotion.
4. Keep automatic paid preview branches disabled under the approved beta plan.
5. Never run `db reset --linked`, `db push --include-seed`, or a seed command against a hosted project.
6. Promote additive database changes before application code that depends on them. A schema migration must remain compatible with the currently deployed application.
7. Stop on any unexpected migration version, missing baseline object, failed dry run, destructive statement, or cross-user isolation failure.

The committed `supabase/config.toml` disables automatic seeding and exposes only `app` and `catalog` through the local Data API configuration. Verify that the hosted PostgREST override exposes only `app, catalog` and keeps `app_private`, `connector_private`, and `audit` private.

## One-time history reconciliation

The first three migrations were applied manually before tracked promotion existed. Use these steps only where an approved check establishes a need for baseline reconciliation. Perform them separately for development, then production. Do not assume that the two projects have identical history.

1. Start only after an approved recovery, if needed, and after project, database and API health are verified.
2. Use Supabase CLI `2.114.0` or a reviewed later version. Authenticate interactively; do not pass an access token on the command line.
3. Link only the intended project and verify its displayed name and project reference before continuing.
4. Run `supabase/tests/preflight/hosted_migration_state.sql` through a read-only database session or the SQL editor. It reads only system metadata and must report the schema fingerprints for `20260803000100` through `20260803000300` as present.
5. Run `supabase migration list`. Compare local and remote versions. Stop if the remote lists an unknown version or if a version is tracked while its schema fingerprint is absent.
6. Only when a baseline fingerprint is present but its exact version is missing from history, run the official repair command for that version:

   ```sh
   supabase migration repair 20260803000100 --status applied
   supabase migration repair 20260803000200 --status applied
   supabase migration repair 20260803000300 --status applied
   ```

   `migration repair` changes tracking metadata only. It does not apply SQL, so never use it to conceal a missing schema change.
7. Run `supabase migration list` again. The first three local and remote versions must align exactly.
8. Run `supabase db push --dry-run`. Record only the ordered migration version list; do not copy connection information.

## Development-first validation

Replay and test the exact revision on disposable Supabase. Use the hosted steps below only on an approved, healthy development project.

1. From the exact commit under review, dry-run the development push. Confirm that it contains only the expected pending migrations in lexical order.
2. Run `supabase db push` once. Do not retry blindly after a partial failure; inspect migration history and the database error first.
3. Reload PostgREST configuration and schema caches:

   ```sql
   alter role authenticator set pgrst.db_schemas = 'app, catalog';
   notify pgrst, 'reload config';
   notify pgrst, 'reload schema';
   ```

4. Re-run the read-only preflight. Every promoted version must report `schema_present = true`.
5. With two consenting synthetic accounts, verify owner-only list, direct read, add, export, and delete behavior. Use synthetic issuer and product names only. Never use a real card number, statement, balance, login, or transaction.
6. Remove all synthetic hosted validation records and record only pass/fail results in CAR-28.

## Production promotion

1. Confirm development validation passed against the same commit and that all GitHub checks are green.
2. Repeat the history preflight, migration list, and dry run against the production project. Stop if the result differs unexpectedly from development.
3. Apply the additive migrations before merging application code that requires their functions or columns.
4. Reload PostgREST configuration and schema caches, then re-run the metadata-only preflight.
5. Use the disposable environment for smoke checks that write tracker data. If a separately authorized production promotion requires the historical synthetic write smoke, use one unmistakably synthetic manual card in an approved test account, verify the expected behavior, then remove it immediately. Keep participant portfolios out of the exercise.
6. Merge the dependent application PR only after database validation passes. Follow the [beta deployment gate](private-beta-operations.md#deployment-gate) and keep routine signed-in production smoke read-only.

## Failure handling

- A failed migration stays failed. Do not edit an already-applied migration or mark it applied to make the error disappear.
- Prefer a new forward-fix migration. Roll back only when a separately reviewed reverse migration is known to preserve existing data.
- If the application deploys ahead of its database dependency, leave the feature fail-closed and stop the rollout; do not weaken authorization or fall back to shared sample data in hosted environments.
- Never restore production from a development project or run the account-deletion restore drill against production.
