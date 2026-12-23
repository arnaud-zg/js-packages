import type { Approval } from "../domain/releasePr";
import type { ReleaseFlow } from "../modules/module";
import type { ServiceAdapter } from "../ports/adapter.port";
import type { CiPipelinePort } from "../ports/ci-pipeline.port";
import type { CodeHostPort } from "../ports/code-host.port";
import type { SourceControlPort } from "../ports/source-control.port";
import type { VersioningPort } from "../ports/versioning.port";

/** How the release itself runs, given an adapter for each port it runs on. */
export const releaseFlow = (ports: {
  sourceControl: ServiceAdapter<SourceControlPort>;
  codeHost: ServiceAdapter<CodeHostPort>;
  ciPipeline: ServiceAdapter<CiPipelinePort>;
  versioning: ServiceAdapter<VersioningPort>;
  /** "required" when someone else approves the release PR; "none", the default, merges it here. */
  approval?: Approval;
  /**
   * `true` merges each pull request shiplane opens without a review, once the code host allows it:
   * required checks are waited for. `false`, the default, waits for a person to merge it.
   */
  autoMerge?: boolean;
}): ReleaseFlow => ({
  type: "flow",
  ...ports,
  approval: ports.approval ?? "none",
  autoMerge: ports.autoMerge ?? false,
});
