import type { IssueRef, ServiceAdapter, Shell } from "shiplane/plugin";
import { z } from "shiplane";

import type {
  BoardIssue,
  MentioningPr,
  ProjectBoardPort,
  StatusOption,
} from "./project-board.port";
import { GH_REQUIREMENT, ghCli } from "./gh-cli";
import { STATUS_COLORS } from "./project-board.port";

const Color = z
  .string()
  .transform((color) => color.toLowerCase())
  .pipe(z.enum(STATUS_COLORS));

const FieldSchema = z.object({
  data: z.object({
    repositoryOwner: z.object({
      projectV2: z.object({
        id: z.string(),
        field: z.object({
          id: z.string(),
          options: z.array(
            z.object({ id: z.string(), name: z.string(), color: Color, description: z.string() }),
          ),
        }),
      }),
    }),
  }),
});

const IssueSchema = z.object({
  id: z.string(),
  state: z.enum(["OPEN", "CLOSED"]),
  status: z.object({ name: z.string() }).nullable().optional(),
  projectItems: z.object({
    nodes: z.array(
      z.object({
        id: z.string(),
        project: z.object({ id: z.string() }),
        fieldValueByName: z.object({ optionId: z.string().optional() }).nullable(),
      }),
    ),
  }),
});

const IssuesSchema = z.object({
  data: z.record(z.string(), z.object({ issue: IssueSchema.nullable() })),
});

const SearchSchema = z.object({
  data: z.object({
    search: z.object({
      nodes: z.array(
        z.union([
          z.object({
            number: z.number(),
            url: z.string(),
            body: z.string(),
            merged: z.boolean(),
            closingIssuesReferences: z.object({
              nodes: z.array(
                z.object({
                  number: z.number(),
                  repository: z.object({
                    name: z.string(),
                    owner: z.object({ login: z.string() }),
                  }),
                }),
              ),
            }),
          }),
          z.object({}),
        ]),
      ),
    }),
  }),
});

const PlanningStatusesSchema = z.object({
  data: z.object({
    repository: z.object({
      planningStatuses: z.object({
        nodes: z.array(z.object({ id: z.string(), name: z.string() })),
      }),
    }),
  }),
});

const AddedSchema = z.object({
  data: z.object({ addProjectV2ItemById: z.object({ item: z.object({ id: z.string() }) }) }),
});

const FIELD_QUERY = `query($owner: String!, $number: Int!) { repositoryOwner(login: $owner) { ... on ProjectV2Owner { projectV2(number: $number) { id field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name color description } } } } } } }`;

const ISSUE_FIELDS = `id state status { name } projectItems(first: 50) { nodes { id project { id } fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { optionId } } } }`;

const PR_FIELDS = `number url body merged closingIssuesReferences(first: 20) { nodes { number repository { name owner { login } } } }`;

const repositoryOf = (url: string) => new URL(url).pathname.split("/").slice(1, 3).join("/");

