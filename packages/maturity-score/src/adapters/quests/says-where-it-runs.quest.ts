import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { defineQuest } from "../../application/define-quest";

interface Manifest {
  engines?: { node?: string };
  peerDependencies?: Record<string, string>;
}

/**
 * Met when the lead package's `package.json` declares the Node version it needs, or the packages it
 * runs inside (`peerDependencies`), so a reader knows before installing.
 */
export const saysWhereItRuns = defineQuest({
  options: z.object({}),
  check: async (subject, _options, { cwd }) => {
    const lead = subject.dirs?.[0];
    if (lead === undefined) return { met: false, evidence: "no folder to look in" };
    const file = path.join(cwd, lead, "package.json");
    const { engines, peerDependencies } = JSON.parse(await readFile(file, "utf8")) as Manifest;
    const declared = [
      ...(engines?.node ? [`node ${engines.node}`] : []),
      ...Object.keys(peerDependencies ?? {}),
    ];
    return declared.length > 0
      ? { met: true, evidence: `runs on ${declared.join(", ")}` }
      : { met: false, evidence: "add engines.node or peerDependencies to its package.json" };
  },
});
