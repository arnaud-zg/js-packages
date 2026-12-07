/**
 * Where a tool's newest release is listed: a package on the npm registry, or a URL answering JSON
 * with a `version` or a `tag_name`, such as a code host's latest release.
 */
export type ToolSource = { npm: string } | { url: string };

/** The newest release of the tools adapters run, as their publisher lists it. */
export interface ToolReleases {
  /** Its newest version, or null when it cannot be learnt in time: offline, slow or unknown. */
  latest: (source: ToolSource) => Promise<string | null>;
}
