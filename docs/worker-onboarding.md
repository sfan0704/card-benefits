# Worker onboarding and access

Start with a CAR issue ID, `sfan0704/card-benefits` and authorized access to the Card Benefits Linear project. Read [AGENTS.md](../AGENTS.md) and the [target state](target-state.md). Use the [issue workflow](issue-workflow.md) for branch reuse, the Linear handoff record and review. Use the [remote development guide](remote-development.md) for validation profiles and the disposable review procedure.

## Prepare a worker

| Required capability | Prerequisite and check |
| --- | --- |
| Checkout and dependency install | Git, Node **24.24.0** from [`.nvmrc`](../.nvmrc), npm **11.21.3** from [`package.json`](../package.json) and access to packages in the committed lockfile. Check the versions in the current shell. |
| Disposable database and signed-in review | A reachable local Docker socket, Supabase CLI **2.117.0**, access to container images and usable loopback ports. Use `npm run workspace` to identify this checkout's project and ports. |
| Browser checks | Playwright **1.63.0** from the lockfile, its Chromium build and installed browser system libraries. The CI runner installs the system libraries. A host administrator provisions them where needed. |

In a clean checkout with no application dotenv files or inherited hosted configuration, run `npm run session:setup` to install locked dependencies with scripts disabled and get a capability report. On a full disposable worker, `npm run agent:setup` also installs the locked Chromium build and expects Docker and the pinned Supabase CLI to be available. Run `npm run doctor` when starting or resuming. Read each reported status because an unavailable tool can coexist with a zero exit code. Doctor checks the local environment and prints statuses without configuration values. Confirm connector permissions through the task operations below. See the [clean-start and resume walkthrough](reference/worker-clean-start.md) for a recorded example.

## Access by responsibility

| Access | Use and ownership |
| --- | --- |
| Local worker | Work in the authorized checkout. Use the synthetic fixtures, identities and disposable loopback services from the remote development guide. Package and container downloads use the worker's approved egress. Hosted app credentials are unnecessary. |
| Task-scoped Linear | Read the CAR issue, comments and relations. Use the session's scoped connector to record progress, evidence and authorized state changes on that issue. |
| Task-scoped GitHub | Use the scoped connector or authenticated Git/GitHub CLI for this repository. Reading source, PRs, checks, artifacts and commit deployment status needs read access. Writing needs only enough access to push the issue branch and prepare its PR. Keep connector authentication or a CLI credential in its approved store. |
| Operator | The owner holds provider and hosted credentials and authorizes merges, releases, hosted access and configuration changes. Follow the relevant [operations runbook](runbooks/private-beta-operations.md) when that work is authorized. Release and maintenance credentials belong to their approved provider settings or workflow environments. The owner controls activation according to the [release runbook](runbooks/release.md). |

Keep tokens, cookies and configuration values out of project files, Linear, PRs, chat and evidence. Use dedicated test identities and the [privacy contract](privacy-security-contract.md) for data and redaction. Task access to GitHub or Linear carries no hosted Supabase, Google OAuth, Vercel or financial-provider authority.

## Hand off a missing capability

Record the issue, branch and full source or head SHA, the check or operation attempted, its failure or unavailability, and the next step and owner in the [Linear handoff format](issue-workflow.md#review-or-handoff-record). Use an approved alternative within the same scope when available. For example, use repo-scoped GitHub access to inspect exact-head CI when a worker lacks Docker, or ask the primary conversation to route an unavailable task write to an authorized worker. If CI or artifacts are missing or belong to another revision, carry the check forward as unavailable. Review needs the evidence required by the remote development guide. Leave hosted actions with the operator.
