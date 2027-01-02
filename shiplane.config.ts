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
  // nightly, alpha, beta and rc, all optional, then production. Each has autoRelease: the Ship workflow,
  // started on main with the packages named, makes their version and its tag. On production, shiplane
  // merges the release PR itself; npm still holds each version until a person approves it.
  releasePath: "early-access",
  // Each package is built before it publishes: npm gets what this commit holds, not an older dist.
  prepare: "pnpm --filter ./{dir} build",
  // Each run a ship starts on GitHub Actions is followed until it ends, never asked.
  watch: true,
  features: [
    // Once a version is released, each PR it holds gets one comment saying so.
    releaseComments({
      codeHost,
      sourceControl,
      comment: releaseCommentPresets.standard,
      // Post comments when a version is released to these steps, and no other. What it implies:
      // - One comment per PR for nightly to rc, edited at each step, then a new one at production: GitHub
      //   notifies everyone following the PR twice, however many steps it goes through.
      // - The next version on a step (rc.15 after rc.14) only comments on the PRs merged since.
      // - Issues only hear at production, whatever the other steps: their fix is not out before.
      // Remove a step to silence it, production included. Without this line: production only.
      commentOnReleasesTo: ["nightly", "alpha", "beta", "rc", "production"],
    }),
  ],
});
