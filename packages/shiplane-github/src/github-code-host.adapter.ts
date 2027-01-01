import type { CodeHostPort, Deploy, DeployStatus, ServiceAdapter, Shell } from "shiplane/plugin";
import { deployRunTitle, deployState, readDetails, z } from "shiplane/plugin";

import { GH_REQUIREMENT, ghCli, sleep } from "./gh-cli";

const OpenPrsSchema = z.array(
  z.object({
    number: z.number(),
    url: z.string(),
    headRefName: z.string(),
    headRefOid: z.string(),
  }),
);
const PrSchema = z.object({ number: z.number(), url: z.string(), headRefOid: z.string() });
const IssueCommentSchema = z.object({ id: z.number(), body: z.string() });
const toOpenPr = ({ number, url, headRefOid }: z.infer<typeof PrSchema>) => ({
  number,
  url,
  head: headRefOid,
});
const PrStateSchema = z.object({ state: z.enum(["OPEN", "MERGED", "CLOSED"]) });
const MergeableSchema = z.object({ mergeable: z.enum(["MERGEABLE", "CONFLICTING", "UNKNOWN"]) });
// GitHub computes mergeability after a push to the base: UNKNOWN until then.
const MERGEABLE_TRIES = 5;
const MERGEABLE_GAP_MS = 3000;
// Off by default in a repository, whatever the workflow's own permissions say.
const ACTIONS_MAY_NOT = /GitHub Actions is not permitted to create/i;
const RunPrsSchema = z.object({ can_approve_pull_request_reviews: z.boolean() });
/** The token a workflow gives shiplane's action, when it gives one. */
const GIVEN_TOKEN = /^[ \t]+github-token:[ \t]*(\S.*)$/m;
/** GitHub's own token, which the setting holds back; an App's or a person's is not. */
const GITHUBS_OWN = /\b(?:secrets\.GITHUB_TOKEN|github\.token)\b/i;
const METHOD = { MERGE: "--merge", SQUASH: "--squash", REBASE: "--rebase" } as const;
const RepoMergeSchema = z.object({
  data: z.object({
    repository: z.object({
      mergeCommitAllowed: z.boolean(),
      squashMergeAllowed: z.boolean(),
      rebaseMergeAllowed: z.boolean(),
      viewerDefaultMergeMethod: z.enum(["MERGE", "SQUASH", "REBASE"]),
    }),
  }),
});
const ReleaseListSchema = z.array(z.object({ tagName: z.string() }));
const RepoSchema = z.object({ url: z.string() });
const EndedPrSchema = z.object({
  state: z.enum(["OPEN", "MERGED", "CLOSED"]),
  closedAt: z.string().nullish(),
  baseRefName: z.string().nullish(),
  mergeCommit: z.object({ oid: z.string() }).nullish(),
});
const DeploymentSchema = z.object({
  databaseId: z.number(),
  createdAt: z.string(),
  environment: z.string().nullish(),
  state: z.string().nullish(),
  commitOid: z.string(),
  payload: z.string().nullish(),
  ref: z.object({ name: z.string() }).nullish(),
  statuses: z
    .object({
      nodes: z.array(
        z.object({
          state: z.string(),
          description: z.string().nullish(),
          logUrl: z.string().nullish(),
        }),
      ),
    })
    .nullish(),
});
// One alias per destination: a busy one never pushes another's records out of the answer.
const DeploymentsSchema = z.object({
  data: z.object({
    repository: z.record(z.string(), z.object({ nodes: z.array(DeploymentSchema) })),
  }),
});
const LinkedPrSchema = z.object({
  number: z.number(),
  url: z.string(),
  body: z.string(),
  closingIssuesReferences: z.object({
    nodes: z.array(
      z.object({
        number: z.number(),
        repository: z.object({ name: z.string(), owner: z.object({ login: z.string() }) }),
      }),
    ),
  }),
});
const CommentsSchema = z.object({
  comments: z.object({ nodes: z.array(z.object({ body: z.string() })) }),
});
// GraphQL answers aliases in the order they were asked, so Object.values reads them back in order.
const PullRequestsSchema = z.object({
  data: z.object({ repository: z.record(z.string(), LinkedPrSchema.nullable()) }),
});
const IssueCommentsSchema = z.object({
  data: z.record(z.string(), z.object({ issueOrPullRequest: CommentsSchema.nullable() })),
});
// GitHub asks for a second between content-creating calls, or its secondary rate limit trips.
const POST_GAP_MS = 1000;
const LINKED_PR_FIELDS = `number url body closingIssuesReferences(first: 20) { nodes { number repository { name owner { login } } } }`;
const COMMENT_FIELDS = `comments(last: 100) { nodes { body } }`;
// The method GitHub's merge button preselects: the viewer's last one, or the repository default.
const MERGE_QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed viewerDefaultMergeMethod
  }
}`;
/** GitHub names a deployment's destination its environment. */
const deploymentsQuery = (
  destinations: readonly string[],
) => `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    ${destinations
      .map(
        (name, index) =>
          `d${index}: deployments(environments: [${JSON.stringify(name)}], first: 100, orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes { databaseId createdAt environment state commitOid payload ref { name } statuses(first: 10) { nodes { state description logUrl } } }
    }`,
      )
      .join("\n    ")}
  }
}`;

/** The task shiplane gives the deployments it opens. */
const SHIPLANE_TASK = "shiplane";

const STATUSES: Record<Deploy["state"], DeployStatus> = {
  running: "in-progress",
  done: "success",
  none: "failed",
};

/** How the status of an upload a person still approves starts: a success on GitHub, not out yet. */
const WAITS = "Waits for you: ";
/** GitHub refuses a longer status description. */
const DESCRIPTION_MAX = 140;

/** GitHub hands a payload back as JSON, at times as JSON text inside JSON. */
const payloadOf = (payload: string | null | undefined): unknown => {
  if (!payload) return null;
  try {
    const once: unknown = JSON.parse(payload);
    return typeof once === "string" ? JSON.parse(once) : once;
  } catch {
    return null;
  }
};

const savedDeploy = (node: z.infer<typeof DeploymentSchema>): Deploy[] => {
  const { environment, state } = node;
  // Newest first. A later ship may mark this one inactive, which says nothing of how it went.
  const latest = node.statuses?.nodes.find((status) => status.state !== "INACTIVE");
  const details = readDetails(payloadOf(node.payload));
  // A try ships a commit, not a tag: GitHub then names no ref.
  const ref = node.ref?.name ?? (details ? node.commitOid : null);
  // No state: GitHub is still writing it, or whoever opened it never said more.
  if (!ref || !environment || !state) return [];
  const waits = latest?.state === "SUCCESS" && latest.description?.startsWith(WAITS) === true;
  const read = waits ? "running" : deployState([state]);
  return [
    {
      title: deployRunTitle(ref, environment),
      state: read,
      saved: {
        id: String(node.databaseId),
        ref,
        destination: environment,
        commit: node.commitOid,
        status: STATUSES[read],
        at: node.createdAt,
        ...(latest?.logUrl ? { logUrl: latest.logUrl } : {}),
        details,
      },
    },
  ];
};

export const githubHost = (root: string, shell: Shell): CodeHostPort => {
  const { must, json } = ghCli({ root, shell });
  const graphql = (query: string, variables: string[] = []) =>
    json(["api", "graphql", ...variables, "-f", `query=${query}`]);
  /** A query on this repository: gh fills in its owner and name. */
  const repoQuery = (query: string) => graphql(query, ["-F", "owner={owner}", "-F", "name={repo}"]);
  /**
   * A deployment's next state; GitHub shows the latest one, with its run link, why, and the address
   * its "View deployment" button opens, when given.
   */
  const deploymentStatus = async (
    id: string,
    state: string,
    { logUrl, description, url }: { logUrl?: string; description?: string; url?: string } = {},
  ) => {
    await must([
      "api",
      `repos/{owner}/{repo}/deployments/${id}/statuses`,
      "--method",
      "POST",
      "-f",
      `state=${state}`,
      ...(logUrl ? ["-f", `log_url=${logUrl}`] : []),
      ...(description ? ["-f", `description=${description}`] : []),
      ...(url ? ["-f", `environment_url=${url}`] : []),
    ]);
  };
  /** How to let GitHub Actions open pull requests, with the page's address when gh can give it. */
  const tickTheBox = async () => {
    const page = await json(["repo", "view", "--json", "url"])
      .then((repo) => `${RepoSchema.parse(repo).url}/settings/actions`)
      .catch(() => "Settings, Actions, General");
    return `tick "Allow GitHub Actions to create and approve pull requests" in ${page}`;
  };
  let lastPost = 0;
  /** Waits until GitHub takes another comment, posted or edited. */
  const commentTurn = async () => {
    const wait = lastPost + POST_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastPost = Date.now();
  };

  return {
    label: "GitHub",
    closeLine: ({ number }) => `gh pr close ${number}`,
    checkoutLine: ({ number }) => `gh pr checkout ${number}`,
    openPrsFrom: async (branchPrefix) => {
      const prs = OpenPrsSchema.parse(
        await json([
          "pr",
          "list",
          "--state",
          "open",
          "--limit",
          "100",
          "--json",
          "number,url,headRefName,headRefOid",
        ]),
      );
      return prs
        .filter(({ headRefName }) => headRefName.startsWith(branchPrefix))
        .map(toOpenPr)
        .sort((left, right) => left.number - right.number);
    },
    createPr: async ({ base, head, title, body, labels = [] }) => {
      // gh refuses a PR with a label the repository lacks, so each is made first.
      for (const label of labels) {
        await must(["label", "create", label, "--color", "ededed"]).catch((error: unknown) => {
          if (!(error instanceof Error && /already exists/i.test(error.message))) throw error;
        });
      }
      await must([
        "pr",
        "create",
        "--base",
        base,
        "--head",
        head,
        "--title",
        title,
        "--body",
        body,
        ...labels.flatMap((label) => ["--label", label]),
      ]).catch(async (error: unknown) => {
        if (!(error instanceof Error && ACTIONS_MAY_NOT.test(error.message))) throw error;
        throw new Error(`GitHub Actions may not open pull requests here: ${await tickTheBox()}`);
      });
      return toOpenPr(
        PrSchema.parse(await json(["pr", "view", head, "--json", "number,url,headRefOid"])),
      );
    },
    toLetRunsOpenPrs: async (workflow) => {
      const given = GIVEN_TOKEN.exec(workflow)?.[1];
      if (given && !GITHUBS_OWN.test(given)) return null;
      const setting = await json(["api", "repos/{owner}/{repo}/actions/permissions/workflow"]);
      return RunPrsSchema.parse(setting).can_approve_pull_request_reviews ? null : tickTheBox();
    },
    closePr: async (pr, comment) => {
      await must(["pr", "close", String(pr.number), "--comment", comment]);
    },
    prState: async (pr) =>
      PrStateSchema.parse(await json(["pr", "view", String(pr.number), "--json", "state"])).state,
    conflicts: async (pr) => {
      for (let attempt = 1; ; attempt++) {
        const { mergeable } = MergeableSchema.parse(
          await json(["pr", "view", String(pr.number), "--json", "mergeable"]),
        );
        if (mergeable !== "UNKNOWN" || attempt >= MERGEABLE_TRIES)
          return mergeable === "CONFLICTING";
        await sleep(MERGEABLE_GAP_MS);
      }
    },
    mergeMethods: async () => {
      const { repository } = RepoMergeSchema.parse(await repoQuery(MERGE_QUERY)).data;
      const allowed = [
        repository.mergeCommitAllowed && METHOD.MERGE,
        repository.squashMergeAllowed && METHOD.SQUASH,
        repository.rebaseMergeAllowed && METHOD.REBASE,
      ].filter((method) => method !== false);
      return { allowed, preselected: METHOD[repository.viewerDefaultMergeMethod] };
    },
    merge: async (pr, method) => {
      await shell.attach("gh", ["pr", "merge", String(pr.number), method], { cwd: root });
    },
    mergeUnattended: async (pr, method) => {
      const { status, stderr } = await shell.capture(
        "gh",
        ["pr", "merge", String(pr.number), method],
        { cwd: root },
      );
      if (status === 0) return null;
      // gh says why on its first line, then how to go around the branch rules, which nobody wants here.
      const [why = ""] = stderr.trim().split("\n");
      return why.replace(/^X\s+/, "") || `gh pr merge exited with ${status}`;
    },
    showDiff: async (pr) => {
      await shell.attach("gh", ["pr", "diff", String(pr.number)], { cwd: root });
    },
    openInBrowser: async (pr) => {
      await shell.capture("gh", ["pr", "view", String(pr.number), "--web"], { cwd: root });
    },
    releasedTags: async () =>
      new Set(
        ReleaseListSchema.parse(
          await json(["release", "list", "--limit", "200", "--json", "tagName"]),
        ).map(({ tagName }) => tagName),
      ),
    createRelease: async (tag, notes, latest, previous) => {
      const compare = previous
        ? `\n\n**Full Changelog**: ${RepoSchema.parse(await json(["repo", "view", "--json", "url"])).url}/compare/${previous}...${tag}`
        : "";
      await must([
        "release",
        "create",
        tag,
        "--verify-tag",
        "--title",
        tag,
        "--notes",
        `${notes}${compare}`,
        ...(latest ? [] : ["--latest=false"]),
      ]);
    },
    deployments: async (destinations) => {
      if (destinations.length === 0) return [];
      const { data } = DeploymentsSchema.parse(await repoQuery(deploymentsQuery(destinations)));
      // GitHub sorts each destination on its own: a step's old name would come before its new one.
      return Object.values(data.repository)
        .flatMap(({ nodes }) => nodes)
        .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
        .flatMap(savedDeploy);
    },
    startDeployment: async ({ ref, destination, logUrl, details }) => {
      const created = z.object({ id: z.number() }).parse(
        JSON.parse(
          await must(
            ["api", "repos/{owner}/{repo}/deployments", "--method", "POST", "--input", "-"],
            JSON.stringify({
              ref,
              environment: destination,
              task: SHIPLANE_TASK,
              auto_merge: false,
              required_contexts: [],
              ...(details ? { payload: details } : {}),
            }),
          ),
        ),
      );
      const id = String(created.id);
      await deploymentStatus(id, "in_progress", logUrl ? { logUrl } : {});
      return id;
    },
    finishDeployment: ({ id, outcome, awaits, ...shown }) =>
      deploymentStatus(id, outcome, {
        ...shown,
        ...(awaits ? { description: `${WAITS}${awaits}`.slice(0, DESCRIPTION_MAX) } : {}),
      }),
    resumeDeployment: ({ id, ...shown }) => deploymentStatus(id, "in_progress", shown),
    pullRequests: async (numbers) => {
      const fields = numbers.map(
        (number, index) => `a${index}: pullRequest(number: ${number}) { ${LINKED_PR_FIELDS} }`,
      );
      const { data } = PullRequestsSchema.parse(
        await repoQuery(
          `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join(" ")} } }`,
        ),
      );
      return Object.values(data.repository).map((pr, index) => {
        if (!pr) throw new Error(`no pull request #${numbers[index]}`);
        return {
          repository: new URL(pr.url).pathname.split("/").slice(1, 3).join("/"),
          number: pr.number,
          body: pr.body,
          closes: pr.closingIssuesReferences.nodes.map(({ number: issue, repository }) => ({
            repository: `${repository.owner.login}/${repository.name}`,
            number: issue,
          })),
        };
      });
    },
    comments: async (refs) => {
      const fields = refs.map(({ repository, number }, index) => {
        const [owner = "", name = ""] = repository.split("/");
        return `a${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { issueOrPullRequest(number: ${number}) { ... on Issue { ${COMMENT_FIELDS} } ... on PullRequest { ${COMMENT_FIELDS} } } }`;
      });
      const { data } = IssueCommentsSchema.parse(await graphql(`query { ${fields.join(" ")} }`));
      return Object.values(data).map(
        ({ issueOrPullRequest }) =>
          issueOrPullRequest?.comments.nodes.map(({ body }) => body) ?? [],
      );
    },
    prForBranch: async (branch) => {
      const [pr] = z
        .array(PrSchema)
        .parse(
          await json([
            "pr",
            "list",
            "--head",
            branch,
            "--state",
            "open",
            "--limit",
            "1",
            "--json",
            "number,url,headRefOid",
          ]),
        );
      return pr ? toOpenPr(pr) : null;
    },
    endedPr: async (branch) => {
      const [pr] = z
        .array(EndedPrSchema)
        .parse(
          await json([
            "pr",
            "list",
            "--head",
            branch,
            "--state",
            "all",
            "--limit",
            "1",
            "--json",
            "state,closedAt,baseRefName,mergeCommit",
          ]),
        );
      if (!pr?.closedAt || pr.state === "OPEN") return null;
      return {
        how: pr.state === "MERGED" ? "merged" : "closed",
        at: pr.closedAt,
        ...(pr.baseRefName ? { into: pr.baseRefName } : {}),
        ...(pr.mergeCommit ? { commit: pr.mergeCommit.oid } : {}),
      };
    },
    upsertComment: async ({ on, marker, body }) => {
      // One JSON object per line: --paginate joins pages, --jq keeps each comment parseable.
      const listed = await must([
        "api",
        `repos/{owner}/{repo}/issues/${on.number}/comments`,
        "--paginate",
        "--jq",
        ".[] | {id, body}",
      ]);
      const found = listed
        .split("\n")
        .filter(Boolean)
        .map((line) => IssueCommentSchema.parse(JSON.parse(line)))
        .find((comment) => comment.body.includes(marker));
      const [method, endpoint] = found
        ? ["PATCH", `repos/{owner}/{repo}/issues/comments/${found.id}`]
        : ["POST", `repos/{owner}/{repo}/issues/${on.number}/comments`];
      const text = typeof body === "function" ? body(found?.body ?? null) : body;
      await commentTurn();
      await must(["api", "-X", method, endpoint, "-f", `body=${text}`]);
    },
    comment: async ({ repository, number }, body) => {
      await commentTurn();
      // The issues endpoint, not `gh issue comment`: it takes pull request numbers too.
      await must([
        "api",
        "-X",
        "POST",
        `repos/${repository}/issues/${number}/comments`,
        "-f",
        `body=${body}`,
      ]);
    },
  };
};

export type GitHubCodeHostAdapter = ServiceAdapter<CodeHostPort>;

/** Pull requests, comments, release notes and deploy records through the gh CLI. */
export const gitHubCodeHost = (): GitHubCodeHostAdapter => ({
  name: "github",
  requirements: () => [GH_REQUIREMENT],
  create: ({ root, shell }) => githubHost(root, shell),
});
