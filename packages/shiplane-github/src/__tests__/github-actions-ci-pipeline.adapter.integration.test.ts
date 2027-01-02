import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { RecordingShell } from "shiplane/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { gitHubActionsCiPipeline } from "../github-actions-ci-pipeline.adapter";
import { fakeGh } from "./gh.fake";

const pipeline = () =>
  gitHubActionsCiPipeline().create({ root: "/repo", shell: new RecordingShell() });

const pipelineOn = (gh: ReturnType<typeof fakeGh>) =>
  gitHubActionsCiPipeline().create({ root: "/repo", shell: gh.shell });

describe("shipping through a GitHub Actions workflow", () => {
  it("given the pipeline, when a person reads it, then it is called GitHub Actions and lists its runs with gh", () => {
    expect(pipeline().label).toBe("GitHub Actions");
    expect(pipeline().runsLine).toBe("gh run list --limit 5");
  });

  it("given a workflow, when the core checks a ref holds it, then it looks under .github/workflows", () => {
    expect(pipeline().workflowFile?.("ship.yml")).toBe(".github/workflows/ship.yml");
  });

  it("given a dispatch, when a dry run prints it, then it is the gh command a person would type", () => {
    expect(
      pipeline().dispatchLine?.("ship.yml", "api@1.0.0", {
        units: "api",
        destination: "fly/preview",
      }),
    ).toBe("gh workflow run ship.yml --ref api@1.0.0 -f units=api -f destination=fly/preview");
  });

  it("given no ship workflow named, when a project ships through GitHub Actions, then it uses ship.yml and doctor asks for gh to be signed in", () => {
    const adapter = gitHubActionsCiPipeline();

    expect(adapter.name).toBe("github-actions");
    expect(adapter.create({ root: "/repo", shell: new RecordingShell() }).shipWorkflow).toBe(
      "ship.yml",
    );
    expect(adapter.requirements?.()).toEqual([
      {
        label: "gh",
        check: { command: "gh", args: ["auth", "status"] },
        fix: { command: "gh", args: ["auth", "login"] },
        secrets: ["GH_TOKEN"],
        tools: [expect.objectContaining({ name: "gh", minimum: "2.21.0" })],
      },
    ]);
  });

  it("given a ship workflow named, when a project ships through GitHub Actions, then it uses that one", () => {
    const port = gitHubActionsCiPipeline({ shipWorkflow: "deploy.yml" }).create({
      root: "/repo",
      shell: new RecordingShell(),
    });

    expect(port.shipWorkflow).toBe("deploy.yml");
  });
});

describe("knowing which versions a workflow already deployed", () => {
  it("given runs that succeeded, failed and are still going, when past deploys are read, then each counts as done, not shipped or running", async () => {
    const gh = fakeGh().seed(
      "run list",
      JSON.stringify([
        { displayTitle: "Deploy api@1.0.0 to preview", status: "completed", conclusion: "success" },
        { displayTitle: "Deploy api@1.0.1 to preview", status: "completed", conclusion: "failure" },
        { displayTitle: "Deploy api@1.0.2 to preview", status: "in_progress", conclusion: null },
        { displayTitle: "Deploy api@1.0.3 to preview", status: "queued", conclusion: "success" },
      ]),
    );

    await expect(pipelineOn(gh).workflowRuns("ship.yml")).resolves.toEqual([
      { title: "Deploy api@1.0.0 to preview", state: "done" },
      { title: "Deploy api@1.0.1 to preview", state: "none" },
      { title: "Deploy api@1.0.2 to preview", state: "running" },
      { title: "Deploy api@1.0.3 to preview", state: "running" },
    ]);
    expect(gh.calls).toEqual([
      {
        how: "capture",
        command: "gh",
        args: [
          "run",
          "list",
          "--workflow",
          "ship.yml",
          "--limit",
          "100",
          "--json",
          "displayTitle,status,conclusion",
        ],
        cwd: "/repo",
        input: undefined,
      },
    ]);
  });

  it("given a workflow not on the default branch yet, when past deploys are read, then there are none instead of an error", async () => {
    const gh = fakeGh().seed("run list", {
      status: 1,
      stderr: "could not find any workflows named ship.yml",
    });

    await expect(pipelineOn(gh).workflowRuns("ship.yml")).resolves.toEqual([]);
  });
});

