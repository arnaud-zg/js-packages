import type {
  CallerNeeds,
  CiPipelinePort,
  Deploy,
  MinutesBlocked,
  PipelineRun,
  ServiceAdapter,
  Shell,
  StepState,
} from "shiplane/plugin";
import { z } from "shiplane/plugin";

import { actionsMinutes, billedMinutes } from "./actions-pricing";
import { GH_REQUIREMENT, ghCli, GhError } from "./gh-cli";

const RunsSchema = z.array(
  z.object({ displayTitle: z.string(), status: z.string(), conclusion: z.string().nullish() }),
);
const UsageSchema = z.object({
  usageItems: z.array(
    z.object({
      sku: z.string(),
      unitType: z.string(),
      grossAmount: z.number(),
      repositoryName: z.string().optional(),
    }),
  ),
});
const RepositoriesSchema = z.array(z.object({ name: z.string() }));
const OwnerSchema = z.object({ login: z.string(), type: z.string() });
const JobsSchema = z.array(
  z.object({ startedAt: z.string().nullable(), completedAt: z.string().nullable() }),
);

const StatusSchema = { status: z.string(), conclusion: z.string().nullish() };

/** One run as `gh run view --json status,conclusion,jobs,updatedAt` gives it. */
const RunViewSchema = z.object({
  ...StatusSchema,
  updatedAt: z.string().optional(),
  jobs: z
    .array(
      z.object({
        name: z.string(),
        ...StatusSchema,
        steps: z.array(z.object({ name: z.string(), ...StatusSchema })).default([]),
      }),
    )
    .default([]),
});

/** Where a job or step is, from gh's status and conclusion. */
const stepState = ({
  status,
  conclusion,
}: {
  status: string;
  conclusion?: string | null;
}): StepState => {
  if (status === "in_progress") return "running";
  if (status !== "completed") return "waiting";
  if (conclusion === "success") return "succeeded";
  return conclusion === "skipped" || conclusion === "neutral" ? "skipped" : "failed";
};

const StartedSchema = z.array(
  z.object({
    databaseId: z.number(),
    displayTitle: z.string(),
    createdAt: z.string(),
    url: z.string(),
  }),
);

/** The time GitHub stamps on each line of a job's log. */
const LOG_TIME = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z /;

/** How far GitHub's clock may be behind this machine's when it stamps a run it just started. */
const CLOCK_SKEW_MS = 60_000;

const RefSchema = z.object({ object: z.object({ sha: z.string(), type: z.string() }) });
const CommitSchema = z.object({ sha: z.string() });

/** A test version, `<version>-<branch>.<short sha>`, ends on the commit it was built from. */
const TEST_VERSION = /^\d+\.\d+\.\d+-[0-9a-z-]+\.g?([0-9a-f]{7,40})$/;

const isMissing = (error: unknown) =>
  error instanceof Error && /HTTP 404|HTTP 422|Not Found|No commit found/.test(error.message);

/** Where shiplane's own workflow and its release tags live. */
const SHIPLANE_REPO = "arnaud-zg/js-packages";

const NPMJS = "https://registry.npmjs.org";

const AttestationsSchema = z.object({
  attestations: z.array(
    z.object({
      predicateType: z.string(),
      bundle: z.object({ dsseEnvelope: z.object({ payload: z.string() }) }),
    }),
  ),
});
const ProvenanceSchema = z.object({
  predicate: z.object({
    buildDefinition: z.object({
      externalParameters: z.object({ workflow: z.object({ repository: z.string() }) }),
      resolvedDependencies: z
        .array(z.object({ digest: z.object({ gitCommit: z.string().regex(/^[0-9a-f]{40}$/) }) }))
        .min(1),
    }),
  }),
});

