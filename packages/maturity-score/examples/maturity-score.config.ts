// maturity-score.config.ts, at the repository root: `pnpm maturity-score` plays it.
import { changelog } from "@maturity-score/changesets";
import { git } from "@maturity-score/git";
import { npmDownloads } from "@maturity-score/npm";
import {
  badgeSvg,
  defineGame,
  leaderboard,
  listed,
  version,
  workspacePackages,
} from "maturity-score";

import { onCall } from "./on-call.quest";

export default defineGame({
  // What is scored: every package of the workspace.
  subjects: workspacePackages(),
  // Lowest first. A package stands on the highest level whose quests, and every quest below, are met.
  levels: [
    // The first level has no quests: every package starts there.
    { name: "Egg", icon: "🥚" },
    {
      name: "Hatchling",
      icon: "🐣",
      hint: "release 1.0.0", // shown after the level, on the leaderboard
      // Each quest: the name the badge shows, then the quest and its options.
      quests: {
        // Built in: met for the packages you name.
        "Well explained": listed(["my-lib"]),
        // From a plugin: 1 release or more in the last 3 months, none breaking.
        "Calm API": changelog({ outFor: 0, months: 3, minReleases: 1 }),
      },
    },
    {
      name: "Ready to fly",
      icon: "🦅",
      quests: {
        "Grown up": version({ atLeast: "1.0.0" }),
        Popular: npmDownloads({ perMonth: 1000, months: 3 }),
        // Your own, from ./on-call.quest.ts.
        "On call": onCall({ team: "core" }),
      },
    },
  ],
  // Where the board goes: one badge per package, and the leaderboard.
  outputs: [badgeSvg(), leaderboard()],
  // changelog() reads the release tags from here.
  versionControl: git(),
});
