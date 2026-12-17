// `maturity-score setup`: from nothing to a table of badges, ready to paste in a README.
import { writeFile } from "node:fs/promises";
import path from "node:path";

import type { Board } from "./ports/output.port";
import { badgeFileName } from "./adapters/outputs/badge-svg.output";
import { findConfig, folderOf, loadGame, playIn } from "./main";

/** Only built-in quests, so it plays with nothing else to install. */
const STARTER = `import { badgeSvg, defineGame, leaderboard, listed, version, workspacePackages } from "maturity-score";

export default defineGame({
  // What is scored: every package of the workspace.
  subjects: workspacePackages(),
  // Lowest first. A package climbs a level when all its quests are met.
  // Rename them after your project: a bakery goes from Dough to Golden.
  levels: [
    { name: "Egg", icon: "🥚" },
    {
      name: "Hatchling",
      icon: "🐣",
      // Your call: name the packages whose docs you vouch for.
      quests: { "Well explained": listed([]) },
    },
    {
      name: "Ready to fly",
      icon: "🦅",
      quests: { "Grown up": version({ atLeast: "1.0.0" }) },
    },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
`;

/** One row per subject, by name: its folder, and its badge linked to the leaderboard. */
const maturityTable = (board: Board, folder: string) => {
  const rows = board.rows
    .map(({ id, subject }) => {
      const dir = subject.dirs?.[0];
      const name = dir ? `[\`${id}\`](./${dir})` : `\`${id}\``;
      return `| ${name} | [![${id} maturity](./${folder}/${badgeFileName(id)})](./${folder}/README.md) |`;
    })
    .sort();
  return ["| Library | Maturity |", "| --- | --- |", ...rows].join("\n");
};

/** Writes a starter config when there is none, plays a round, and gives the table to paste. */
export const setUp = async (cwd: string, options: { now?: Date } = {}) => {
  const created = findConfig(cwd) === undefined;
  if (created) await writeFile(path.join(cwd, "maturity-score.config.ts"), STARTER);
  const board = await playIn(cwd, options);
  return { created, board, table: maturityTable(board, folderOf(await loadGame(cwd))) };
};