/** The commit npm provenance says shiplane `version` was built from in its own repository; null when npm cannot say. */
const provenanceCommit = async (shell: Shell, version: string) => {
  const registry = (shell.env("npm_config_registry") ?? NPMJS).replace(/\/$/, "");
  try {
    const answer = await fetch(`${registry}/-/npm/v1/attestations/shiplane@${version}`);
    if (!answer.ok) return null;
    const { attestations } = AttestationsSchema.parse(await answer.json());
    const slsa = attestations.find(({ predicateType }) =>
      predicateType.startsWith("https://slsa.dev/provenance/"),
    );
    if (!slsa) return null;
    const payload = Buffer.from(slsa.bundle.dsseEnvelope.payload, "base64").toString("utf8");
    const { buildDefinition } = ProvenanceSchema.parse(JSON.parse(payload)).predicate;
    const built = buildDefinition.externalParameters.workflow.repository;
    return built === `https://github.com/${SHIPLANE_REPO}`
      ? (buildDefinition.resolvedDependencies[0]?.digest.gitCommit ?? null)
      : null;
  } catch {
    return null;
  }
};

/** What shiplane's workflow may do: comment on PRs and issues only with release comments. */
const permissionsOf = ({ features, permissions = {} }: CallerNeeds) => {
  const allowed = {
    contents: "read",
    deployments: "write",
    actions: "read",
    ...(features.includes("release-comments") ? { issues: "write", "pull-requests": "write" } : {}),
    ...permissions,
  };
  return ["permissions:", ...Object.entries(allowed).map(([name, level]) => `  ${name}: ${level}`)];
};

/** The job: its GitHub Environment and permissions, and one step that ships, given secrets by name. */
const shipJob = (pin: string, needs: CallerNeeds) => [
  "    name: Ship to ${{ inputs.destination }}",
  "    runs-on: ubuntu-26.04",
  "    # For its secrets and branch rules: shiplane records each deploy, so GitHub records none.",
  "    environment:",
  "      name: ${{ inputs.destination }}",
  "      deployment: false",
  "    concurrency:",
  "      group: ship-${{ inputs.destination }}",
  "      cancel-in-progress: false",
  ...(needs.variables
    ? ["    env:", ...needs.variables.map((name) => `      ${name}: \${{ vars.${name} }}`)]
    : []),
  "    steps:",
  "      - name: Download the repository at ${{ inputs.ref || github.ref_name }}",
  "        uses: actions/checkout@v5",
  "        with:",
  "          ref: ${{ inputs.ref }}",
  "          fetch-depth: 0",
  "      - name: ${{ inputs.dry-run && 'Only show what would ship' || 'Check, then ship' }} to ${{ inputs.destination }}",
  `        uses: ${SHIPLANE_REPO}/packages/shiplane/.github/actions/ship@${pin}`,
  "        with:",
  "          units: ${{ inputs.units }}",
  "          destination: ${{ inputs.destination }}",
  "          only: ${{ inputs.only }}",
  "          dry-run: ${{ inputs.dry-run }}",
  ...needs.secrets.map((name) => `          ${name}: \${{ secrets.${name} }}`),
];

/** The workflow a repository ships from: a manual run using shiplane, pinned to a commit. */
const callerContent = (sha: string, version: string, needs: CallerNeeds) => {
  const { destinations } = needs;
  const pin = `${sha} # shiplane@${version}`;
  return [
    "# Ships with shiplane: `pnpm shiplane --via ci`, or Run workflow here.",
    "# Written by `shiplane setup`; `shiplane doctor` keeps the pin current.",
    "name: Ship",
    "run-name: Ship to ${{ inputs.destination }}${{ inputs.dry-run && ' (dry run)' || '' }}",
    "",
    "on:",
    "  workflow_dispatch:",
    "    inputs:",
    "      units:",
    '        description: "Units to ship, space separated (empty: every unit not there yet)"',
    "        type: string",
    '        default: ""',
    "      destination:",
    '        description: "Where to ship the ref this runs on: <provider>/<step>, or <provider>/try for a branch"',
    "        type: choice",
    `        options: [${destinations.join(", ")}]`,
    `        default: ${destinations[0]}`,
    "      ref:",
    '        description: "Leave empty: shiplane fills in the tag to ship. By hand, only to ship an older tag again"',
    "        type: string",
    '        default: ""',
    "      only:",
    '        description: "Release the units named alone, without what is linked to them"',
    "        type: boolean",
    "        default: false",
    "      dry-run:",
    '        description: "Show what would ship, ship nothing"',
    "        type: boolean",
    "        default: false",
    "",
    ...permissionsOf(needs),
    "",
    "jobs:",
    "  ship:",
    ...shipJob(pin, needs),
    "",
  ].join("\n");
};

