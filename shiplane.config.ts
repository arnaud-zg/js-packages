// How this repository releases its own packages, with shiplane itself.
import { changesetsVersioning, headings, lines, presets } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import {
  gitHubActionsCiPipeline,
  gitHubCodeHost,
  projectBoard,
  releaseCommentPresets,
  releaseComments,
} from "@shiplane/github";
import { npmPackageRegistry } from "@shiplane/npm";
import { defineRelease, publishedPackage, releaseFlow } from "shiplane";

const sourceControl = gitSourceControl();
const codeHost = gitHubCodeHost();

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
  // Test versions first, as many steps as a change needs, then npm's latest for everybody.
  releasePath: [
    { name: "nightly", optional: true },
    { name: "alpha", optional: true },
    { name: "beta", optional: true },
    { name: "rc", optional: true },
    "production",
  ],
  // Each package is built before it publishes: npm gets what this commit holds, not an older dist.
  prepare: "pnpm --filter ./{dir} build",
  // Each run a ship starts on GitHub Actions is followed until it ends, never asked.
  watch: true,
  features: [
    // Once a version ships, each PR it holds and each issue those relate to get one comment saying so.
    releaseComments({ codeHost, sourceControl, comment: releaseCommentPresets.standard }),
    // Each issue a version carries moves on https://github.com/users/arnaud-zg/projects/5: to Prerelease
    // on a test version, to Released in production. On GitHub Actions it writes with SHIPLANE_PROJECT_TOKEN.
    projectBoard({
      codeHost,
      sourceControl,
      board: "arnaud-zg/5",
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
          means: "On nightly to rc: check it works before production",
          issueStatus: "In review",
        },
        released: { label: "✅ Released", color: "green", means: "On npm: the issue closes" },
        abort: { label: "🗑️ Abort ?", color: "gray", means: "May be dropped" },
      },
      onShip: {
        nightly: { to: "prerelease" },
        alpha: { to: "prerelease" },
        beta: { to: "prerelease" },
        rc: { to: "prerelease" },
        production: { to: "released", close: true },
      },
    }),
  ],
});
