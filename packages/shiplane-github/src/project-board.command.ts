import { z } from "shiplane";

import type { ProjectBoardPort } from "./project-board.port";
import { statusSchema } from "./project-board.options";
import { statusPlan } from "./project-board.statuses";

const CommandOptions = z.strictObject({
  board: z.string(),
  statuses: z.record(z.string(), statusSchema),
});

/** What `shiplane-project-board` reads from its variable: the board and its statuses. */
export const boardCommandOptions = (text: string | undefined) =>
  CommandOptions.parse(JSON.parse(text ?? "{}"));

/**
 * `check` exits 1 and lists what differs; `sync` writes the config's statuses, keeping every
 * option's id, and lists what it changed. Returns the exit status.
 */
export const runBoardCommand = async ({
  verb,
  board,
  statuses,
  project,
  print,
}: {
  verb: string;
  board: string;
  statuses: Record<string, z.output<typeof statusSchema>>;
  project: ProjectBoardPort;
  print: (line: string) => void;
}): Promise<number> => {
  if (verb !== "check" && verb !== "sync") {
    print("shiplane-project-board check | sync");
    return 2;
  }
  const { changes, options } = statusPlan(await project.statuses(), Object.values(statuses));
  if (changes.length === 0) {
    print(`${board} has the statuses the config names`);
    return 0;
  }
  print(verb === "check" ? `${board} statuses differ from the config:` : `${board}:`);
  for (const change of changes) print(`  ${change}`);
  if (verb === "check") return 1;
  await project.writeStatuses(options);
  return 0;
};
