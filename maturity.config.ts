// How this repository scores its own packages, with maturity-score itself: `pnpm maturity`.
// The levels and quests are explained in docs/contributing/reference.md#the-maturity-game.
import {
  badgeSvg,
  defineGame,
  leaderboard,
  listed,
  version,
  workspacePackages,
} from "maturity-score";

export default defineGame({
  // Every workspace package, private ones too; a family is one subject, led by its first name.
  subjects: workspacePackages({
    families: {
      shiplane: ["shiplane", "@shiplane/*"],
      "maturity-score": ["maturity-score", "@maturity-score/*"],
    },
    ignore: ["@shiplane/integration"],
  }),
  levels: [
    { name: "Egg", icon: "🥚" },
    {
      name: "Hatchling",
      icon: "🐣",
      hint: "release 1.0.0",
      quests: {
        // The READMEs the maintainer vouches for: every export documented, the first example works.
        "Well explained": listed([]),
      },
    },
    {
      name: "Ready to fly",
      icon: "🦅",
      hint: "open the move-out issue",
      quests: {
        "Grown up": version({ atLeast: "1.0.0" }),
      },
    },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
