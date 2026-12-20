// How this repository scores its own packages, with maturity-score itself: `pnpm maturity-score`.
// The levels, quests and thresholds come from @arnaud-zg/configs, shared by every repository; they
// are explained in docs/contributing/reference.md#the-maturity-game.
import library from "@arnaud-zg/configs/maturity-score/library.json" with { type: "json" };
import * as changesets from "@maturity-score/changesets";
import { conventionalCommit, git } from "@maturity-score/git";
import * as github from "@maturity-score/github";
import * as npm from "@maturity-score/npm";
import { badgeSvg, defineGame, leaderboard, levelsFrom, workspacePackages } from "maturity-score";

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
  levels: levelsFrom(library, { ...changesets, ...github, ...npm }),
  outputs: [badgeSvg(), leaderboard()],
  // Release tags and the GitHub remote come from git; commitlint here asks for a package as scope.
  versionControl: git({ commitMessage: conventionalCommit({ scope: "maturity-score" }) }),
  // `pnpm maturity-score:pr` opens the round's pull request here.
  pullRequests: github.githubPullRequests(),
});
