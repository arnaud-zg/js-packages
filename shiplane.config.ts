// How this repository releases its own packages, with shiplane itself.
import { changesetsVersioning, headings, lines, presets } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import {
  gitHubActionsCiPipeline,
  gitHubCodeHost,
  gitHubProject,
  PROJECT_TOKEN_VARIABLE,
  projectBoard,
  releaseCommentPresets,
  releaseComments,
} from "@shiplane/github";
import { npmPackageRegistry } from "@shiplane/npm";
import { defineRelease, publishedPackage, releaseFlow } from "shiplane";

const sourceControl = gitSourceControl();
const codeHost = gitHubCodeHost();
// This repository's issues, on its GitHub project: https://github.com/users/arnaud-zg/projects/5
const BOARD = "arnaud-zg/5";
// On GitHub Actions, the SHIPLANE_PROJECT_TOKEN secret: a classic token with the project and public_repo scopes.
const projectToken = process.env[PROJECT_TOKEN_VARIABLE];

export default defineRelease({
  flow: releaseFlow({
    sourceControl,
    codeHost,
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning({
      // Plays a round of the maturity game too: the release PR commits .maturity-score/ with the versions.
      version: ["pnpm", "-s", "changeset:version"],
      line: lines.compact,
      thanks: presets.none,
      headings: headings.impact,
    }),
  }),
  modules: [publishedPackage({ packageRegistry: npmPackageRegistry({ staged: true }) })],
  // Packages only: nothing here deploys. From the earliest channel to the release.
  publishPackages: {
    channels: ["nightly", "alpha", "beta", "rc", "latest"],
    onBranch: "snapshot",
  },
  // Each package is built before it publishes: npm gets what this commit holds, not an older dist.
  prepare: "pnpm --filter ./{dir} build",
  // Each run a ship starts on GitHub Actions is followed until it ends, never asked.
  watch: true,
  features: [
    // Once a version ships, each PR it holds and each issue those relate to get one comment saying so.
    releaseComments({ codeHost, sourceControl, comment: releaseCommentPresets.standard }),
    // Each issue a version carries moves on the board: to Prerelease on a test channel, to Released on latest.
    projectBoard({
      codeHost,
      sourceControl,
      project: gitHubProject({ board: BOARD, token: projectToken }),
      // A runner's GITHUB_TOKEN cannot write a user's project: there, only the project token can.
      onRunner: process.env.GITHUB_ACTIONS === "true" && !projectToken,
      board: BOARD,
      onMismatch: "block",
      statuses: {
        onTrack: {
          label: "🟢 On track",
          color: "green",
          means: "In an iteration, with a deadline",
        },
        unscheduled: {
          label: "📥 Unscheduled",
          color: "gray",
          means: "No iteration yet, so no deadline",
        },
        blocked: {
          label: "🚧 Blocked",
          color: "red",
          means: "Waiting on another issue or PR first",
        },
        question: {
          label: "❓ Question",
          color: "yellow",
          means: "Needs an answer before work starts",
        },
        prerelease: {
          label: "🧪 Prerelease",
          color: "blue",
          means: "On nightly, alpha, beta or rc: try it before latest",
        },
        released: {
          label: "✅ Released",
          color: "purple",
          means: "On latest: the issue closes",
        },
        abort: { label: "🗑️ Abort ?", color: "gray", means: "May be dropped" },
      },
      onShip: {
        nightly: { to: "prerelease", close: false },
        alpha: { to: "prerelease", close: false },
        beta: { to: "prerelease", close: false },
        rc: { to: "prerelease", close: false },
        latest: { to: "released", close: true },
      },
    }),
  ],
});
