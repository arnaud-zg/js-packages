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
  data: { i0: { issue: { id: "I7", state: "OPEN", projectItems: { nodes: [] } } } },
};

const Body = z.object({
  query: z.string().default(""),
  variables: z.record(z.string(), z.unknown()).default({}),
});

/** gh answering each GraphQL call by what its query asks, recording every call's body. */
const graphqlGh = () => {
  const bodies: { query: string; variables: Record<string, unknown> }[] = [];
  const reply = (query: string) => {
    if (query.includes("repositoryOwner")) return FIELD;
    if (query.includes("addProjectV2ItemById"))
      return { data: { addProjectV2ItemById: { item: { id: "ITEM7" } } } };
    if (query.includes("issue(number")) return ISSUE_OFF_BOARD;
    return { data: {} };
  };
  const shell: Shell = {
    capture: (_command, args, options) => {
      const body = Body.parse(JSON.parse(options?.input ?? "{}"));
      if (args[0] === "api") bodies.push(body);
      return Promise.resolve({
        status: 0,
        stdout: JSON.stringify(reply(body.query)),
        stderr: "",
      });
    },
    attach: () => Promise.resolve(0),
    env: () => undefined,
  };
  return { shell, bodies };
};

const open = (shell: Shell) => gitHubProject({ board: "acme/1" }).create({ root: "/repo", shell });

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
});
