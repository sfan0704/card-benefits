<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Contributing to Card Benefits

These instructions apply to people, Codex, Claude and other coding agents. Start with the [canonical target state](docs/target-state.md), [remote development guide](docs/remote-development.md) and [Linear issue workflow](docs/issue-workflow.md).

## Decision ownership

- Linear is the authority for planned work, decisions and progress. GitHub source, checks and release evidence show what has been implemented and verified.
- Begin implementation only after the owner requests it. The primary Card Benefits ChatGPT conversation owns product decisions, technical design, prioritization and review. In that conversation, route authorized implementation to a separate GPT-6.2 Sol (`gpt-6.2-sol`) subthread and pause there if Sol is unavailable. The delegated worker implements the assigned scope and reports back to the primary conversation.
- Keep product and technical design distinct. Keep the relevant contract and runbook accurate in the PR that changes behavior. Date target-state changes and record them in the [change history](docs/target-state-changelog.md).
- Favor personal utility, deterministic results, minimal dependencies and low operating costs. Preserve unrelated work and use one Linear branch and one focused PR per issue.

## Architecture and privacy

- Keep benefit decisions in `src/domain`: pure TypeScript functions with explicit inputs for time, currency and evidence or source provenance as applicable. Domain code depends only on domain code and language primitives. Keep it independent of frameworks, config, I/O and the system clock. Preserve the difference between Unknown and zero, and surface missing, stale or conflicting evidence explicitly.
- Keep authentication, Supabase and any approved financial provider or delivery integration in `src/server`. Parse and allowlist external data at the server boundary before handing domain inputs across it. Construct infrastructure dependencies at the server entry point or composition boundary and pass collaborators in so tests can substitute fakes. Adapters must stay independent of presentation and route code.
- App Router pages, route handlers and server actions compose the domain and server layers. Browser code uses the app's public interfaces and serializable data. Keep server adapters, provider SDKs, privileged configuration and session or provider tokens out of client imports and bundles.
- The [privacy contract](docs/privacy-security-contract.md) governs collection, retention and logging. Keep connector discovery disabled until its approval gates pass. Scope data to the authenticated owner in server code and enforce the database boundary with RLS. The application uses no service-role key.
- Use synthetic identities, fixed clocks, explicit amounts and deterministic fixtures. Isolate test state. Tests and CI use synthetic adapters where needed and never call a financial provider, real OAuth endpoint or real notification recipient. Logs and review material must contain no real financial or customer data, credentials, tokens or raw payloads.

## Commands and review

Use the versions pinned in `.nvmrc` and `package.json` with the committed lockfile. Start with `npm run session:setup` or `npm run agent:setup` on a complete disposable worker. Use `npm run doctor` for available checks and `npm run workspace` for isolated ports. Run `npm run validate` for the five required profiles. `npm run validate -- iterate` is for local feedback. Use the `review:*` commands for the signed-in exact-revision review. See [prerequisites and evidence](docs/remote-development.md).

Open a PR titled `type: summary (CAR-###)` with commit-specific verification and evidence per criterion. Human review, an authorized squash merge and post-merge acceptance follow the [issue workflow](docs/issue-workflow.md).
