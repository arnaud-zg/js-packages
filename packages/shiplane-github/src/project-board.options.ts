import { z } from "shiplane";

import { STATUS_COLORS } from "./project-board.port";

const statusKey = z
  .string()
  .regex(/^[a-z][A-Za-z0-9]*$/, "a camelCase name, such as review")
  .describe("A status's name of your own, used by onShip");

export const statusSchema = z.strictObject({
  label: z.string().min(1).describe("The option's name on the board"),
  color: z.enum(STATUS_COLORS).describe("One of GitHub's eight colors"),
  means: z.string().min(1).describe("The option's description on the board"),
  was: z
    .string()
    .min(1)
    .optional()
    .describe("Its label before a rename, so a sync keeps its option and the issues on it"),
  issueStatus: z
    .string()
    .min(1)
    .optional()
    .describe("GitHub's own status an issue in it gets, by name, such as In review"),
});

const moveSchema = z.strictObject({
  from: z
    .union([statusKey, z.array(statusKey).nonempty()])
    .optional()
    .describe("Only issues in these statuses move; every open issue when absent"),
  to: statusKey.describe("The status the issues move to"),
  close: z
    .boolean()
    .default(false)
    .describe("Closes each issue once every pull request naming it is merged and live"),
});

export const projectBoardOptions = z
  .strictObject({
    board: z
      .string()
      .regex(/^[\w.-]+\/\d+$/, "owner/number, such as acme/1")
      .describe("The project: its owner and number"),
    statuses: z
      .record(statusKey, statusSchema)
      .describe(
        "The statuses onShip names, in progress order: a ship never moves an issue back. Others are left as they are",
      ),
    onShip: z
      .record(z.string(), moveSchema)
      .describe("After a ship to an environment, which issues move where"),
  })
  .superRefine(({ statuses, onShip }, context) => {
    const known = Object.keys(statuses);
    for (const [environment, move] of Object.entries(onShip)) {
      for (const name of [move.to, ...[move.from ?? []].flat()]) {
        if (!known.includes(name)) {
          context.addIssue({
            code: "custom",
            path: ["onShip", environment],
            message: `${name} is not a status. Pick one of: ${known.join(", ")}`,
          });
        }
      }
    }
    const labels = Object.values(statuses).map(({ label }) => label);
    for (const label of labels.filter((label, index) => labels.indexOf(label) !== index)) {
      context.addIssue({ code: "custom", path: ["statuses"], message: `${label} is used twice` });
    }
  });

export type ProjectBoardOptions = z.output<typeof projectBoardOptions>;
/** The options as a config writes them: each `close` may be left out. */
export type ProjectBoardInput = z.input<typeof projectBoardOptions>;
export type BoardStatus = z.output<typeof statusSchema>;
export type BoardMove = z.output<typeof moveSchema>;
