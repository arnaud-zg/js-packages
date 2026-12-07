import type { ToolReleases, ToolSource } from "../../../ports/tool-releases.port";

/**
 * Newest releases by `npm:<package>` or `url:<page>`; one not listed is unknown, as when
 * offline. `asked` keeps every lookup.
 */
export const toolReleasesFake = (newest: Record<string, string | null> = {}) => {
  const asked: string[] = [];
  const fake: ToolReleases = {
    latest: (source: ToolSource) => {
      const key = "npm" in source ? `npm:${source.npm}` : `url:${source.url}`;
      asked.push(key);
      return Promise.resolve(newest[key] ?? null);
    },
  };
  return { ...fake, asked };
};
