# Reviewed catalog publication runbook

This runbook turns one evidence-reviewed JSON package into an immutable Supabase migration. It does not fetch issuer pages or publish automatically.

## Safety boundary

- Use public issuer-controlled evidence only. Do not use a signed-in issuer page, user screenshot, provider payload, or personal card data.
- Store source metadata, a SHA-256 content fingerprint, a section locator, and a concise paraphrase. Do not store downloaded page contents.
- Complete an evidence pass and a model pass before setting `review.status` to `approved`.
- Never edit an already published package or generated migration. Corrections require a new version and package.
- Never infer a missing amount, cadence, enrollment rule, effective date, or product cohort.

## Package contract

Catalog packages use `schemaVersion: 2` and live under `catalog/products/`. An approved production package must include:

- issuer identity and an allowlist of issuer-controlled source domains;
- immutable product and benefit versions;
- at least one field-level citation for the product and every benefit;
- an approval date and named reviewer;
- a future re-verification date, publisher actor, and change summary;
- no synthetic source and no source host outside the issuer allowlist.

Draft packages use `null` review and publication metadata. Draft and synthetic packages validate, but the compiler refuses to publish them.

## Review and compile

1. Validate the complete repository:

   ```sh
   npm run catalog:validate
   ```

2. Compile the approved package into the next ordered migration:

   ```sh
   npm run catalog:compile -- catalog/products/<issuer>/<package>.json \
     > supabase/migrations/<timestamp>_<description>.sql
   ```

3. Do not hand-edit the generated SQL. Review the package and generated migration together. Confirm the migration header hash matches `catalog:validate`.

4. Run the complete gates:

   ```sh
   npm test
   npm run typecheck
   npm run build
   npm run test:database
   ```

5. In the pull request, record the evidence sources, effective boundary, freshness deadline, expected user-visible benefit periods, and explicit omissions.

## Compiler guarantees

The compiler:

- derives stable RFC-compatible UUIDs from catalog identities;
- escapes SQL text and rejects unsafe control characters;
- inserts the package, sources, identities, immutable versions, citations, benefit links, completeness check, and publication event in one transaction;
- sorts sources, benefits, and citations for deterministic output;
- treats an exact replay as a no-op;
- aborts if an existing package key, source, identity, version, citation, link, or event differs from the reviewed package;
- calls `catalog.assert_package_complete` before recording publication.

## Production promotion

Catalog migrations follow the same database-first release gate as schema changes. Merge and verify the migration before merging application behavior that depends on its rows. A failed import rolls back atomically. A bad published assertion is corrected by a new immutable package/version, never by deleting or editing history.
