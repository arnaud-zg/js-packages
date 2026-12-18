import type { VersionControl } from "../../ports/version-control.port";

const HINT =
  "no version control: set `versionControl` in maturity-score.config.ts, such as git() from @maturity-score/git";

/** The version control of a game that names none: every read throws, and says how to set one. */
export const noVersionControl: VersionControl = {
  tags: () => Promise.reject(new Error(HINT)),
  remoteUrl: () => Promise.reject(new Error(HINT)),
  commitMessage: () => {
    throw new Error(HINT);
  },
  changes: () => Promise.reject(new Error(HINT)),
  currentBranch: () => Promise.reject(new Error(HINT)),
  pushBranch: () => Promise.reject(new Error(HINT)),
};
