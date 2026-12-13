import type { Shell } from "shiplane/plugin";
import { z } from "shiplane";
import { describe, expect, it } from "vitest";

import { gitHubProject } from "../github-project.adapter";

const FIELD = {
  data: {
    repositoryOwner: {
      projectV2: {
        id: "P1",
        field: {
          id: "F1",
          options: [
            { id: "o1", name: "Review", color: "PINK", description: "On preview, check it" },
            { id: "o2", name: "Done", color: "PURPLE", description: "Live, the issue closes" },
          ],
        },
      },
    },
  },
};

const ISSUE_OFF_BOARD = {
  data: {
    i0: {
      issue: {
        id: "I7",
        state: "OPEN",
        status: { name: "In progress" },
        projectItems: { nodes: [] },
      },
    },
  },
};

const Body = z.object({
  query: z.string().default(""),
  variables: z.record(z.string(), z.unknown()).default({}),
});

/** gh answering each GraphQL call by what its query asks, recording every call's body. */
const graphqlGh = () => {
  const bodies: { query: string; variables: Record<string, unknown> }[] = [];
  const tokens: (string | undefined)[] = [];
  const reply = (query: string) => {
    if (query.includes("repositoryOwner")) return FIELD;
    if (query.includes("planningStatuses")) {
      return {
        data: {
          repository: {
            planningStatuses: {
              nodes: [
                { id: "IS_progress", name: "In progress" },
                { id: "IS_review", name: "In review" },
              ],
            },
          },
        },
      };
    }
    if (query.includes("addProjectV2ItemById"))
      return { data: { addProjectV2ItemById: { item: { id: "ITEM7" } } } };
    if (query.includes("issue(number")) return ISSUE_OFF_BOARD;
    return { data: {} };
  };
  const shell: Shell = {
    capture: (_command, args, options) => {
      const body = Body.parse(JSON.parse(options?.input ?? "{}"));
      if (args[0] === "api") bodies.push(body);
      tokens.push(options?.env?.GH_TOKEN);
      return Promise.resolve({
        status: 0,
        stdout: JSON.stringify(reply(body.query)),
        stderr: "",
      });
    },
    attach: () => Promise.resolve(0),
    env: () => undefined,
  };
  return { shell, bodies, tokens };
};

const open = (shell: Shell, token?: string) =>
  gitHubProject({ board: "acme/1", token }).create({ root: "/repo", shell });

describe("a GitHub project through gh", () => {
  it("given the project's Status field, when its statuses are read, then each option comes back with its id and a lowercase color", async () => {
    const { shell } = graphqlGh();

    expect(await open(shell).statuses()).toEqual([
      { id: "o1", name: "Review", color: "pink", description: "On preview, check it" },
      { id: "o2", name: "Done", color: "purple", description: "Live, the issue closes" },
    ]);
  });

  it("given statuses to write, when written, then the kept options carry their id and GitHub's uppercase color", async () => {
    const { shell, bodies } = graphqlGh();

    await open(shell).writeStatuses([
      { id: "o1", name: "Review", color: "pink", description: "On preview, check it" },
      { name: "Approved", color: "green", description: "Waiting for the promote" },
    ]);

    expect(bodies.at(-1)?.variables).toEqual({
      field: "F1",
      options: [
        { id: "o1", name: "Review", color: "PINK", description: "On preview, check it" },
        { name: "Approved", color: "GREEN", description: "Waiting for the promote" },
      ],
    });
  });

  it("given an issue not on the board, when it moves, then it is added first and its item gets the status", async () => {
    const { shell, bodies } = graphqlGh();

    await open(shell).move({ repository: "acme/app", number: 7 }, "o2");

    expect(bodies.at(-2)?.variables).toEqual({ project: "P1", content: "I7" });
    expect(bodies.at(-1)?.variables).toEqual({
      project: "P1",
      item: "ITEM7",
      field: "F1",
      option: "o2",
    });
  });

  it("given an issue off the board, when it is read, then it comes back open, with no column and GitHub's own status", async () => {
    const { shell } = graphqlGh();

    expect(await open(shell).issues([{ repository: "acme/app", number: 7 }])).toEqual([
      {
        issue: { repository: "acme/app", number: 7 },
        open: true,
        status: null,
        issueStatus: "In progress",
      },
    ]);
  });

  it("given an issue, when its status is set by name, then GitHub's status with that name is set on it", async () => {
    const { shell, bodies } = graphqlGh();

    await open(shell).setIssueStatus({ repository: "acme/app", number: 7 }, "In review");

    expect(bodies.at(-2)?.variables).toEqual({ owner: "acme", name: "app" });
    expect(bodies.at(-1)?.variables).toEqual({ issue: "I7", status: "IS_review" });
  });

  it("given a status the repository does not have, when it is set, then it says the ones there are and sets nothing", async () => {
    const { shell, bodies } = graphqlGh();

    await expect(
      open(shell).setIssueStatus({ repository: "acme/app", number: 7 }, "Reviewing"),
    ).rejects.toThrow("no issue status Reviewing on acme/app: In progress, In review");
    expect(bodies.some(({ query }) => query.includes("setIssueStatus"))).toBe(false);
  });
});

describe("a GitHub project signed in with a project token, as on a CI runner", () => {
  it("given a token, when an issue moves and closes, then every gh call carries it as GH_TOKEN", async () => {
    const { shell, tokens } = graphqlGh();
    const board = open(shell, "ghp_project");

    await board.move({ repository: "acme/app", number: 7 }, "o2");
    await board.close({ repository: "acme/app", number: 7 });

    expect(tokens.length).toBeGreaterThan(0);
    expect(new Set(tokens)).toEqual(new Set(["ghp_project"]));
  });

  it("given no token, when an issue moves, then gh uses its own sign-in", async () => {
    const { shell, tokens } = graphqlGh();

    await open(shell).move({ repository: "acme/app", number: 7 }, "o2");

    expect(new Set(tokens)).toEqual(new Set([undefined]));
  });

  it("given a token, when shiplane checks the project can be written, then the check runs with it", () => {
    const [, write] =
      gitHubProject({ board: "acme/1", token: "ghp_project" }).requirements?.() ?? [];

    expect(write && "env" in write.check ? write.check.env : undefined).toEqual({
      GH_TOKEN: "ghp_project",
    });
  });

  it("given a ship workflow, when shiplane reads what the project needs, then it asks the workflow to pass SHIPLANE_PROJECT_TOKEN", () => {
    const [, write] = gitHubProject({ board: "acme/1" }).requirements?.() ?? [];

    expect(write?.secrets).toEqual(["SHIPLANE_PROJECT_TOKEN"]);
  });
});