/** A caller that hands shiplane's workflow the tag to check out, so it can run from main. */
const PASSES_REF = /^[ \t]+ref:[ \t]*\$\{\{[^}]*\binputs\.ref\b[^}]*\}\}/m;

/** Whether one of the workflow's choice inputs lists the environment, inline or one per line. */
const offers = (content: string, environment: string) => {
  const inline = [...content.matchAll(/options:[ \t]*\[([^\]]*)\]/g)].flatMap(([, list = ""]) =>
    list.split(","),
  );
  const listed = [...content.matchAll(/^[ \t]*-[ \t]+(\S+)[ \t]*$/gm)].map(([, item = ""]) => item);
  return [...inline, ...listed].some(
    (item) => item.trim().replace(/^["']|["']$/g, "") === environment,
  );
};

/** gh names the scope a call lacks, and the command that grants it. */
const SCOPE_HINT = /needs the "([^"]+)" scope\.[^\n]*?run:\s+(gh auth refresh [^\n]+)/;

/** GitHub answers a billing page one may not read as forbidden, or as missing. */
const REFUSED = /HTTP 40[34]/;

/** What a refused billing call is missing: a scope gh can grant, or a right the owner gives. */
const blockedBy = (
  error: unknown,
  { login, type }: z.infer<typeof OwnerSchema>,
): MinutesBlocked | null => {
  if (!(error instanceof GhError) || !REFUSED.test(error.stderr)) return null;
  const url =
    type === "User"
      ? "https://github.com/settings/billing"
      : `https://github.com/organizations/${login}/settings/billing`;
  const [, scope, fix] = SCOPE_HINT.exec(error.stderr) ?? [];
  return scope && fix
    ? { reason: `gh needs the "${scope}" scope to read them.`, url, fix: fix.trim() }
    : { reason: `GitHub does not let this account read the billing of ${login}.`, url };
};

type Run = z.infer<typeof RunsSchema>[number];

/** A workflow run as a deploy record: still going, succeeded, or anything else. */
const runState = ({ status, conclusion }: Pick<Run, "status" | "conclusion">): Deploy["state"] => {
  if (status !== "completed") return "running";
  return conclusion === "success" ? "done" : "none";
};

