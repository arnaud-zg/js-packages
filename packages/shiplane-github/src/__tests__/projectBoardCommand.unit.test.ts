import { describe, expect, it } from "vitest";

import { runBoardCommand } from "../project-board.command";
import { projectBoardFake } from "./project-board.fake";

const STATUSES = {
  review: { label: "Review", color: "pink", means: "On preview, check it" },
  done: { label: "Done", color: "purple", means: "Live, the issue closes", was: "Accepted" },
} as const;

const setUp = () =>
  projectBoardFake({
    options: [
      { id: "o-review", name: "Review", color: "pink", description: "On preview, check it" },
      { id: "o-accepted", name: "Accepted", color: "green", description: "Both reviews passed" },
    ],
  });

describe("shiplane-project-board", () => {
  it("given a board that differs, when check runs, then it lists what differs, writes nothing and exits 1", async () => {
    const board = setUp();
    const lines: string[] = [];

    const status = await runBoardCommand({
      verb: "check",
      board: "acme/1",
      statuses: STATUSES,
      project: board.port,
      print: (line) => lines.push(line),
    });

    expect(status).toBe(1);
    expect(lines).toEqual([
      "acme/1 statuses differ from the config:",
      "  ~ rename Accepted to Done",
      "  ~ Done: green to purple",
      "  ~ Done: means Live, the issue closes",
    ]);
    expect(board.writes).toEqual([]);
  });

  it("given a board that differs, when sync runs, then it writes the config's statuses keeping each id, and a check then passes", async () => {
    const board = setUp();
    const run = (verb: string) =>
      runBoardCommand({
        verb,
        board: "acme/1",
        statuses: STATUSES,
        project: board.port,
        print: () => {},
      });

    expect(await run("sync")).toBe(0);

    expect(board.writes).toEqual(["write o-review=Review, o-accepted=Done"]);
    expect(await run("check")).toBe(0);
  });
});