/** A GitHub project, through gh: its Status field, its items and the issues on it. */
const githubProject = (
  board: string,
  root: string,
  shell: Shell,
  token: string | undefined,
): ProjectBoardPort => {
  const gh = ghCli({ root, shell, token });
  const [owner = "", number = ""] = board.split("/");
  const graphql = (query: string, variables: Record<string, unknown> = {}) =>
    gh.must(["api", "graphql", "--input", "-"], JSON.stringify({ query, variables }));
  let field: Promise<z.output<typeof FieldSchema>["data"]["repositoryOwner"]["projectV2"]> | null =
    null;
  const project = () => {
    field ??= graphql(FIELD_QUERY, { owner, number: Number(number) }).then(
      (text) => FieldSchema.parse(JSON.parse(text)).data.repositoryOwner.projectV2,
    );
    return field;
  };
  const read = async (refs: readonly IssueRef[]) => {
    const { id: projectId } = await project();
    const fields = refs.map(({ repository, number: issue }, index) => {
      const [name = "", repo = ""] = repository.split("/");
      return `i${index}: repository(owner: ${JSON.stringify(name)}, name: ${JSON.stringify(repo)}) { issue(number: ${issue}) { ${ISSUE_FIELDS} } }`;
    });
    const { data } = IssuesSchema.parse(JSON.parse(await graphql(`query { ${fields.join(" ")} }`)));
    return refs.map((ref, index) => {
      const issue = data[`i${index}`]?.issue;
      if (!issue) throw new Error(`no issue ${ref.repository}#${ref.number}`);
      const item = issue.projectItems.nodes.find((node) => node.project.id === projectId);
      return { ref, issue, item };
    });
  };
  return {
    statuses: async (): Promise<StatusOption[]> => (await project()).field.options,
    writeStatuses: async (options) => {
      const { field: status } = await project();
      await graphql(
        `
          mutation ($field: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) {
            updateProjectV2Field(input: { fieldId: $field, singleSelectOptions: $options }) {
              projectV2Field {
                ... on ProjectV2SingleSelectField {
                  id
                }
              }
            }
          }
        `,
        {
          field: status.id,
          options: options.map(({ id, name, color, description }) => ({
            ...(id ? { id } : {}),
            name,
            color: color.toUpperCase(),
            description,
          })),
        },
      );
      field = null;
    },
    issues: async (refs): Promise<BoardIssue[]> =>
      (await read(refs)).map(({ ref, issue, item }) => ({
        issue: ref,
        open: issue.state === "OPEN",
        status: item?.fieldValueByName?.optionId ?? null,
        issueStatus: issue.status?.name ?? null,
      })),
    move: async (issue, status) => {
      const { id: projectId, field: statusField } = await project();
      const [found] = await read([issue]);
      if (!found) return;
      const itemId =
        found.item?.id ??
        AddedSchema.parse(
          JSON.parse(
            await graphql(
              `
                mutation ($project: ID!, $content: ID!) {
                  addProjectV2ItemById(input: { projectId: $project, contentId: $content }) {
                    item {
                      id
                    }
                  }
                }
              `,
              { project: projectId, content: found.issue.id },
            ),
          ),
        ).data.addProjectV2ItemById.item.id;
      await graphql(
        `
          mutation ($project: ID!, $item: ID!, $field: ID!, $option: String!) {
            updateProjectV2ItemFieldValue(
              input: {
                projectId: $project
                itemId: $item
                fieldId: $field
                value: { singleSelectOptionId: $option }
              }
            ) {
              projectV2Item {
                id
              }
            }
          }
        `,
        { project: projectId, item: itemId, field: statusField.id, option: status },
      );
    },
    setIssueStatus: async (issue, name) => {
      const [found] = await read([issue]);
      if (!found) return;
      const [owner = "", repo = ""] = issue.repository.split("/");
      const { nodes } = PlanningStatusesSchema.parse(
        JSON.parse(
          await graphql(
            `
              query ($owner: String!, $name: String!) {
                repository(owner: $owner, name: $name) {
                  planningStatuses(first: 50) {
                    nodes {
                      id
                      name
                    }
                  }
                }
              }
            `,
            { owner, name: repo },
          ),
        ),
      ).data.repository.planningStatuses;
      const status = nodes.find((node) => node.name === name);
      if (!status) {
        throw new Error(
          `no issue status ${name} on ${issue.repository}: ${nodes.map((node) => node.name).join(", ")}`,
        );
      }
      await graphql(
        `
          mutation ($issue: ID!, $status: ID!) {
            setIssueStatus(input: { issueId: $issue, statusId: $status }) {
              issue {
                id
              }
            }
          }
        `,
        { issue: found.issue.id, status: status.id },
      );
    },
    close: async ({ repository, number: issue }) => {
      await gh.must(["issue", "close", String(issue), "--repo", repository]);
    },
    pullRequestsNaming: async ({ repository, number: issue }): Promise<MentioningPr[]> => {
      const { data } = SearchSchema.parse(
        JSON.parse(
          await graphql(
            `query($search: String!) { search(query: $search, type: ISSUE, first: 50) { nodes { ... on PullRequest { ${PR_FIELDS} } } } }`,
            { search: `repo:${repository} is:pr "#${issue}"` },
          ),
        ),
      );
      return data.search.nodes.flatMap((node) =>
        "number" in node
          ? [
              {
                repository: repositoryOf(node.url),
                number: node.number,
                body: node.body,
                merged: node.merged,
                closes: node.closingIssuesReferences.nodes.map((closed) => ({
                  repository: `${closed.repository.owner.login}/${closed.repository.name}`,
                  number: closed.number,
                })),
              },
            ]
          : [],
      );
    },
  };
};

/** The variable holding a token that can write the project where gh's own sign-in cannot: a CI runner. */
export const PROJECT_TOKEN_VARIABLE = "SHIPLANE_PROJECT_TOKEN";

/**
 * A GitHub project through gh: gh's own sign-in with the project scope, or `token` when given, such
 * as a classic token with the project scope on a CI runner.
 */
export const gitHubProject = ({
  board,
  token,
}: {
  board: string;
  token?: string | undefined;
}): ServiceAdapter<ProjectBoardPort> => {
  const [owner = "", number = ""] = board.split("/");
  return {
    name: "github-project",
    options: { board },
    requirements: () => [
      GH_REQUIREMENT,
      {
        label: `gh can write project ${board}`,
        check: {
          command: "gh",
          args: ["project", "view", number, "--owner", owner, "--format", "json"],
          ...(token ? { env: { GH_TOKEN: token } } : {}),
        },
        fix: { command: "gh", args: ["auth", "refresh", "--scopes", "project"] },
        optional: true,
        // What a runner moves the board with: the workflow passes it, as GH_TOKEN for gh.
        secrets: [PROJECT_TOKEN_VARIABLE],
      },
    ],
    create: ({ root, shell }) => githubProject(board, root, shell, token),
  };
};
