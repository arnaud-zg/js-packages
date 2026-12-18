import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { defineQuest, z } from "maturity-score/plugin";

interface Manifest {
  engines?: { node?: string };
  peerDependencies?: Record<string, string>;
}

/**
 * Says where it runs: the lead package's `package.json` declares the Node version it needs, or the
 * packages it runs inside (`peerDependencies`), so a reader knows before installing.
 */
export const saysWhereItRuns = defineQuest({
  options: z.object({}),
  check: async (subject, _options, { cwd }) => {
    const lead = subject.dirs?.[0];
    if (lead === undefined) return { met: false, evidence: "no folder to look in" };
    const manifest = JSON.parse(
      await readFile(join(cwd, lead, "package.json"), "utf8"),
    ) as Manifest;
    const declared = [
      ...(manifest.engines?.node ? [`node ${manifest.engines.node}`] : []),
      ...Object.keys(manifest.peerDependencies ?? {}),
    ];
    return declared.length > 0
      ? { met: true, evidence: `runs on ${declared.join(", ")}` }
      : { met: false, evidence: "add engines.node or peerDependencies to its package.json" };
  },
});
