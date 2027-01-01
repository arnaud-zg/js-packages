import { describe, expect, it } from "vitest";

import { gitHubCodeHost } from "../github-code-host.adapter";
import { fakeGh } from "./gh.fake";

const ROOT = "/repo";
const PR = { number: 42, url: "https://github.com/acme/app/pull/42", head: "abc" };

const hostOn = (gh: ReturnType<typeof fakeGh>) =>
  gitHubCodeHost().create({ root: ROOT, shell: gh.shell });

const graphqlQuery = (args: readonly string[]) =>
  args.find((arg) => arg.startsWith("query="))?.slice("query=".length) ?? "";

describe("checking GitHub is ready before a release", () => {
  it("given a project releasing through GitHub, when doctor runs, then it names github and asks for gh to be signed in, saying how", () => {
    const adapter = gitHubCodeHost();

    expect(adapter.name).toBe("github");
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
});

describe("finding the release pull request already open", () => {
  it("given open PRs on several branches, when the release PRs are read, then only those on the prefix come back, lowest number first", async () => {
    const gh = fakeGh().seed(
      "pr list",
      JSON.stringify([
        { number: 9, url: "u9", headRefName: "shiplane/release-b", headRefOid: "s9" },
        { number: 3, url: "u3", headRefName: "feat/shiplane/release", headRefOid: "s3" },
        { number: 5, url: "u5", headRefName: "shiplane/release-a", headRefOid: "s5" },
      ]),
    );

    const prs = await hostOn(gh).openPrsFrom("shiplane/release");

    expect(prs).toEqual([
      { number: 5, url: "u5", head: "s5" },
      { number: 9, url: "u9", head: "s9" },
    ]);
    expect(gh.calls).toEqual([
      {
        how: "capture",
        command: "gh",
        args: [
          "pr",
          "list",
          "--state",
          "open",
          "--limit",
          "100",
          "--json",
          "number,url,headRefName,headRefOid",
        ],
        cwd: ROOT,
        input: undefined,
      },
    ]);
  });

  it("given a release PR someone merged, when shiplane checks on it, then it sees it merged", async () => {
    const gh = fakeGh().seed("pr view 42", '{"state":"MERGED"}');

    await expect(hostOn(gh).prState(PR)).resolves.toBe("MERGED");
    expect(gh.args).toEqual([["pr", "view", "42", "--json", "state"]]);
  });

  it("given a release PR GitHub can no longer merge, when shiplane checks on it, then it sees the conflict", async () => {
    const gh = fakeGh().seed("pr view 42", '{"mergeable":"CONFLICTING"}');

    await expect(hostOn(gh).conflicts?.(PR)).resolves.toBe(true);
    expect(gh.args).toEqual([["pr", "view", "42", "--json", "mergeable"]]);
  });

  it("given a release PR left to fix by hand, when shiplane says how, then it names the gh command that checks it out", () => {
    expect(hostOn(fakeGh()).checkoutLine?.(PR)).toBe("gh pr checkout 42");
  });

  it("given a release PR GitHub can merge, when shiplane checks on it, then it sees no conflict", async () => {
    const gh = fakeGh().seed("pr view 42", '{"mergeable":"MERGEABLE"}');

    await expect(hostOn(gh).conflicts?.(PR)).resolves.toBe(false);
  });

  it("given a branch, when shiplane looks for its PR, then gh is asked for the one open PR from that branch", async () => {
    const gh = fakeGh().seed("pr list", "[]");

    await hostOn(gh).prForBranch("feat/x");

    expect(gh.args).toEqual([
      [
        "pr",
        "list",
        "--head",
        "feat/x",
        "--state",
        "open",
        "--limit",
        "1",
        "--json",
        "number,url,headRefOid",
      ],
    ]);
  });
});

describe("telling whether a run may open the release pull request", () => {
  const SETTING = "api repos/{owner}/{repo}/actions/permissions/workflow";
  const ship = (token = "") =>
    ["steps:", "  - uses: acme/ship@v1", "    with:", "      units: app", token].join("\n");
  const answering = (allowed: boolean) =>
    fakeGh()
      .seed(SETTING, JSON.stringify({ can_approve_pull_request_reviews: allowed }))
      .seed("repo view", '{"url":"https://github.com/acme/app"}');

  it("given the setting is ticked, when doctor asks, then there is nothing to do", async () => {
    await expect(hostOn(answering(true)).toLetRunsOpenPrs?.(ship())).resolves.toBeNull();
  });

  it.each([
    ["no token", ""],
    ["GitHub's own token", "      github-token: ${{ secrets.GITHUB_TOKEN }}"],
    ["GitHub's own token, by its other name", "      github-token: ${{ github.token }}"],
  ])(
    "given the setting is not ticked and a workflow that gives %s, when doctor asks, then it names the setting and links its page",
    async (_, token) => {
      await expect(hostOn(answering(false)).toLetRunsOpenPrs?.(ship(token))).resolves.toBe(
        'tick "Allow GitHub Actions to create and approve pull requests" in https://github.com/acme/app/settings/actions',
      );
    },
  );

  it("given a workflow that gives an App's token, when doctor asks, then the setting does not matter and is not read", async () => {
    const gh = answering(false);
    const own = ship("      github-token: ${{ steps.app.outputs.token }}");

    await expect(hostOn(gh).toLetRunsOpenPrs?.(own)).resolves.toBeNull();
    expect(gh.args).toEqual([]);
  });

  it("given a person who may not read the setting, when doctor asks, then it fails with GitHub's reason", async () => {
    const gh = fakeGh().seed(SETTING, { status: 1, stderr: "gh: Not Found (HTTP 404)" });

    await expect(hostOn(gh).toLetRunsOpenPrs?.(ship())).rejects.toThrow("HTTP 404");
  });
});

describe("opening and closing the release pull request", () => {
  it("given a release ready to propose, when its PR opens, then gh opens the PR with its title and body, no label, and hands back its number, link and head", async () => {
    const gh = fakeGh().seed(
      "pr view",
      '{"number":24,"url":"https://github.com/acme/app/pull/24","headRefOid":"abc123"}',
    );

    const pr = await hostOn(gh).createPr({
      base: "main",
      head: "shiplane/release-x",
      title: "Release x",
      body: "Notes",
    });

    expect(pr).toEqual({ number: 24, url: "https://github.com/acme/app/pull/24", head: "abc123" });
    expect(gh.args).toEqual([
      [
        "pr",
        "create",
        "--base",
        "main",
        "--head",
        "shiplane/release-x",
        "--title",
        "Release x",
        "--body",
        "Notes",
      ],
      ["pr", "view", "shiplane/release-x", "--json", "number,url,headRefOid"],
    ]);
  });

  it("given a repository where GitHub Actions may not open PRs, when a run opens one, then it names the setting to tick and links its page", async () => {
    const gh = fakeGh()
      .seed("pr create", {
        status: 1,
        stderr:
          "pull request create failed: GraphQL: GitHub Actions is not permitted to create or approve pull requests (createPullRequest)",
      })
      .seed("repo view", '{"url":"https://github.com/acme/app"}');

    await expect(
      hostOn(gh).createPr({ base: "main", head: "h", title: "t", body: "b" }),
    ).rejects.toThrow(
      'tick "Allow GitHub Actions to create and approve pull requests" in https://github.com/acme/app/settings/actions',
    );
  });

  it("given the page's address cannot be read, when a run may not open a PR, then it still says where the setting is", async () => {
    const gh = fakeGh()
      .seed("pr create", {
        status: 1,
        stderr: "GitHub Actions is not permitted to create or approve pull requests",
      })
      .seed("repo view", { status: 1, stderr: "HTTP 502" });

    await expect(
      hostOn(gh).createPr({ base: "main", head: "h", title: "t", body: "b" }),
    ).rejects.toThrow("in Settings, Actions, General");
  });

  it("given labels to add, when the release PR opens, then gh makes each one missing and opens the PR with them", async () => {
    const gh = fakeGh()
      .seed("label create type: chore", {
        status: 1,
        stderr: 'label with name "type: chore" already exists',
      })
      .seed(
        "pr view",
        '{"number":24,"url":"https://github.com/acme/app/pull/24","headRefOid":"abc123"}',
      );

    await hostOn(gh).createPr({
      base: "main",
      head: "h",
      title: "t",
      body: "b",
      labels: ["type: chore", "release"],
    });

    expect(gh.args.slice(0, 3)).toEqual([
      ["label", "create", "type: chore", "--color", "ededed"],
      ["label", "create", "release", "--color", "ededed"],
      [
        "pr",
        "create",
        "--base",
        "main",
        "--head",
        "h",
        "--title",
        "t",
        "--body",
        "b",
        "--label",
        "type: chore",
        "--label",
        "release",
      ],
    ]);
  });

  it("given GitHub refuses a label, when the release PR opens, then it fails saying why and no PR is opened", async () => {
    const gh = fakeGh().seed("label create", { status: 1, stderr: "HTTP 403: Forbidden" });

    await expect(
      hostOn(gh).createPr({ base: "main", head: "h", title: "t", body: "b", labels: ["l"] }),
    ).rejects.toThrow("gh label create exited with 1: HTTP 403: Forbidden");
    expect(gh.args).toHaveLength(1);
  });

  it("given a stale release PR, when it is closed, then gh closes it leaving the comment that says why", async () => {
    const gh = fakeGh();

    await hostOn(gh).closePr(PR, "Superseded by #43");

    expect(gh.args).toEqual([["pr", "close", "42", "--comment", "Superseded by #43"]]);
  });
});

describe("merging a pull request the way GitHub's button would", () => {
  const repository = (overrides: Record<string, unknown>) =>
    JSON.stringify({
      data: {
        repository: {
          mergeCommitAllowed: true,
          squashMergeAllowed: true,
          rebaseMergeAllowed: true,
          viewerDefaultMergeMethod: "MERGE",
          ...overrides,
        },
      },
    });

  it("given a repository allowing squash and rebase, when the methods are read, then those two are offered and the viewer's default is preselected", async () => {
    const gh = fakeGh().seed(
      "api graphql",
      repository({ mergeCommitAllowed: false, viewerDefaultMergeMethod: "REBASE" }),
    );

    await expect(hostOn(gh).mergeMethods()).resolves.toEqual({
      allowed: ["--squash", "--rebase"],
      preselected: "--rebase",
    });
    const [args = []] = gh.args;
    expect(args.slice(0, 6)).toEqual([
      "api",
      "graphql",
      "-F",
      "owner={owner}",
      "-F",
      "name={repo}",
    ]);
    expect(args[6]).toBe("-f");
    expect(graphqlQuery(args)).toContain(
      "mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed viewerDefaultMergeMethod",
    );
  });

  it("given a repository allowing only merge commits, when the methods are read, then merge is the one offered", async () => {
    const gh = fakeGh().seed(
      "api graphql",
      repository({
        squashMergeAllowed: false,
        rebaseMergeAllowed: false,
        viewerDefaultMergeMethod: "SQUASH",
      }),
    );

    await expect(hostOn(gh).mergeMethods()).resolves.toEqual({
      allowed: ["--merge"],
      preselected: "--squash",
    });
  });

  it("given a PR and a method, when it merges, then gh merges it in the person's terminal", async () => {
    const gh = fakeGh();

    await hostOn(gh).merge(PR, "--squash");

    expect(gh.calls).toEqual([
      {
        how: "attach",
        command: "gh",
        args: ["pr", "merge", "42", "--squash"],
        cwd: ROOT,
        input: undefined,
      },
    ]);
  });

  it("given a PR and nobody watching, when GitHub takes the merge, then gh ran without a terminal", async () => {
    const gh = fakeGh().seed("pr merge 42", "");

    await expect(hostOn(gh).mergeUnattended(PR, "--squash")).resolves.toBeNull();
    expect(gh.calls).toMatchObject([
      { how: "capture", command: "gh", args: ["pr", "merge", "42", "--squash"], cwd: ROOT },
    ]);
  });

  it("given a branch rule not met yet, when the merge is refused, then the reason is gh's first line", async () => {
    const gh = fakeGh().seed("pr merge 42", {
      status: 1,
      stdout: "",
      stderr:
        "X Pull request acme/repo#42 is not mergeable: the base branch policy prohibits the merge.\nTo use administrator privileges, add the `--admin` flag.\n",
    });

    await expect(hostOn(gh).mergeUnattended(PR, "--squash")).resolves.toBe(
      "Pull request acme/repo#42 is not mergeable: the base branch policy prohibits the merge.",
    );
  });

  it("given a PR, when its diff is shown, then gh prints it in the person's terminal", async () => {
    const gh = fakeGh();

    await hostOn(gh).showDiff(PR);

    expect(gh.calls).toEqual([
      { how: "attach", command: "gh", args: ["pr", "diff", "42"], cwd: ROOT, input: undefined },
    ]);
  });

  it("given a PR, when it is opened in the browser, then gh opens its web page", async () => {
    const gh = fakeGh();

    await hostOn(gh).openInBrowser(PR);

    expect(gh.calls).toEqual([
      {
        how: "capture",
        command: "gh",
        args: ["pr", "view", "42", "--web"],
        cwd: ROOT,
        input: undefined,
      },
    ]);
  });
});

describe("publishing GitHub Releases for shipped tags", () => {
  it("given published releases, when the released tags are read, then each tag comes back once", async () => {
    const gh = fakeGh().seed(
      "release list",
      '[{"tagName":"api@1.0.0"},{"tagName":"web@2.0.0"},{"tagName":"api@1.0.0"}]',
    );

    const tags = await hostOn(gh).releasedTags();

    expect([...tags]).toEqual(["api@1.0.0", "web@2.0.0"]);
    expect(gh.args).toEqual([["release", "list", "--limit", "200", "--json", "tagName"]]);
  });

  it("given a release that is not the latest, when it is published, then gh verifies the tag and leaves the latest badge alone", async () => {
    const gh = fakeGh().seed("repo view", '{"url":"https://github.com/acme/app"}');

    await hostOn(gh).createRelease("api@1.0.1", "- A fix", false, "api@1.0.0");

    expect(gh.args).toEqual([
      ["repo", "view", "--json", "url"],
      [
        "release",
        "create",
        "api@1.0.1",
        "--verify-tag",
        "--title",
        "api@1.0.1",
        "--notes",
        "- A fix\n\n**Full Changelog**: https://github.com/acme/app/compare/api@1.0.0...api@1.0.1",
        "--latest=false",
      ],
    ]);
  });

  it("given the latest release, when it is published, then gh lets GitHub mark it latest", async () => {
    const gh = fakeGh();

    await hostOn(gh).createRelease("api@1.0.0", "- First", true);

    expect(gh.args).toEqual([
      [
        "release",
        "create",
        "api@1.0.0",
        "--verify-tag",
        "--title",
        "api@1.0.0",
        "--notes",
        "- First",
      ],
    ]);
  });
});

describe("knowing what GitHub Deployments already shipped", () => {
  it("given deployments of every kind, when they are read, then only finished preview and production ones become deploys", async () => {
    const details = {
      format: 1,
      unit: "api",
      version: "1.0.0",
      branch: "main",
      environment: "production",
      provider: "fly",
      target: "acme-api",
      url: "https://acme-api.fly.dev",
      via: "ci",
    };
    const node = (id: number, environment: string, state: string | null, name: string | null) => ({
      databaseId: id,
      createdAt: "2026-12-07T08:00:00Z",
      environment,
      state,
      commitOid: "ae08284",
      payload: null as string | null,
      ref: name === null ? null : { name },
      statuses: { nodes: [] as { state: string; logUrl: string }[] },
    });
    const gh = fakeGh().seed(
      "api graphql",
      JSON.stringify({
        data: {
          repository: {
            d0: {
              nodes: [
                node(1, "fly/preview", "SUCCESS", "api@1.0.0"),
                node(2, "fly/preview", null, "web@1.0.0"),
                node(3, "fly/preview", "SUCCESS", null),
              ],
            },
            d1: {
              nodes: [
                {
                  ...node(4, "fly/production", "IN_PROGRESS", "api@1.0.0"),
                  // GitHub answers a payload as JSON text holding JSON text.
                  payload: JSON.stringify(JSON.stringify(details)),
                  statuses: {
                    nodes: [
                      {
                        state: "IN_PROGRESS",
                        logUrl: "https://github.com/acme/repo/actions/runs/9",
                      },
                    ],
                  },
                },
                node(5, "fly/production", "FAILURE", "web@1.0.0"),
              ],
            },
          },
        },
      }),
    );

    const read = await hostOn(gh).deployments(["fly/preview", "fly/production"]);

    const saved = { commit: "ae08284", at: "2026-12-07T08:00:00Z", details: null };
    expect(read).toEqual([
      {
        title: "Deploy api@1.0.0 to fly/preview",
        state: "done",
        saved: {
          ...saved,
          id: "1",
          ref: "api@1.0.0",
          destination: "fly/preview",
          status: "success",
        },
      },
      {
        title: "Deploy api@1.0.0 to fly/production",
        state: "running",
        saved: {
          ...saved,
          id: "4",
          ref: "api@1.0.0",
          destination: "fly/production",
          status: "in-progress",
          logUrl: "https://github.com/acme/repo/actions/runs/9",
          details,
        },
      },
      {
        title: "Deploy web@1.0.0 to fly/production",
        state: "none",
        saved: {
          ...saved,
          id: "5",
          ref: "web@1.0.0",
          destination: "fly/production",
          status: "failed",
        },
      },
    ]);
    const [args = []] = gh.args;
    expect(args.slice(0, 7)).toEqual([
      "api",
      "graphql",
      "-F",
      "owner={owner}",
      "-F",
      "name={repo}",
      "-f",
    ]);
    const query = graphqlQuery(args);
    expect(query).toContain('d0: deployments(environments: ["fly/preview"]');
    expect(query).toContain('d1: deployments(environments: ["fly/production"]');
  });

  it("given a step recorded under its plain name then under its provider's, when both are read, then the newest record comes first", async () => {
    const node = (databaseId: number, createdAt: string, environment: string, tag: string) => ({
      databaseId,
      createdAt,
      environment,
      state: "ACTIVE",
      commitOid: "ae08284",
      ref: { name: tag },
    });
    const gh = fakeGh().seed(
      "api graphql",
      JSON.stringify({
        data: {
          repository: {
            d0: { nodes: [node(1, "2026-12-06T18:59:04Z", "preview", "web@0.13.1")] },
            d1: {
              nodes: [
                node(3, "2026-12-20T17:16:36Z", "github-pages/preview", "web@0.17.0-preview.2"),
                node(2, "2026-12-18T08:33:32Z", "github-pages/preview", "web@0.17.0-preview.1"),
              ],
            },
          },
        },
      }),
    );

    const read = await hostOn(gh).deployments(["preview", "github-pages/preview"]);

    expect(read.map(({ saved }) => saved?.ref)).toEqual([
      "web@0.17.0-preview.2",
      "web@0.17.0-preview.1",
      "web@0.13.1",
    ]);
  });

  const statusArgs = (state: string, extra: string[] = []) => [
    "api",
    "repos/{owner}/{repo}/deployments/77/statuses",
    "--method",
    "POST",
    "-f",
    `state=${state}`,
    ...extra,
  ];

  it("given a ref starting to ship, when its deployment opens, then it is created and marked in progress, linked to the run", async () => {
    const gh = fakeGh().seed("api repos/{owner}/{repo}/deployments --method", '{"id":77}');

    const id = await hostOn(gh).startDeployment({
      ref: "api@1.0.0",
      destination: "fly/production",
      logUrl: "https://github.com/acme/repo/actions/runs/9",
    });

    expect(id).toBe("77");
    expect(gh.calls.map(({ args, input }) => ({ args, input }))).toEqual([
      {
        args: ["api", "repos/{owner}/{repo}/deployments", "--method", "POST", "--input", "-"],
        input: JSON.stringify({
          ref: "api@1.0.0",
          environment: "fly/production",
          task: "shiplane",
          auto_merge: false,
          required_contexts: [],
        }),
      },
      {
        args: statusArgs("in_progress", [
          "-f",
          "log_url=https://github.com/acme/repo/actions/runs/9",
        ]),
        input: undefined,
      },
    ]);
  });

  it("given what a ship holds, when its deployment opens, then it is kept as the payload", async () => {
    const gh = fakeGh().seed("api repos/{owner}/{repo}/deployments --method", '{"id":77}');
    const details = {
      format: 1 as const,
      unit: "api",
      version: "1.0.0",
      branch: "main",
      environment: "production",
      provider: "fly",
      target: "acme-api",
      url: null,
      via: "local" as const,
    };

    await hostOn(gh).startDeployment({ ref: "api@1.0.0", destination: "fly/production", details });

    expect(JSON.parse(gh.calls[0]?.input ?? "{}")).toMatchObject({ payload: details });
  });

  it("given a deployment its dispatch opened, when the runner takes it over, then it links the run", async () => {
    const gh = fakeGh();

    await hostOn(gh).resumeDeployment({
      id: "77",
      logUrl: "https://github.com/a/b/actions/runs/9",
    });

    expect(gh.args).toEqual([
      statusArgs("in_progress", ["-f", "log_url=https://github.com/a/b/actions/runs/9"]),
    ]);
  });

  it("given an open deployment, when it ends, then its outcome is its next status", async () => {
    const gh = fakeGh();

    await hostOn(gh).finishDeployment({ id: "77", outcome: "failure" });

    expect(gh.args).toEqual([statusArgs("failure")]);
  });

  it("given an app with an address, when its deployment ends, then GitHub links to it", async () => {
    const gh = fakeGh();

    await hostOn(gh).finishDeployment({
      id: "77",
      outcome: "success",
      url: "https://acme-api.fly.dev",
    });

    expect(gh.args).toEqual([
      statusArgs("success", ["-f", "environment_url=https://acme-api.fly.dev"]),
    ]);
  });

  it("given an upload a person still approves, when its deployment ends, then GitHub shows a success that says what it waits for", async () => {
    const gh = fakeGh();

    await hostOn(gh).finishDeployment({
      id: "77",
      outcome: "success",
      awaits: `approve ${"x".repeat(200)}`,
    });

    const description = `Waits for you: approve ${"x".repeat(200)}`.slice(0, 140);
    expect(gh.args).toEqual([statusArgs("success", ["-f", `description=${description}`])]);
  });

  it.each([
    ["it is the newest status", "ACTIVE", [], "in-progress"],
    ["a later ship made it inactive", "INACTIVE", [{ state: "INACTIVE" }], "in-progress"],
    ["it was approved since", "ACTIVE", [{ state: "SUCCESS", description: null }], "success"],
    ["it was refused since", "FAILURE", [{ state: "FAILURE", description: null }], "failed"],
  ])(
    "given a success that waits for a person, when %s, then it reads as it stands",
    async (_when, state, since, status) => {
      const waiting = { state: "SUCCESS", description: "Waits for you: approve sdk" };
      const gh = fakeGh().seed(
        "api graphql",
        JSON.stringify({
          data: {
            repository: {
              d0: {
                nodes: [
                  {
                    databaseId: 1,
                    createdAt: "2026-12-07T08:00:00Z",
                    environment: "npm/production",
                    state,
                    commitOid: "ae08284",
                    ref: { name: "sdk@1.0.0" },
                    statuses: { nodes: [...since, waiting] },
                  },
                ],
              },
            },
          },
        }),
      );

      const [read] = await hostOn(gh).deployments(["npm/production"]);

      expect(read?.saved?.status).toBe(status);
    },
  );

  it("given a reason, when a deployment ends, then GitHub shows it as the status description", async () => {
    const gh = fakeGh();

    await hostOn(gh).finishDeployment({
      id: "77",
      outcome: "failure",
      description: "Refused on npm",
    });

    expect(gh.args).toEqual([statusArgs("failure", ["-f", "description=Refused on npm"])]);
  });
});

describe("reading what shipped pull requests link to", () => {
  const linkedPr = (number: number, url: string) => ({
    number,
    url,
    body: `body ${number}`,
    closingIssuesReferences: {
      nodes: [{ number: 7, repository: { name: "lib", owner: { login: "other" } } }],
    },
  });

  it("given several shipped PRs, when they are read, then one GitHub query fetches them all, each with its repository and the issues it closes", async () => {
    const gh = fakeGh().seed(
      "api graphql",
      JSON.stringify({
        data: {
          repository: {
            a0: linkedPr(12, "https://github.com/acme/app/pull/12"),
            a1: linkedPr(15, "https://github.com/acme/app/pull/15"),
          },
        },
      }),
    );

    const prs = await hostOn(gh).pullRequests([12, 15]);

    expect(prs).toEqual([
      {
        repository: "acme/app",
        number: 12,
        body: "body 12",
        closes: [{ repository: "other/lib", number: 7 }],
      },
      {
        repository: "acme/app",
        number: 15,
        body: "body 15",
        closes: [{ repository: "other/lib", number: 7 }],
      },
    ]);
    const [args = []] = gh.args;
    expect(args.slice(0, 7)).toEqual([
      "api",
      "graphql",
      "-F",
      "owner={owner}",
      "-F",
      "name={repo}",
      "-f",
    ]);
    const query = graphqlQuery(args);
    expect(query).toMatch(
      /^query\(\$owner: String!, \$name: String!\) \{ repository\(owner: \$owner, name: \$name\) \{ a0: pullRequest\(number: 12\) \{ number url body closingIssuesReferences\(first: 20\) .* a1: pullRequest\(number: 15\) \{ .* \} \}$/,
    );
  });

  it("given a shipped PR GitHub does not know, when it is read, then it fails naming that PR", async () => {
    const gh = fakeGh().seed(
      "api graphql",
      JSON.stringify({
        data: { repository: { a0: linkedPr(12, "https://github.com/acme/app/pull/12"), a1: null } },
      }),
    );

    await expect(hostOn(gh).pullRequests([12, 99])).rejects.toThrow("no pull request #99");
  });

  it("given issues and PRs across repositories, when their comments are read, then one GitHub query asks each repository and one that is gone has no comments", async () => {
    const gh = fakeGh().seed(
      "api graphql",
      JSON.stringify({
        data: {
          a0: { issueOrPullRequest: { comments: { nodes: [{ body: "one" }, { body: "two" }] } } },
          a1: { issueOrPullRequest: null },
        },
      }),
    );

    const comments = await hostOn(gh).comments([
      { repository: "acme/app", number: 12 },
      { repository: "other/lib", number: 7 },
    ]);

    expect(comments).toEqual([["one", "two"], []]);
    const [args = []] = gh.args;
    expect(args.slice(0, 3)).toEqual(["api", "graphql", "-f"]);
    const query = graphqlQuery(args);
    expect(query.startsWith('query { a0: repository(owner: "acme", name: "app") ')).toBe(true);
    expect(query).toContain(
      "{ issueOrPullRequest(number: 12) { ... on Issue { comments(last: 100) { nodes { body } } } ... on PullRequest { comments(last: 100) { nodes { body } } } } }",
    );
    expect(query).toContain(' a1: repository(owner: "other", name: "lib") ');
    expect(query.endsWith("} } } }")).toBe(true);
  });

  it("given an issue whose repository has no owner, when its comments are read, then GitHub is asked anyway instead of the release failing", async () => {
    const gh = fakeGh().seed("api graphql", '{"data":{"a0":{"issueOrPullRequest":null}}}');

    await hostOn(gh).comments([{ repository: "", number: 1 }]);

    expect(graphqlQuery(gh.args[0] ?? [])).toContain('a0: repository(owner: "", name: "")');
  });
});

describe("commenting on pull requests and issues", () => {
  it("given a PR with many comments, when shiplane updates its own comment there, then it reads every page to find it", async () => {
    const gh = fakeGh();

    await hostOn(gh).upsertComment({ on: PR, marker: "<!-- m -->", body: "b" });

    expect(gh.args[0]).toEqual([
      "api",
      "repos/{owner}/{repo}/issues/42/comments",
      "--paginate",
      "--jq",
      ".[] | {id, body}",
    ]);
  });

  it("given an issue in another repository, when a release comment is posted, then it goes to that repository's issue", async () => {
    const gh = fakeGh();

    await hostOn(gh).comment({ repository: "other/lib", number: 7 }, "Released");

    expect(gh.calls).toEqual([
      {
        how: "capture",
        command: "gh",
        args: ["api", "-X", "POST", "repos/other/lib/issues/7/comments", "-f", "body=Released"],
        cwd: ROOT,
        input: undefined,
      },
    ]);
  });
});
