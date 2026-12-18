// How this repository scores its own packages, with maturity-score itself: `pnpm maturity-score`.
// Each level is a promise to someone about to install the package; the levels and quests are
// explained in docs/contributing/reference.md#the-maturity-game.
import { changelog } from "@maturity-score/changesets";
import { conventionalCommit, git } from "@maturity-score/git";
import { githubIssues, githubPullRequests, publicDependents } from "@maturity-score/github";
import { npmDailyDownloads } from "@maturity-score/npm";
import { badgeSvg, defineGame, leaderboard, version, workspacePackages } from "maturity-score";

import { saysWhereItRuns, worksFromReadme } from "./maturity-score.quests.ts";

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
    // Try it: the API may change in any release.
    { name: "Experimental", icon: "🧪" },
    {
      // Install it today, follow the README, and it works.
      name: "Ready to adopt",
      icon: "🟢",
      hint: "then: release 1.0.0",
      quests: {
        // Out for 3 months, a release in the last 3, none starting `Breaking:`.
        "No surprise breaks": changelog({ outFor: 3, months: 3, minReleases: 1 }),
        // No issue labelled bug and priority: high open, and none opened this last month.
        "No open serious bug": githubIssues({ labels: ["bug", "priority: high"], months: 1 }),
        // An examples/ folder, run by a test.
        "Works from the README": worksFromReadme(),
        // engines.node or peerDependencies in its package.json.
        "Says where it runs": saysWhereItRuns(),
      },
    },
    {
      // Other projects run it every day, and it kept its 1.0 promise.
      name: "Battle-tested",
      icon: "🛡️",
      quests: {
        "1.0 released": version({ atLeast: "1.0.0" }),
        // Out for 6 months, a release in the last 6, none breaking: after 1.0.0, a major is breaking.
        "Kept its promise": changelog({ outFor: 6, months: 6, minReleases: 1 }),
        // The middle day of the last 30: release-day spikes from mirrors and crawlers do not count.
        "Used every day": npmDailyDownloads({ perDay: 20, days: 30 }),
        // Public repos only, never this repository's owner nor the maintainer's organization.
        "Used by other repos": publicDependents({
          min: 2,
          excludedOwners: ["arnaud-zg", "airmelon-studio"],
        }),
      },
    },
  ],
  outputs: [badgeSvg(), leaderboard()],
  // Release tags and the GitHub remote come from git; commitlint here asks for a package as scope.
  versionControl: git({ commitMessage: conventionalCommit({ scope: "maturity-score" }) }),
  // `pnpm maturity-score:pr` opens the round's pull request here.
  pullRequests: githubPullRequests(),
});
