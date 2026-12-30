export const repository = "sfan0704/card-benefits";
export const projectRef = "atgnooivdbdrihxwfelf";
export const supabaseOrigin = `https://${projectRef}.supabase.co`;
export const productionOrigin = "https://card-benefits-snowy.vercel.app";
export const vercelProject = "prj_hCer8DRhpWJ7LKK1kJpjNd7ww2Ca";
export const vercelTeam = "team_h0Yl4tlqpwkycY1Wl2ZppyOo";
export const schemas = ["app", "app_private", "audit", "catalog"];
const ciJobs = [
  "Static, unit and build",
  "Database isolation and schema baseline",
  "Public and authenticated browser journeys",
];
export const codeqlPath = ".github/workflows/codeql.yml";
const positiveInteger = (number) => Number.isSafeInteger(number) && number > 0;
const revision = /^[a-f0-9]{40}$/;

export function qualifyRelease(repositoryName, run, main) {
  if (repositoryName !== repository ||
      run?.head_repository?.full_name !== repository ||
      run?.event !== "push" || run.head_branch !== "main" ||
      run.path !== ".github/workflows/ci.yml" ||
      run.status !== "completed" || run.conclusion !== "success" ||
      !positiveInteger(run.id) || !positiveInteger(run.run_attempt) ||
      typeof run.head_sha !== "string" || !revision.test(run.head_sha)) {
    throw new Error("Release requires metadata for successful Card Benefits CI on a push to main");
  }
  assertCurrent(run.head_sha, main);
  return run.head_sha;
}

export function requireSuccessfulJobs(run, jobs) {
  requireJobs(run, jobs, ciJobs, "CI");
}

function requireJobs(run, jobs, names, workflow) {
  if (!Array.isArray(jobs)) throw new Error(`${workflow} job metadata is missing`);
  for (const name of names) {
    const matches = jobs.filter((job) => job?.name === name);
    const [job] = matches;
    if (matches.length !== 1 || job.run_id !== run.id || job.run_attempt !== run.run_attempt ||
        job.head_sha !== run.head_sha || job.status !== "completed" || job.conclusion !== "success") {
      throw new Error(`Expected exactly one successful ${workflow} job for this revision and attempt: ${name}`);
    }
  }
}

// These queries should return only a handful of records. Refuse to qualify
// from a partial response or a result at the API's requested page limit.
export function completeCodeqlRecords(response, key) {
  const records = response?.[key];
  if (!Array.isArray(records) || response.total_count !== records.length || records.length >= 100) {
    throw new Error(`Incomplete CodeQL ${key} metadata`);
  }
  return records;
}

export function latestCodeqlRun(sha, workflow, response) {
  if (workflow?.path !== codeqlPath || workflow.state !== "active" || !positiveInteger(workflow.id)) {
    throw new Error("Expected the active canonical CodeQL workflow");
  }
  const runs = completeCodeqlRecords(response, "workflow_runs");
  const ids = new Set();
  const numbers = new Set();
  for (const run of runs) {
    if (run?.workflow_id !== workflow.id || run.path !== codeqlPath || run.event !== "push" ||
        run.repository?.full_name !== repository || run.head_repository?.full_name !== repository ||
        run.head_branch !== "main" || run.head_sha !== sha || !positiveInteger(run.id) ||
        !positiveInteger(run.run_number) || !positiveInteger(run.run_attempt) ||
        ids.has(run.id) || numbers.has(run.run_number)) {
      throw new Error("Wrong or ambiguous CodeQL run metadata for this main revision");
    }
    ids.add(run.id);
    numbers.add(run.run_number);
  }
  const [latest] = runs.toSorted((left, right) => right.run_number - left.run_number);
  if (latest?.status !== "completed" || latest.conclusion !== "success") {
    throw new Error("Latest CodeQL main push run for this revision must complete successfully");
  }
  return latest;
}

export function requireCodeqlAnalysis(run, response) {
  requireJobs(run, completeCodeqlRecords(response, "jobs"), ["Analyze"], "CodeQL");
}

export function assertCurrent(sha, main) {
  if (typeof sha !== "string" || !revision.test(sha) || sha !== main) {
    throw new Error("Release SHA must match the current main head");
  }
}

export function poolerHost(host) {
  if (!/^aws-[01]-us-east-1\.pooler\.supabase\.com$/.test(host ?? "")) {
    throw new Error("Expected the confirmed US East Supabase session pooler host");
  }
  return host;
}

export function releaseTag(sha) {
  if (typeof sha !== "string" || !revision.test(sha)) throw new Error("Invalid release SHA");
  return `release-${sha}`;
}

export function rollbackGuidance(sha) {
  return `Smoke verification failed for ${sha}. Freeze promotion and identify the last verified, schema-compatible Vercel deployment. The owner can restore that deployment or choose a forward fix. Keep applied migrations in place. Follow the [release rollback runbook](https://github.com/${repository}/blob/${sha}/docs/runbooks/release.md#rollback).\n`;
}
