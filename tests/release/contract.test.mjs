import { createServer } from "node:http";
import assert from "node:assert/strict";
import { test } from "node:test";
import { poolerHost, productionOrigin, qualifyRelease, repository, requireSuccessfulJobs, supabaseOrigin, vercelProject, vercelTeam } from "../../scripts/release/contract.mjs";
import { qualifyCodeql } from "../../scripts/release/qualification.mjs";
import { replayFiles } from "../../scripts/release/database.mjs";
import { checkBuildConfiguration, checkConfiguration, smokeWithGuidance } from "../../scripts/release/hosted.mjs";

const older = "1".repeat(40);
const current = "2".repeat(40);
const ci = {
  head_repository: { full_name: repository }, head_branch: "main", head_sha: current,
  id: 1, run_attempt: 2, event: "push", path: ".github/workflows/ci.yml", status: "completed", conclusion: "success",
};

test("only current, successful same-repository main CI qualifies", () => {
  assert.equal(qualifyRelease(repository, ci, current), current);
  for (const metadata of [
    { conclusion: "failure" }, { event: "pull_request" }, { head_sha: undefined },
    { head_repository: { full_name: "test-fork/card-benefits" } }, { head_sha: older },
    { head_branch: "topic" }, { run_attempt: undefined }, { id: 0 }, { path: ".github/workflows/other.yml" }, { status: "in_progress" },
  ]) assert.throws(() => qualifyRelease(repository, { ...ci, ...metadata }, current));
  assert.throws(() => qualifyRelease("test-fork/card-benefits", ci, current));
  assert.throws(() => qualifyRelease(repository, undefined, current));
});

test("all named CI jobs must match the run, attempt and revision and have completed successfully", () => {
  const names = ["Static, unit and build", "Database isolation and schema baseline", "Public and authenticated browser journeys"];
  const jobs = names.map((name) => ({
    name, run_id: ci.id, run_attempt: ci.run_attempt, head_sha: ci.head_sha,
    status: "completed", conclusion: "success",
  }));
  assert.doesNotThrow(() => requireSuccessfulJobs(ci, jobs));
  assert.throws(() => requireSuccessfulJobs(ci, undefined));
  assert.throws(() => requireSuccessfulJobs(ci, jobs.slice(1)));
  assert.throws(() => requireSuccessfulJobs(ci, [...jobs, jobs[0]]));
  for (const metadata of [
    { conclusion: "skipped" }, { conclusion: "failure" }, { head_sha: older },
    { run_id: 2 }, { run_attempt: 1 }, { status: "in_progress" },
  ]) assert.throws(() => requireSuccessfulJobs(ci, [{ ...jobs[0], ...metadata }, ...jobs.slice(1)]));
});

const workflow = { id: 55, path: ".github/workflows/codeql.yml", state: "active" };
const analysisRun = {
  ...ci, id: 77, workflow_id: workflow.id, run_number: 3,
  path: workflow.path, repository: { full_name: repository },
};
const analyze = {
  name: "Analyze", head_sha: current, run_id: analysisRun.id, run_attempt: analysisRun.run_attempt,
  status: "completed", conclusion: "success",
};
const priorRun = { ...analysisRun, id: 76, run_number: 2 };
const runPage = (...workflow_runs) => ({ total_count: workflow_runs.length, workflow_runs });
const jobPage = (...jobs) => ({ total_count: jobs.length, jobs });

function codeqlResponses({
  workflowMetadata = workflow,
  initial = runPage(priorRun, analysisRun),
  jobs = jobPage(analyze),
  latest = initial,
} = {}) {
  const endpoints = [
    ["workflows/codeql.yml", workflowMetadata],
    [`workflows/codeql.yml/runs?event=push&branch=main&head_sha=${current}&per_page=100`, initial],
    ["runs/77/attempts/2/jobs?per_page=100", jobs],
    [`workflows/codeql.yml/runs?event=push&branch=main&head_sha=${current}&per_page=100`, latest],
  ];
  return (endpoint) => {
    const [expected, response] = endpoints.shift();
    assert.equal(endpoint, expected);
    return response;
  };
}

test("CodeQL qualifies the latest successful canonical main push with exact-attempt Analyze", () => {
  assert.doesNotThrow(() => qualifyCodeql(current, codeqlResponses()));
});

test("the CodeQL gate rejects incomplete or untrusted workflow and main run metadata", () => {
  for (const metadata of [{ id: 0 }, { path: ci.path }, { state: "disabled_manually" }]) {
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ workflowMetadata: { ...workflow, ...metadata } })), /active canonical CodeQL workflow/);
  }
  for (const metadata of [
    { head_sha: older }, { head_branch: "topic" }, { event: "pull_request" }, { event: "schedule" },
    { head_repository: { full_name: "test-fork/card-benefits" } }, { repository: null },
    { run_attempt: null }, { workflow_id: ci.id }, { path: ci.path }, { run_number: null },
    { id: priorRun.id }, { run_number: priorRun.run_number },
  ]) {
    const initial = runPage(priorRun, { ...analysisRun, ...metadata });
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ initial })), /Wrong or ambiguous CodeQL/);
  }
  for (const initial of [null, { workflow_runs: [analysisRun] }, { ...runPage(analysisRun), total_count: 101 }]) {
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ initial })), /Incomplete CodeQL workflow_runs/);
  }
  for (const initial of [
    runPage(), runPage(priorRun, { ...analysisRun, status: "in_progress" }),
    runPage(priorRun, { ...analysisRun, conclusion: "failure" }), runPage({ ...analysisRun, conclusion: "skipped" }),
  ]) {
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ initial })), /rerun all jobs of the latest CI run/);
  }
});

