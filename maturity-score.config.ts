// How this repository scores its own packages, with maturity-score itself: `pnpm maturity-score`.
// The levels and quests are explained in docs/contributing/reference.md#the-maturity-game.
import { changelog } from "@maturity-score/changesets";
import { githubIssues, outsidePeople } from "@maturity-score/github";
import { npmDownloads } from "@maturity-score/npm";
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
      "starlight-importer": ["starlight-importer", "@starlight-importer/*"],
    },
    ignore: ["@shiplane/integration"],
  }),
  levels: [
    { name: "In the box", icon: "📦" },
    {
      name: "On the road",
      icon: "🚚",
      hint: "release 1.0.0",
      quests: {
        // Out for 3 months, 3 releases or more in the last 3, none starting `Breaking:`.
        "Calm API": changelog({ outFor: 3, months: 3, minReleases: 3 }),
        // No issue labelled bug and priority: high open, and none opened in 3 months.
        "Bug free": githubIssues({ labels: ["bug", "priority: high"], months: 3 }),
        // The READMEs the maintainer vouches for: every export documented, the first example works.
        "Well explained": listed([]),
      },
    },
    {
      name: "Own address",
      icon: "🏡",
      hint: "open the move-out issue",
      quests: {
        "Grown up": version({ atLeast: "1.0.0" }),
        // A family's lead package only: plugins never reach the core's numbers.
        Popular: npmDownloads({ perMonth: 5000, months: 3 }),
        // Issue authors and commit authors, never the owner or a bot.
        "Has friends": outsidePeople({ min: 5 }),
      },
    },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
