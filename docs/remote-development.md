# Remote development

Start with a clean checkout or a separate worktree, a CAR issue ID and scoped GitHub and Linear access. Read [AGENTS.md](../AGENTS.md), the [target state](target-state.md) and the [issue workflow](issue-workflow.md). Record the source commit and preserve any unrelated changes.

See [worker onboarding and access](worker-onboarding.md) for scoped permissions and handoff when a capability is missing.

## Setup

Use the exact Node version in `.nvmrc` and npm version in `package.json`. A full worker also needs a local Docker daemon, Supabase CLI 2.117.0 and the locked Playwright Chromium build. Linux browser system dependencies must already be installed, or be provisioned by an authorized administrator. CI installs them with the pinned Playwright CLI.

| Command | Purpose |
| --- | --- |
| `npm run session:setup` | Checks Node and npm, installs the lockfile with scripts disabled and reports which checks are available. |
| `npm run agent:setup` | Adds pinned Chromium on a disposable worker with the local Docker daemon and pinned Supabase CLI already available. Installs time out and do not change host packages. |
| `npm run doctor` | Reports required tools and checkout safety without printing configuration values or starting services. |
| `npm run workspace` | Prints the disposable project name and loopback ports assigned to this checkout. |

Use a checkout with no application `.env` files or inherited hosted configuration. Keep test ports on loopback. The workspace derives a unique Docker project ID and a stable port range from the checkout's absolute path. A conflicting port or existing stack causes startup to fail. Review uses the existing explicit local integration mode for Auth. Release and preview configuration stays separate.

## Validation

`npm run validate` runs every required profile. Select specific profiles with `npm run validate -- static unit build`. `npm run validate -- iterate` runs lint, strict types and unit tests for fast feedback. Full review requires all five profiles and the review evidence workflow on the same SHA.

| Profile | Required results |
| --- | --- |
| Static | Syntax and import boundaries, unused and undeclared direct dependencies, production dependency audit, strict types, catalog, diff whitespace and credential patterns, and immutable, append-only migrations compared with the base. Fetch `origin/main` locally. CI supplies the exact PR base or the previous main SHA. |
| Unit | Existing Node suites with global line, branch and function floors. Unit-tested TypeScript modules also have an 85% per-file line floor. The explicit list of existing gaps shrinks as those modules gain tests. The review workflow separately exercises tooling safety regressions. |
| Build | Production Next.js build without hosted configuration and a gzip budget on emitted browser JavaScript. |
| Database | Fresh Supabase migration replay, schema-only application baseline, existing owner/RLS and operator regression tests with synthetic seed data. |
| Browser | Existing public desktop and mobile coverage, authenticated server actions, RLS and sign-out with separate desktop and phone sessions, and WCAG A/AA checks for serious and critical violations. |

A failed, blocked or unavailable required check exits nonzero. Document the distinction in the PR. A constrained worker may use linked GitHub Actions results and artifacts for the exact same commit. CI runs these same profiles on pull requests and pushes to main with read-only repository access.

## Exact-revision review

1. Start with a clean checkout. Set `EXPECTED_COMMIT` to the full PR head SHA if reviewing a specific revision, then run `npm run review:start`.
2. Run `npm run review:status` to verify the loopback app serves the checkout's revision. The review start builds routes with Next.js development mode because the existing synthetic Supabase sign-in is disabled in production. The build profile verifies production compilation separately.
3. Run `npm run review:evidence` once against the freshly started stack. It signs in as synthetic Alex and Blake in separate contexts, checks access isolation at desktop and phone sizes, and creates screenshots and a summary in `.workspace/evidence/`. Start a fresh review before every capture because the journey changes its synthetic data.
4. Run `npm run review:stop` after the session, including on failure. The command is safe to repeat. CI runs it on every outcome and verifies removal of the checkout's disposable containers and review state.

The review workflow rejects hosted configuration and wrong-SHA evidence. It retains screenshots and summaries for 14 days and sanitized failure summaries for 7 days. It does not upload browser traces, cookies, storage state, database rows, server logs or raw error reports. Browser actions use synthetic identities and the local Supabase API. OAuth and financial providers are excluded from test traffic.

Workers may read, edit, run isolated tests, push the issue branch and prepare its PR within the authorized issue. Record precise blockers without collecting credentials or weakening gates. Hosted configuration, infrastructure provisioning, production writes and merge or release require owner authorization. The [operations runbook](runbooks/private-beta-operations.md) applies to authorized operating work.