/** Workflow runs, dispatches and the Actions minutes budget through the gh CLI. */
const githubActions = (root: string, shell: Shell, shipWorkflow: string): CiPipelinePort => {
  const { must, json } = ghCli({ root, shell });
  const runs = async (workflow: string): Promise<Deploy[]> => {
    // A workflow not on the default branch yet has no runs, which gh reports as an error.
    const listed = await json([
      "run",
      "list",
      "--workflow",
      workflow,
      "--limit",
      "100",
      "--json",
      "displayTitle,status,conclusion",
    ]).catch(() => []);
    return RunsSchema.parse(listed).map((run) => ({
      title: run.displayTitle,
      state: runState(run),
    }));
  };

  /** The default branch, when its caller passes `ref` and it is not `ref` itself; else null. */
  const fromMain = async (workflow: string, ref: string) => {
    try {
      const main = (
        await must(["repo", "view", "--json", "defaultBranchRef", "--jq", ".defaultBranchRef.name"])
      ).trim();
      if (!main || main === ref) return null;
      const caller = await must([
        "api",
        `repos/{owner}/{repo}/contents/.github/workflows/${workflow}?ref=${encodeURIComponent(main)}`,
        "-H",
        "Accept: application/vnd.github.raw",
      ]);
      return PASSES_REF.test(caller) ? main : null;
    } catch {
      return null;
    }
  };

  let login: Promise<string> | undefined;
  /** Who gh is signed in as: the runs this person started are the ones dispatched from here. */
  const me = () => (login ??= must(["api", "user", "--jq", ".login"]).then((name) => name.trim()));

  /** Runs of `workflow` this person dispatched since `since`, oldest first. */
  const startedRuns = async (workflow: string, since: Date): Promise<PipelineRun[]> => {
    const listed = await json([
      "run",
      "list",
      "--workflow",
      workflow,
      "--event",
      "workflow_dispatch",
      "--user",
      await me(),
      "--limit",
      "20",
      "--json",
      "databaseId,displayTitle,createdAt,url",
    ]);
    const after = since.getTime() - CLOCK_SKEW_MS;
    return StartedSchema.parse(listed)
      .filter(({ createdAt }) => Date.parse(createdAt) >= after)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .map(({ databaseId, displayTitle, url }) => ({
        id: String(databaseId),
        title: displayTitle,
        url,
      }));
  };

  /** The account's plan and usage: GitHub bills a person and an organization at different addresses. */
  const billing = async (login: string, personal: boolean) => {
    const now = new Date();
    const month = `year=${now.getUTCFullYear()}&month=${now.getUTCMonth() + 1}`;
    const usage = await json([
      "api",
      `${personal ? "users" : "organizations"}/{owner}/settings/billing/usage?${month}`,
    ]);
    const [plan, repositories] = await Promise.all([
      must(["api", personal ? "user" : "orgs/{owner}", "--jq", ".plan.name"]),
      json(["repo", "list", login, "--visibility", "public", "--limit", "1000", "--json", "name"]),
    ]);
    return actionsMinutes(
      plan.trim(),
      UsageSchema.parse(usage).usageItems,
      RepositoriesSchema.parse(repositories).map(({ name }) => name),
    );
  };

  return {
    shipWorkflow,
    label: "GitHub Actions",
    runsLine: "gh run list --limit 5",
    // GitHub runs the workflow file the ref holds.
    workflowFile: (workflow) => `.github/workflows/${workflow}`,
    dispatchLine: (workflow, ref, inputs) =>
      [
        `gh workflow run ${workflow} --ref ${ref}`,
        ...Object.entries(inputs).map(([key, value]) => `-f ${key}=${value}`),
      ].join(" "),
    workflowRuns: runs,
    startedRuns,
    runAt: (url) => {
      const id = /\/actions\/runs\/(\d+)/.exec(url)?.[1];
      return id === undefined ? undefined : { id, title: `run ${id}`, url };
    },
    runDetail: async ({ id }) => {
      const view = RunViewSchema.parse(
        await json(["run", "view", id, "--json", "status,conclusion,jobs,updatedAt"]),
      );
      const state =
        view.status !== "completed"
          ? ("running" as const)
          : view.conclusion === "success"
            ? ("succeeded" as const)
            : view.conclusion === "cancelled"
              ? ("cancelled" as const)
              : ("failed" as const);
      const jobs = view.jobs.map((job) => ({
        name: job.name,
        state: stepState(job),
        steps: job.steps.map((step) => ({ name: step.name, state: stepState(step) })),
      }));
      // A run over is not updated again: that is when it ended.
      return {
        state,
        jobs,
        ...(state !== "running" && view.updatedAt ? { endedAt: new Date(view.updatedAt) } : {}),
      };
    },
    failedLog: async ({ id }) =>
      (await must(["run", "view", id, "--log-failed"]))
        .split("\n")
        .filter((line) => line.trim() !== "")
        // Each line is `<job>\t<step>\t<time> <text>`: only the text is read.
        .map((line) => (line.split("\t").at(-1) ?? line).replace(LOG_TIME, "")),
    cancelRun: async ({ id }) => {
      await must(["run", "cancel", id]);
    },
    openRun: async ({ id }) => {
      await shell.capture("gh", ["run", "view", id, "--web"], { cwd: root });
    },
    watchLine: ({ id }) => `gh run watch ${id}`,
    // GitHub sets these on every Actions run: together they name its page.
    runUrl: () => {
      const [server, repository, run] = [
        "GITHUB_SERVER_URL",
        "GITHUB_REPOSITORY",
        "GITHUB_RUN_ID",
      ].map((name) => shell.env(name));
      return server && repository && run
        ? `${server}/${repository}/actions/runs/${run}`
        : undefined;
    },
    callerWorkflow: async (version, needs) => {
      // GitHub refuses a workflow whose choice of destinations is empty.
      if (needs.destinations.length === 0) {
        return { error: `no unit ships anywhere yet: add one, then run setup for ${shipWorkflow}` };
      }
      const tag = `shiplane@${version}`;
      const orMissing = (error: unknown) => {
        if (isMissing(error)) return null;
        throw error;
      };
      // A test version has no release tag: it pins the commit its short sha names.
      const short = TEST_VERSION.exec(version)?.[1];
      if (short) {
        const commit = await json(["api", `repos/${SHIPLANE_REPO}/commits/${short}`]).catch(
          orMissing,
        );
        if (commit === null) {
          return { error: `no commit ${short} for ${tag}: pin ship.yml by hand` };
        }
        const { sha } = CommitSchema.parse(commit);
        return {
          file: `.github/workflows/${shipWorkflow}`,
          content: callerContent(sha, version, needs),
          pin: sha,
        };
      }
      const ref = await json(["api", `repos/${SHIPLANE_REPO}/git/ref/tags/${tag}`]).catch(
        orMissing,
      );
      if (ref === null) {
        // A pre-release has no release tag: npm's provenance names the commit it was built from.
        const built = await provenanceCommit(shell, version);
        if (built === null) return { error: `no release tag ${tag}: pin ship.yml by hand` };
        return {
          file: `.github/workflows/${shipWorkflow}`,
          content: callerContent(built, version, needs),
          pin: built,
        };
      }
      const { object } = RefSchema.parse(ref);
      // An annotated tag points at a tag object, which points at the commit.
      const sha =
        object.type === "tag"
          ? RefSchema.parse(await json(["api", `repos/${SHIPLANE_REPO}/git/tags/${object.sha}`]))
              .object.sha
          : object.sha;
      return {
        file: `.github/workflows/${shipWorkflow}`,
        content: callerContent(sha, version, needs),
        pin: sha,
      };
    },
    // A tag holds the workflow of its day: when main's caller passes `ref`, the run starts on main,
    // with today's workflow, and checks out the tag. An older caller still runs on the tag.
    offers,
    dispatch: async (workflow, ref, inputs, { direct = false } = {}) => {
      const main = direct ? null : await fromMain(workflow, ref);
      const run = main ? { ref: main, inputs: { ...inputs, ref } } : { ref, inputs };
      await must([
        "workflow",
        "run",
        workflow,
        "--ref",
        run.ref,
        ...Object.entries(run.inputs).flatMap(([key, value]) => ["-f", `${key}=${value}`]),
      ]);
    },
    minutes: async () => {
      try {
        // Standard runners are free in a public repository, whoever owns it.
        const isPrivate = await must(["api", "repos/{owner}/{repo}", "--jq", ".private"]);
        if (isPrivate.trim() === "false") return { free: "free on standard runners" };
        const owner = OwnerSchema.parse(
          await json(["api", "users/{owner}", "--jq", "{login, type}"]),
        );
        const personal = owner.type === "User";
        // Only that person reads their billing: no scope helps anyone else.
        if (personal && (await must(["api", "user", "--jq", ".login"])).trim() !== owner.login) {
          return null;
        }
        return await billing(owner.login, personal).catch((error: unknown) =>
          blockedBy(error, owner),
        );
      } catch {
        return null;
      }
    },
    measuredMinutes: async (workflow) => {
      try {
        const ids = z
          .array(z.object({ databaseId: z.number() }))
          .parse(
            await json([
              "run",
              "list",
              "--workflow",
              workflow,
              "--status",
              "success",
              "--limit",
              "3",
              "--json",
              "databaseId",
            ]),
          );
        return await Promise.all(
          ids.map(async ({ databaseId }) =>
            billedMinutes(
              JobsSchema.parse(
                await json([
                  "api",
                  `repos/{owner}/{repo}/actions/runs/${databaseId}/jobs`,
                  "--jq",
                  "[.jobs[] | {startedAt: .started_at, completedAt: .completed_at}]",
                ]),
              ),
            ),
          ),
        );
      } catch {
        return [];
      }
    },
  };
};

export type GitHubActionsCiPipelineAdapter = ServiceAdapter<CiPipelinePort>;

/**
 * Workflow runs, dispatches and the minutes budget on GitHub Actions, through the gh CLI. Shipping
 * through it dispatches `shipWorkflow` (default `ship.yml`) with `units` and `environment`.
 */
export const gitHubActionsCiPipeline = (
  options: { shipWorkflow?: string } = {},
): GitHubActionsCiPipelineAdapter => ({
  name: "github-actions",
  options,
  requirements: () => [GH_REQUIREMENT],
  create: ({ root, shell }) => githubActions(root, shell, options.shipWorkflow ?? "ship.yml"),
});
