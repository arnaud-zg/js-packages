import type { CodeHostPort, ServiceAdapter, Shell } from "shiplane/plugin";
import { deployRunTitle, deployState, z } from "shiplane/plugin";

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
const DeploymentsSchema = z.object({
  data: z.object({
    repository: z.object({
      deployments: z.object({
        nodes: z.array(
          z.object({
            environment: z.string().nullish(),
            state: z.string().nullish(),
            ref: z.object({ name: z.string() }).nullish(),
          }),
        ),
      }),
    }),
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
    deployments(environments: [${destinations.map((name) => JSON.stringify(name)).join(", ")}], first: 100, orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes { environment state ref { name } }
    }
  }
}`;

/** The task shiplane gives the deployments it opens, so it only ever closes its own. */
const SHIPLANE_TASK = "shiplane";

/** shiplane's recent deployments, each with its latest state and when it opened. */
const OWN_DEPLOYMENTS = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    deployments(first: 100, orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes { databaseId task createdAt state environment commitOid ref { name } }
    }
  }
}`;

const OwnDeploymentsSchema = z.object({
  data: z.object({
    repository: z.object({
      deployments: z.object({
        nodes: z.array(
          z.object({
            databaseId: z.number(),
            task: z.string().nullish(),
            createdAt: z.string(),
            state: z.string().nullish(),
            environment: z.string().nullish(),
            commitOid: z.string(),
            ref: z.object({ name: z.string() }).nullish(),
          }),
        ),
      }),
    }),
  }),
});

export const githubHost = (root: string, shell: Shell): CodeHostPort => {
  const { must, json } = ghCli({ root, shell });
  const graphql = (query: string, variables: string[] = []) =>
    json(["api", "graphql", ...variables, "-f", `query=${query}`]);
  /** A query on this repository: gh fills in its owner and name. */
  const repoQuery = (query: string) => graphql(query, ["-F", "owner={owner}", "-F", "name={repo}"]);
  /** A deployment's next state; GitHub shows the latest one, with its run link when given. */
  const deploymentStatus = async (id: string, state: string, logUrl?: string) => {
    await must([
      "api",
      `repos/{owner}/{repo}/deployments/${id}/statuses`,
      "--method",
      "POST",
      "-f",
      `state=${state}`,
      ...(logUrl ? ["-f", `log_url=${logUrl}`] : []),
    ]);
  };
  let lastPost = 0;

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
      ]);
      return toOpenPr(
        PrSchema.parse(await json(["pr", "view", head, "--json", "number,url,headRefOid"])),
      );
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
      const { data } = DeploymentsSchema.parse(await repoQuery(deploymentsQuery(destinations)));
      return data.repository.deployments.nodes.flatMap(({ environment, state, ref }) =>
        ref && state && environment && destinations.some((name) => name === environment)
          ? [{ title: deployRunTitle(ref.name, environment), state: deployState([state]) }]
          : [],
      );
    },
    startDeployment: async ({ ref, destination, logUrl }) => {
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
            }),
          ),
        ),
      );
      const id = String(created.id);
      await deploymentStatus(id, "in_progress", logUrl);
      return id;
    },
    finishDeployment: ({ id, outcome, logUrl }) => deploymentStatus(id, outcome, logUrl),
    closeAbandonedDeployments: async (before) => {
      const { data } = OwnDeploymentsSchema.parse(await repoQuery(OWN_DEPLOYMENTS));
      const abandoned = data.repository.deployments.nodes.filter(
        ({ task, state, createdAt }) =>
          task === SHIPLANE_TASK && state === "IN_PROGRESS" && new Date(createdAt) < before,
      );
      for (const { databaseId } of abandoned) await deploymentStatus(String(databaseId), "failure");
      return abandoned.map(({ ref, commitOid, environment }) => ({
        ref: ref?.name ?? commitOid,
        destination: environment ?? "",
      }));
    },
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
      await must(["api", "-X", method, endpoint, "-f", `body=${text}`]);
    },
    comment: async ({ repository, number }, body) => {
      const wait = lastPost + POST_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastPost = Date.now();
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
