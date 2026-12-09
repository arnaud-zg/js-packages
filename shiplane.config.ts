// How this repository releases its own packages, with shiplane itself.
import { changesetsVersioning, headings, lines, presets } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import {
  gitHubActionsCiPipeline,
  gitHubCodeHost,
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
  // Packages only: nothing here deploys. From the earliest channel to the release.
  publishPackages: {
    channels: ["nightly", "alpha", "beta", "rc", "latest"],
    onBranch: "snapshot",
  },
  // Each package is built before it publishes: npm gets what this commit holds, not an older dist.
  prepare: "pnpm --filter ./{dir} build",
  // Each run a ship starts on GitHub Actions is followed until it ends, never asked.
  watch: true,
  // Once a version ships, each PR it holds and each issue those relate to get one comment saying so.
  features: [releaseComments({ codeHost, sourceControl, comment: releaseCommentPresets.standard })],
});