test("the CodeQL gate rejects invalid Analyze evidence and stale attempts", () => {
  for (const metadata of [
    { name: "Other" }, { run_id: priorRun.id }, { run_attempt: 1 }, { head_sha: older },
    { status: "in_progress" }, { conclusion: "skipped" }, { conclusion: "failure" },
  ]) {
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ jobs: jobPage({ ...analyze, ...metadata }) })), /exactly one successful CodeQL job/);
  }
  for (const jobs of [jobPage(), jobPage(analyze, analyze)]) {
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ jobs })), /exactly one successful CodeQL job/);
  }
  for (const jobs of [null, { jobs: [analyze] }, { ...jobPage(analyze), total_count: 101 }, jobPage(...Array(100).fill(analyze))]) {
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ jobs })), /Incomplete CodeQL jobs/);
  }
  for (const run of [{ ...analysisRun, run_attempt: 3 }, { ...analysisRun, id: 78, run_number: 4 }]) {
    assert.throws(() => qualifyCodeql(current, codeqlResponses({ latest: runPage(run) })), /changed during qualification/);
  }
});

test("migration replay rejects missing, unknown, skipped and duplicate versions", () => {
  const first = "20261201000000";
  const last = "20261202000000";
  const files = [`${first}_first.sql`, `${last}_last.sql`];
  assert.deepEqual(replayFiles(files, [first]), [files[0]]);
  for (const versions of [[], [last], [first, first], [first, "20261203000000"]]) {
    assert.throws(() => replayFiles(files, versions));
  }
});

test("configuration checks target identities and reads only public provider and undecrypted scope metadata", async () => {
  const keys = ["APP_ENV", "APP_ORIGIN", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];
  const project = { id: vercelProject, accountId: vercelTeam, name: "card-benefits" };
  const hosted = {
    APP_ENV: "production", APP_ORIGIN: productionOrigin,
    SUPABASE_URL: supabaseOrigin, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
  };
  const envs = keys.map((key) => ({ key, target: ["production"] }));
  const check = (settings, variables = envs, identity = project) => checkConfiguration({
    token: "synthetic", publishableKey: hosted.SUPABASE_PUBLISHABLE_KEY,
    async transport(input, options) {
      const url = new URL(input);
      assert.equal(options.redirect, "manual");
      if (url.origin === supabaseOrigin) {
        assert.equal(url.pathname, "/auth/v1/settings");
        assert.deepEqual(options.headers, { apikey: hosted.SUPABASE_PUBLISHABLE_KEY });
        return Response.json(settings);
      }
      assert.equal(url.origin, "https://api.vercel.com");
      assert.equal(url.searchParams.get("teamId"), vercelTeam);
      if (url.pathname.endsWith("/env")) {
        assert.equal(url.searchParams.get("decrypt"), "false");
        return Response.json({ envs: variables });
      }
      return Response.json(identity);
    },
  });
  await check({ external: { google: true, email: false } });
  await assert.rejects(check({ external: { google: true, email: true } }), /only Google/);
  await assert.rejects(check({ external: { google: true } }, envs.slice(1)), /production-only/);
  await assert.rejects(check({ external: { google: true } }, envs, { ...project, id: "wrong" }), /identity/);
  for (const key of ["DATABASE_PASSWORD", "SUPABASE_DB_PASSWORD", "GOOGLE_CLIENT_SECRET"]) {
    await assert.rejects(check({ external: { google: true } }, [...envs, { key, target: ["production"] }]), /Unexpected variable/);
  }
  assert.doesNotThrow(() => checkBuildConfiguration(hosted));
  assert.throws(() => checkBuildConfiguration({ ...hosted, SUPABASE_URL: "https://elsewhere.invalid" }));
  assert.throws(() => poolerHost(""));
  assert.throws(() => poolerHost("aws-0-us-west-1.pooler.supabase.com"));
});

test("failed smoke preserves traffic until the owner restores the last verified app", async (t) => {
  let live = current;
  let healthy = false;
  let identity = { projectId: vercelProject };
  const notes = [];
  const server = createServer((request, response) => {
    if (request.url === "/v4/aliases/card-benefits-snowy.vercel.app") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({
        alias: "card-benefits-snowy.vercel.app", deploymentId: "dpl_fixture", projectId: vercelProject,
      }));
    } else if (request.url === "/v13/deployments/dpl_fixture") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({
        ...identity, target: "production", readyState: "READY",
        meta: { cardBenefitsCommit: live },
      }));
    } else if (request.url === "/privacy") {
      response.writeHead(healthy ? 200 : 500).end();
    } else if (request.url === "/cards") {
      response.writeHead(307, { location: `${productionOrigin}/sign-in` }).end();
    } else response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const verify = (sha) => smokeWithGuidance({
    sha, token: "synthetic",
    transport: (input, options) => fetch(`http://127.0.0.1:${server.address().port}${new URL(input).pathname}`, options),
  }, (note) => notes.push(note));
  await assert.rejects(verify(older), /expected Vercel deployment revision/);
  await assert.rejects(verify(current), /smoke check failed/);
  assert.equal(live, current);
  assert.match(notes.at(-1), /owner can restore.*Keep applied migrations in place/);
  live = older;
  healthy = true;
  identity = { project: { id: vercelProject } };
  await verify(older);
  identity = { projectId: vercelProject, project: { id: "wrong" } };
  await assert.rejects(verify(older), /expected Vercel deployment revision/);
  assert.equal(notes.length, 3);
});