describe("dispatching a workflow", () => {
  const MAIN_CALLER = [
    "jobs:",
    "  ship:",
    "    uses: arnaud-zg/js-packages/.github/actions/ship@abc # shiplane@1.0.0",
    "    with:",
    "      units: ${{ inputs.units }}",
    "      ref: ${{ inputs.ref }}",
  ].join("\n");
  const runs = (gh: ReturnType<typeof fakeGh>) =>
    gh.args.filter(([command, action]) => command === "workflow" && action === "run");

  it("given main's caller passes the tag on, when a tag is shipped, then the run starts on main with today's workflow and checks out the tag", async () => {
    const gh = fakeGh()
      .seed("repo view", "main\n")
      .seed("api repos/{owner}/{repo}/contents/.github/workflows/ship.yml?ref=main", MAIN_CALLER);

    await pipelineOn(gh).dispatch("ship.yml", "api@1.0.0", {
      units: "api",
      destination: "fly/preview",
    });

    expect(runs(gh)).toEqual([
      [
        "workflow",
        "run",
        "ship.yml",
        "--ref",
        "main",
        "-f",
        "units=api",
        "-f",
        "destination=fly/preview",
        "-f",
        "ref=api@1.0.0",
      ],
    ]);
  });

  it("given main's caller predates the tag input, when a tag is shipped, then gh runs it on that tag with each input", async () => {
    const gh = fakeGh()
      .seed("repo view", "main\n")
      .seed("api repos/", MAIN_CALLER.replace("      ref: ${{ inputs.ref }}", ""));

    await pipelineOn(gh).dispatch("ship.yml", "api@1.0.0", {
      units: "api",
      destination: "fly/preview",
    });

    expect(runs(gh)).toEqual([
      [
        "workflow",
        "run",
        "ship.yml",
        "--ref",
        "api@1.0.0",
        "-f",
        "units=api",
        "-f",
        "destination=fly/preview",
      ],
    ]);
  });

  it("given GitHub cannot say what main holds, when a tag is shipped, then gh runs it on that tag", async () => {
    const gh = fakeGh().seed("repo view", { status: 1, stderr: "HTTP 404" });

    await pipelineOn(gh).dispatch("ship.yml", "api@1.0.0", { units: "api" });

    expect(runs(gh)).toEqual([
      ["workflow", "run", "ship.yml", "--ref", "api@1.0.0", "-f", "units=api"],
    ]);
  });

  it("given main itself is shipped, when the workflow is dispatched, then it runs on main with no tag to check out", async () => {
    const gh = fakeGh().seed("repo view", "main\n").seed("api repos/", MAIN_CALLER);

    await pipelineOn(gh).dispatch("ship.yml", "main", { units: "api" });

    expect(runs(gh)).toEqual([["workflow", "run", "ship.yml", "--ref", "main", "-f", "units=api"]]);
  });

  it("given GitHub refuses the dispatch, when the workflow is dispatched, then the ship fails saying why", async () => {
    const gh = fakeGh().seed("workflow run", { status: 1, stderr: "HTTP 422: no ref" });

    await expect(pipelineOn(gh).dispatch("ship.yml", "nope", {})).rejects.toThrow(
      "gh workflow run exited with 1: HTTP 422: no ref",
    );
  });
});

