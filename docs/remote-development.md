# Remote development

Start with a clean checkout or a separate worktree, a CAR issue ID and scoped GitHub and Linear access. Read [AGENTS.md](../AGENTS.md), the [target state](target-state.md) and the [issue workflow](issue-workflow.md). Record the source commit, inspect the existing branch and preserve any unrelated changes before setting up.

## Current setup

Use Node 24 (`nvm use` with the committed `.nvmrc` if nvm is available), check `node --version` and `npm --version`, then run `npm ci --ignore-scripts` as CI does. npm 11 is the target version family. Run checks from the repository root without hosted credentials or inherited hosted configuration. Do not read or source `.env.local`. If a checkout has existing local environment files, use a clean worktree.

| Current check | Command and prerequisites |
| --- | --- |
| Catalog, types, unit and build | Run `npm run catalog:validate`, `npm run typecheck`, `npm test` and `npm run build`. `npm run test:domain` is available for a fast domain-only check. |
| Database isolation | Run `npm run test:database` with `psql` and `DATABASE_URL` set explicitly to a fresh, disposable local PostgreSQL database. The script uses an inherited URL as-is, with no hosted-target guard, and applies bootstrap SQL, migrations and synthetic seed data. Clear inherited database configuration and explicitly verify the disposable target before running it. With no URL it uses macOS-style `/private/tmp` and requires local PostgreSQL tools. CI uses PostgreSQL 16. |
| Synthetic MVP browser | Run `npm run test:e2e` with Google Chrome available and port 3100 free on loopback. Playwright starts `npm run dev:local` and exercises desktop and mobile with synthetic auth. Set `CI=true` for an isolated run to avoid reusing an existing server. |
| Authenticated full stack | Use Docker, Supabase CLI 2.117.0, Google Chrome and free local ports. Follow the environment setup in the [CI job](../.github/workflows/ci.yml): start the local Supabase stack, use its local endpoint and development publishable key without printing the environment, and run `npm run test:e2e:full-stack` with the workflow's disposable settings and loopback app port 3101. The current journey uses desktop Chrome. Stop the stack you started when finished. |

For manual synthetic exploration, run `npm run dev:local -- --hostname 127.0.0.1` in a clean checkout with a free port. Vercel previews are build-only for this workflow. Verify that the database and browser endpoints are local before running commands that change test state. Current browser and Supabase settings use fixed ports or project IDs. Serialize runs on a shared Docker host or use separate disposable workers to avoid reusing another checkout's stack. Keep local auth and data endpoints on loopback.

## Validation and handoff

Run relevant checks on the final head and link all four current CI jobs for that PR revision when available. Record each check as **passed**, **failed**, **blocked** by a failed prerequisite, or **unavailable** in the current environment. An inapplicable manual check requires a reason. Use linked CI results for the same head where CI can supply missing local evidence. Investigate failures and rerun affected checks after a change.

For a UI change, inspect synthetic authenticated evidence at phone and desktop widths and record the revision, flow, any browser errors, and evidence link. The desktop full-stack test alone does not establish mobile full-stack behavior. Review on a clean checkout of the exact head against disposable local state while the dedicated review command is pending. Screen captures and exported reports must contain only approved synthetic data and must omit tokens, session cookies, raw payloads and real user information. For a docs-only change, carry out the relevant documentation verification and record why UI evidence is inapplicable.

## Planned tooling

[CAR-151](https://linear.app/shihhao-fan/issue/CAR-151) tracks `npm run session:setup`, `npm run agent:setup`, `npm run doctor`, `npm run workspace`, `npm run validate` and the `review:*` commands. These commands are pending. The planned validate profiles are static, unit, build, database and browser. The planned iterate profile is for development only. The planned review runs the exact clean commit, exercises two synthetic identities, rejects hosted configuration, captures sanitized phone and desktop evidence and tears down its isolated stack.

Workers may read, edit, run isolated tests, push the issue branch and prepare its PR within the authorized issue. Record precise blockers without collecting credentials or weakening gates. Hosted configuration, infrastructure provisioning, production writes and merge or release require owner authorization. The [operations runbook](runbooks/private-beta-operations.md) applies to authorized operational work.