describe("following the runs a ship dispatched", () => {
  const SINCE = new Date("2026-10-12T09:00:00Z");
  const listed = (runs: { id: number; createdAt: string; title?: string }[]) =>
    JSON.stringify(
      runs.map(({ id, createdAt, title = "Ship to preview" }) => ({
        databaseId: id,
        displayTitle: title,
        createdAt,
        url: `https://github.com/acme/app/actions/runs/${id}`,
      })),
    );

  it("given runs this person dispatched before and after the ship, when the started runs are read, then only the new ones come back, oldest first", async () => {
    const gh = fakeGh()
      .seed("api user", "octocat\n")
      .seed(
        "run list",
        listed([
          { id: 3, createdAt: "2026-10-12T09:00:20Z", title: "Ship to production" },
          { id: 2, createdAt: "2026-10-12T09:00:05Z" },
          { id: 1, createdAt: "2026-10-12T08:30:00Z" },
        ]),
      );

    await expect(pipelineOn(gh).startedRuns?.("ship.yml", SINCE)).resolves.toEqual([
      { id: "2", title: "Ship to preview", url: "https://github.com/acme/app/actions/runs/2" },
      { id: "3", title: "Ship to production", url: "https://github.com/acme/app/actions/runs/3" },
    ]);
    expect(gh.args).toContainEqual([
      "run",
      "list",
      "--workflow",
      "ship.yml",
      "--event",
      "workflow_dispatch",
      "--user",
      "octocat",
      "--limit",
      "20",
      "--json",
      "databaseId,displayTitle,createdAt,url",
    ]);
  });

  it("given runs in each state, when read, then gh's status and conclusion say whether each is going, succeeded or failed", async () => {
    const view = async (status: string, conclusion: string | null) =>
      (
        await pipelineOn(
          fakeGh().seed("run view", JSON.stringify({ status, conclusion, jobs: [] })),
        ).runDetail?.(run)
      )?.state;
    const run = { id: "42", title: "Ship to preview" };

    await expect(view("in_progress", null)).resolves.toBe("running");
    await expect(view("completed", "success")).resolves.toBe("succeeded");
    await expect(view("completed", "cancelled")).resolves.toBe("cancelled");
    await expect(view("completed", "timed_out")).resolves.toBe("failed");
    const gh = fakeGh().seed("run view", JSON.stringify({ status: "queued", conclusion: null }));
    await pipelineOn(gh).runDetail?.(run);
    expect(gh.args).toContainEqual([
      "run",
      "view",
      "42",
      "--json",
      "status,conclusion,jobs,updatedAt",
    ]);
    expect(pipeline().watchLine?.(run)).toBe("gh run watch 42");
  });

  it("given a run that ended a while ago, when read, then it says when it ended, and one still going does not", async () => {
    const updatedAt = "2026-10-12T09:02:19Z";
    const view = (status: string, conclusion: string | null) =>
      pipelineOn(
        fakeGh().seed("run view", JSON.stringify({ status, conclusion, jobs: [], updatedAt })),
      ).runDetail?.({ id: "42", title: "Ship to preview" });

    await expect(view("completed", "success")).resolves.toMatchObject({
      endedAt: new Date(updatedAt),
    });
    await expect(view("in_progress", null)).resolves.not.toHaveProperty("endedAt");
  });

  it("given a run halfway through its job, when read, then each job and step says where it is", async () => {
    const jobs = [
      {
        name: "ship",
        status: "in_progress",
        conclusion: null,
        steps: [
          { name: "Checkout", status: "completed", conclusion: "success" },
          { name: "Cache", status: "completed", conclusion: "skipped" },
          { name: "Deploy", status: "in_progress", conclusion: null },
          { name: "Record", status: "queued", conclusion: null },
        ],
      },
      { name: "notify", status: "completed", conclusion: "failure", steps: [] },
    ];
    const gh = fakeGh().seed(
      "run view",
      JSON.stringify({ status: "in_progress", conclusion: null, jobs }),
    );

    await expect(pipelineOn(gh).runDetail?.({ id: "7", title: "Ship" })).resolves.toEqual({
      state: "running",
      jobs: [
        {
          name: "ship",
          state: "running",
          steps: [
            { name: "Checkout", state: "succeeded" },
            { name: "Cache", state: "skipped" },
            { name: "Deploy", state: "running" },
            { name: "Record", state: "waiting" },
          ],
        },
        { name: "notify", state: "failed", steps: [] },
      ],
    });
  });

  it("given a run that failed, when its log is read, then each line keeps only its text", async () => {
    const gh = fakeGh().seed(
      "run view",
      [
        "build\tRun pnpm build\t2026-10-12T09:01:02.1234567Z > tsc",
        "build\tRun pnpm build\t2026-10-12T09:01:03.0000000Z error TS2307: Cannot find module",
        "",
      ].join("\n"),
    );

    await expect(pipelineOn(gh).failedLog?.({ id: "42", title: "Ship" })).resolves.toEqual([
      "> tsc",
      "error TS2307: Cannot find module",
    ]);
    expect(gh.args).toContainEqual(["run", "view", "42", "--log-failed"]);
  });

  it("given a run going, when it is cancelled, then gh cancels it", async () => {
    const gh = fakeGh().seed("run cancel", "");

    await pipelineOn(gh).cancelRun?.({ id: "42", title: "Ship" });

    expect(gh.args).toContainEqual(["run", "cancel", "42"]);
  });

  it("given a run, when its page is opened, then gh opens it in the browser", async () => {
    const gh = fakeGh().seed("run view", "");

    await pipelineOn(gh).openRun?.({ id: "42", title: "Ship" });

    expect(gh.args).toContainEqual(["run", "view", "42", "--web"]);
  });

  it("given an Actions run, when the core asks for its page, then it is the run's own", () => {
    const shell = new RecordingShell();
    shell.seedEnv({
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_REPOSITORY: "acme/repo",
      GITHUB_RUN_ID: "9",
    });

    expect(gitHubActionsCiPipeline().create({ root: "/repo", shell }).runUrl?.()).toBe(
      "https://github.com/acme/repo/actions/runs/9",
    );
  });

  it("given this machine, when the core asks for a run page, then there is none", () => {
    expect(pipeline().runUrl?.()).toBeUndefined();
  });
});

describe("checking a ship fits the GitHub Actions minutes budget", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-17T09:00:00Z"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const BILLING = "api users/{owner}/settings/billing/usage?year=2026&month=12";
  const ORG_BILLING = "api organizations/{owner}/settings/billing/usage?year=2026&month=12";
  const linux = (repositoryName: string, minutes: number) => ({
    repositoryName,
    sku: "Actions Linux",
    unitType: "Minutes",
    grossAmount: minutes * 0.006,
  });

  it("given an organization on the team plan, when the minutes are read, then this month's private runs are weighed against its allowance", async () => {
    const gh = fakeGh()
      .seed("api users/{owner} --jq", JSON.stringify({ login: "acme", type: "Organization" }))
      .seed("api orgs/{owner}", "team\n")
      .seed("repo list acme", JSON.stringify([{ name: "docs" }]))
      .seed(ORG_BILLING, JSON.stringify({ usageItems: [linux("api", 200), linux("docs", 900)] }));

    await expect(pipelineOn(gh).minutes()).resolves.toEqual({
      used: 200,
      included: 3000,
      left: 2800,
    });
    expect(gh.args).toEqual([
      ["api", "repos/{owner}/{repo}", "--jq", ".private"],
      ["api", "users/{owner}", "--jq", "{login, type}"],
      ["api", "organizations/{owner}/settings/billing/usage?year=2026&month=12"],
      ["api", "orgs/{owner}", "--jq", ".plan.name"],
      ["repo", "list", "acme", "--visibility", "public", "--limit", "1000", "--json", "name"],
    ]);
  });

  it("given a public repository, when the minutes are read, then it is free and no billing is read", async () => {
    const gh = fakeGh().seed("api repos/{owner}/{repo} --jq .private", "false\n");

    await expect(pipelineOn(gh).minutes()).resolves.toEqual({ free: "free on standard runners" });
    expect(gh.calls).toHaveLength(1);
  });

  const owner = (login: string, type: string) =>
    fakeGh()
      .seed("api users/{owner} --jq", JSON.stringify({ login, type }))
      .seed("api user --jq .login", "ada\n")
      .seed("api user --jq .plan.name", "pro\n")
      .seed(`repo list ${login}`, JSON.stringify([{ name: "docs" }]));
  const needing = (scope: string) => ({
    status: 1,
    stderr: `gh: Not Found (HTTP 404)\ngh: This API operation needs the "${scope}" scope. To request it, run:  gh auth refresh -h github.com -s ${scope}\n`,
  });

  it("given a personal account, when the minutes are read, then its own billing is weighed against its plan", async () => {
    const gh = owner("ada", "User").seed(
      BILLING,
      JSON.stringify({ usageItems: [linux("api", 54), linux("docs", 131)] }),
    );

    await expect(pipelineOn(gh).minutes()).resolves.toEqual({
      used: 54,
      included: 3000,
      left: 2946,
    });
  });

  it("given a personal account and a token without its scope, when the minutes are read, then the scope is named with the command that grants it", async () => {
    const gh = owner("ada", "User").seed(BILLING, needing("user"));

    await expect(pipelineOn(gh).minutes()).resolves.toEqual({
      reason: 'gh needs the "user" scope to read them.',
      url: "https://github.com/settings/billing",
      fix: "gh auth refresh -h github.com -s user",
    });
  });

  it("given an organization and a token without its scope, when the minutes are read, then the scope is named with the command that grants it", async () => {
    const gh = owner("acme", "Organization").seed(ORG_BILLING, needing("admin:org"));

    await expect(pipelineOn(gh).minutes()).resolves.toEqual({
      reason: 'gh needs the "admin:org" scope to read them.',
      url: "https://github.com/organizations/acme/settings/billing",
      fix: "gh auth refresh -h github.com -s admin:org",
    });
  });

  it("given an organization whose billing this account may not read, when the minutes are read, then it says so with no command", async () => {
    const gh = owner("acme", "Organization").seed(ORG_BILLING, {
      status: 1,
      stderr: "gh: Forbidden (HTTP 403)",
    });

    await expect(pipelineOn(gh).minutes()).resolves.toEqual({
      reason: "GitHub does not let this account read the billing of acme.",
      url: "https://github.com/organizations/acme/settings/billing",
    });
  });

  it("given someone else's personal account, when the minutes are read, then no scope is asked for", async () => {
    const gh = owner("bob", "User").seed(BILLING, needing("user"));

    await expect(pipelineOn(gh).minutes()).resolves.toBeNull();
  });

  it("given billing failing for another reason, when the minutes are read, then there is no budget and no scope is asked for", async () => {
    const gh = owner("ada", "User").seed(BILLING, { status: 1, stderr: "gh: (HTTP 500)" });

    await expect(pipelineOn(gh).minutes()).resolves.toBeNull();
  });

  it("given GitHub cannot say who owns the repository, when the minutes are read, then there is no budget", async () => {
    const gh = fakeGh().seed("api users/{owner}", { status: 1, stderr: "gh: (HTTP 500)" });

    await expect(pipelineOn(gh).minutes()).resolves.toBeNull();
  });

  it("given recent successful runs, when a ship's cost is measured, then each run bills its jobs rounded up to the minute", async () => {
    const gh = fakeGh()
      .seed("run list", '[{"databaseId":1},{"databaseId":2}]')
      .seed(
        "api repos/{owner}/{repo}/actions/runs/1/jobs",
        JSON.stringify([
          { startedAt: "2026-01-01T00:00:00Z", completedAt: "2026-01-01T00:02:30Z" },
          { startedAt: "2026-01-01T00:00:00Z", completedAt: "2026-01-01T00:00:10Z" },
        ]),
      )
      .seed(
        "api repos/{owner}/{repo}/actions/runs/2/jobs",
        JSON.stringify([{ startedAt: null, completedAt: null }]),
      );

    await expect(pipelineOn(gh).measuredMinutes("ship.yml")).resolves.toEqual([4, 0]);
    expect(gh.args).toEqual([
      [
        "run",
        "list",
        "--workflow",
        "ship.yml",
        "--status",
        "success",
        "--limit",
        "3",
        "--json",
        "databaseId",
      ],
      [
        "api",
        "repos/{owner}/{repo}/actions/runs/1/jobs",
        "--jq",
        "[.jobs[] | {startedAt: .started_at, completedAt: .completed_at}]",
      ],
      [
        "api",
        "repos/{owner}/{repo}/actions/runs/2/jobs",
        "--jq",
        "[.jobs[] | {startedAt: .started_at, completedAt: .completed_at}]",
      ],
    ]);
  });

  it("given runs gh cannot list, when a ship's cost is measured, then nothing is measured instead of failing", async () => {
    const gh = fakeGh().seed("run list", { status: 1, stderr: "HTTP 500" });

    await expect(pipelineOn(gh).measuredMinutes("ship.yml")).resolves.toEqual([]);
  });
});

const REF = "api repos/arnaud-zg/js-packages/git/ref/tags/shiplane@0.6.0";
const COMMIT = "c0ffee0000000000000000000000000000000000";

/** The ship.yml a repository calls shiplane's workflow from, word for word. */
const CALLER = `# Ships with shiplane: \`pnpm shiplane --via ci\`, or Run workflow here.
# Written by \`shiplane setup\`; \`shiplane doctor\` keeps the pin current.
name: Ship
run-name: Ship to \${{ inputs.destination }}\${{ inputs.dry-run && ' (dry run)' || '' }}

on:
  workflow_dispatch:
    inputs:
      units:
        description: "Units to ship, space separated (empty: every unit not there yet)"
        type: string
        default: ""
      destination:
        description: "Where to ship the ref this runs on: <provider>/<step>, or <provider>/try for a branch"
        type: choice
        options: [cloudflare-pages/preview, cloudflare-pages/production]
        default: cloudflare-pages/preview
      ref:
        description: "Leave empty: shiplane fills in the tag to ship. By hand, only to ship an older tag again"
        type: string
        default: ""
      only:
        description: "Release the units named alone, without what is linked to them"
        type: boolean
        default: false
      dry-run:
        description: "Show what would ship, ship nothing"
        type: boolean
        default: false

permissions:
  contents: read
  deployments: write
  actions: read
  issues: write
  pull-requests: write

jobs:
  ship:
    name: Ship to \${{ inputs.destination }}
    runs-on: ubuntu-26.04
    # For its secrets and branch rules: shiplane records each deploy, so GitHub records none.
    environment:
      name: \${{ inputs.destination }}
      deployment: false
    concurrency:
      group: ship-\${{ inputs.destination }}
      cancel-in-progress: false
    steps:
      - name: Download the repository at \${{ inputs.ref || github.ref_name }}
        uses: actions/checkout@v5
        with:
          ref: \${{ inputs.ref }}
          fetch-depth: 0
      - name: \${{ inputs.dry-run && 'Only show what would ship' || 'Check, then ship' }} to \${{ inputs.destination }}
        uses: arnaud-zg/js-packages/packages/shiplane/.github/actions/ship@${COMMIT} # shiplane@0.6.0
        with:
          units: \${{ inputs.units }}
          destination: \${{ inputs.destination }}
          only: \${{ inputs.only }}
          dry-run: \${{ inputs.dry-run }}
          CLOUDFLARE_ACCOUNT_ID: \${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}
`;

const NIGHTLY = "0.6.0-nightly.17";
const NIGHTLY_REF = `api repos/arnaud-zg/js-packages/git/ref/tags/shiplane@${NIGHTLY}`;

/** npm's attestations of each shiplane version, by version; any other answers 404. */
const attested = new Map<string, unknown>();
const registry = createServer((request, response) => {
  const version = /^\/-\/npm\/v1\/attestations\/shiplane@(.+)$/.exec(request.url ?? "")?.[1];
  const body = version === undefined ? undefined : attested.get(decodeURIComponent(version));
  response.writeHead(body === undefined ? 404 : 200, { "content-type": "application/json" });
  response.end(JSON.stringify(body ?? { message: "Not found" }));
});
let registryUrl = "";
beforeAll(async () => {
  await new Promise<void>((resolve) => registry.listen(0, "127.0.0.1", resolve));
  registryUrl = `http://127.0.0.1:${(registry.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => registry.close(() => resolve())));

/** The gh fake on a shell whose npm registry is the local one. */
const onRegistry = (gh: ReturnType<typeof fakeGh>) => ({
  ...gh,
  shell: {
    ...gh.shell,
    env: (name: string) => (name === "npm_config_registry" ? registryUrl : undefined),
  },
});

/** npm's SLSA provenance of a build of `repository` at `commit`, as its registry serves it. */
const provenance = (repository: string, commit: string) => ({
  attestations: [
    {
      predicateType: "https://slsa.dev/provenance/v1",
      bundle: {
        dsseEnvelope: {
          payload: Buffer.from(
            JSON.stringify({
              predicate: {
                buildDefinition: {
                  externalParameters: {
                    workflow: {
                      ref: "refs/heads/main",
                      repository,
                      path: ".github/workflows/ship.yml",
                    },
                  },
                  resolvedDependencies: [
                    { uri: `git+${repository}@refs/heads/main`, digest: { gitCommit: commit } },
                  ],
                },
              },
            }),
          ).toString("base64"),
        },
      },
    },
  ],
});

/** A release shipping to Cloudflare Pages, commenting on what it ships. */
const NEEDS = {
  destinations: ["cloudflare-pages/preview", "cloudflare-pages/production"],
  secrets: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"],
  features: ["release-comments"],
};

describe("writing the workflow a repository ships from", () => {
  it("given a lightweight release tag, when the caller workflow is made, then it pins the commit the tag names", async () => {
    const gh = fakeGh().seed(REF, JSON.stringify({ object: { sha: COMMIT, type: "commit" } }));

    const made = await pipelineOn(gh).callerWorkflow?.("0.6.0", NEEDS);

    expect(made).toEqual({ file: ".github/workflows/ship.yml", content: CALLER, pin: COMMIT });
    expect(gh.args).toEqual([REF.split(" ")]);
  });

  it("given an annotated release tag, when the caller workflow is made, then it pins the commit behind the tag object", async () => {
    const gh = fakeGh()
      .seed(REF, JSON.stringify({ object: { sha: "7a90000", type: "tag" } }))
      .seed(
        "api repos/arnaud-zg/js-packages/git/tags/7a90000",
        JSON.stringify({ object: { sha: COMMIT, type: "commit" } }),
      );

    const made = await pipelineOn(gh).callerWorkflow?.("0.6.0", NEEDS);

    expect(made).toEqual({ file: ".github/workflows/ship.yml", content: CALLER, pin: COMMIT });
    expect(gh.args[1]).toEqual(["api", "repos/arnaud-zg/js-packages/git/tags/7a90000"]);
  });

  it("given a release whose adapters read no secret, when the caller workflow is made, then it passes none", async () => {
    const gh = fakeGh().seed(REF, JSON.stringify({ object: { sha: COMMIT, type: "commit" } }));

    const made = await pipelineOn(gh).callerWorkflow?.("0.6.0", { ...NEEDS, secrets: [] });

    expect(made).toMatchObject({
      content: CALLER.slice(0, CALLER.indexOf("          CLOUDFLARE_ACCOUNT_ID")),
    });
    expect(made && "content" in made && made.content).not.toContain("secrets.");
  });

  it("given a release without release comments, when the caller workflow is made, then it may not write to issues or pull requests", async () => {
    const gh = fakeGh().seed(REF, JSON.stringify({ object: { sha: COMMIT, type: "commit" } }));

    const made = await pipelineOn(gh).callerWorkflow?.("0.6.0", { ...NEEDS, features: [] });

    expect(made).toMatchObject({
      content: CALLER.replace("  issues: write\n  pull-requests: write\n", ""),
    });
  });

  it("given a release path, when the caller workflow is made, then every destination checks out the tag it ships", async () => {
    const gh = fakeGh().seed(REF, JSON.stringify({ object: { sha: COMMIT, type: "commit" } }));
    const destinations = ["npm/staging", "npm/live", "npm/try"];

    const made = await pipelineOn(gh).callerWorkflow?.("0.6.0", {
      ...NEEDS,
      destinations,
    });

    expect(made).toMatchObject({
      content: expect.stringMatching(
        /options: \[npm\/staging, npm\/live, npm\/try\]\n +default: npm\/staging[\s\S]*\n +ref: \$\{\{ inputs\.ref \}\}\n/,
      ) as string,
    });
  });

  it("given no unit that ships, when the caller workflow is made, then none is and it says what to add", async () => {
    const gh = fakeGh();

    expect(await pipelineOn(gh).callerWorkflow?.("0.6.0", { ...NEEDS, destinations: [] })).toEqual({
      error: "no unit ships anywhere yet: add one, then run setup for ship.yml",
    });
    expect(gh.args).toEqual([]);
  });

  it("given a ship workflow named, when the caller workflow is made, then it goes in that file", async () => {
    const gh = fakeGh().seed(REF, JSON.stringify({ object: { sha: COMMIT, type: "commit" } }));
    const port = gitHubActionsCiPipeline({ shipWorkflow: "deploy.yml" }).create({
      root: "/repo",
      shell: gh.shell,
    });

    expect(await port.callerWorkflow?.("0.6.0", NEEDS)).toMatchObject({
      file: ".github/workflows/deploy.yml",
    });
  });

  it("given no release tag and no provenance for the version, when the caller workflow is made, then it says to pin by hand", async () => {
    const gh = fakeGh().seed(REF, { status: 1, stderr: "gh: Not Found (HTTP 404)\n" });

    expect(await pipelineOn(onRegistry(gh)).callerWorkflow?.("0.6.0", NEEDS)).toEqual({
      error: "no release tag shiplane@0.6.0: pin ship.yml by hand",
    });
  });

  it("given a pre-release with no release tag, when the caller workflow is made, then it pins the commit npm provenance says it was built from", async () => {
    const gh = fakeGh().seed(NIGHTLY_REF, { status: 1, stderr: "gh: Not Found (HTTP 404)\n" });
    attested.set(NIGHTLY, provenance("https://github.com/arnaud-zg/js-packages", COMMIT));

    const made = await pipelineOn(onRegistry(gh)).callerWorkflow?.(NIGHTLY, NEEDS);

    expect(made).toEqual({
      file: ".github/workflows/ship.yml",
      content: CALLER.replace("# shiplane@0.6.0", `# shiplane@${NIGHTLY}`),
      pin: COMMIT,
    });
  });

  it("given a pre-release whose provenance names another repository, when the caller workflow is made, then it says to pin by hand", async () => {
    const gh = fakeGh().seed(NIGHTLY_REF, { status: 1, stderr: "gh: Not Found (HTTP 404)\n" });
    attested.set(NIGHTLY, provenance("https://github.com/someone/fork", COMMIT));

    expect(await pipelineOn(onRegistry(gh)).callerWorkflow?.(NIGHTLY, NEEDS)).toEqual({
      error: `no release tag shiplane@${NIGHTLY}: pin ship.yml by hand`,
    });
  });

  it("given a test version, when the caller workflow is made, then it pins the commit its short sha names", async () => {
    const gh = fakeGh().seed(
      "api repos/arnaud-zg/js-packages/commits/329aafb",
      JSON.stringify({ sha: COMMIT }),
    );

    const made = await pipelineOn(gh).callerWorkflow?.("0.6.0-main.329aafb", NEEDS);

    expect(made).toEqual({
      file: ".github/workflows/ship.yml",
      content: CALLER.replace("# shiplane@0.6.0", "# shiplane@0.6.0-main.329aafb"),
      pin: COMMIT,
    });
    expect(gh.args).toEqual([["api", "repos/arnaud-zg/js-packages/commits/329aafb"]]);
  });

  it("given a test version whose short sha reads as a number, when the caller workflow is made, then it looks up the sha without its g", async () => {
    const gh = fakeGh().seed(
      "api repos/arnaud-zg/js-packages/commits/0123456",
      JSON.stringify({ sha: COMMIT }),
    );

    expect(await pipelineOn(gh).callerWorkflow?.("0.6.0-feat-x.g0123456", NEEDS)).toMatchObject({
      pin: COMMIT,
    });
  });

  it("given a test version whose commit GitHub does not know, when the caller workflow is made, then it says to pin by hand", async () => {
    const gh = fakeGh().seed("api repos/arnaud-zg/js-packages/commits/329aafb", {
      status: 1,
      stderr: "gh: No commit found for SHA: 329aafb (HTTP 422)\n",
    });

    expect(await pipelineOn(gh).callerWorkflow?.("0.6.0-main.329aafb", NEEDS)).toEqual({
      error: "no commit 329aafb for shiplane@0.6.0-main.329aafb: pin ship.yml by hand",
    });
  });

  it("given GitHub failing for another reason, when the caller workflow is made, then the failure is raised", async () => {
    const gh = fakeGh().seed(REF, { status: 1, stderr: "gh: Bad credentials (HTTP 401)\n" });

    await expect(pipelineOn(gh).callerWorkflow?.("0.6.0", NEEDS)).rejects.toThrow(
      "exited with 1: gh: Bad credentials (HTTP 401)",
    );
  });
});

describe("what a caller workflow offers", () => {
  it.each([
    ["inline", "options: [npm/rc, npm/production]", true],
    ["one per line", "options:\n  - npm/rc\n  - npm/production\n", true],
    ["only in a comment", "# npm/production\noptions: [npm/rc]", false],
  ])("given a destination %s, when read, then it is offered: %s", (_, content, offered) => {
    expect(pipeline().offers?.(content, "npm/production")).toBe(offered);
  });
});
