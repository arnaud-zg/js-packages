import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { defineQuest } from "../../application/define-quest";

const TEST = /\.test\.[cm]?[jt]sx?$/;

/** Every file and folder under `dir`, relative to it; none when it does not exist. */
const filesIn = (dir: string): Promise<string[]> =>
  readdir(dir, { recursive: true }).catch(() => []);

/**
 * Met when the lead package has an `examples/` folder and a test in its `src/` names it, so the
 * example a reader pastes is the one the tests run.
 */
export const worksFromReadme = defineQuest({
  options: z.object({}),
  check: async (subject, _options, { cwd }) => {
    const lead = subject.dirs?.[0];
    if (lead === undefined) return { met: false, evidence: "no folder to look in" };
    const root = path.join(cwd, lead);
    if ((await filesIn(path.join(root, "examples"))).length === 0)
      return { met: false, evidence: `add an examples/ folder to ${lead}` };
    const tests = (await filesIn(path.join(root, "src"))).filter((file) => TEST.test(file)).sort();
    for (const file of tests) {
      if ((await readFile(path.join(root, "src", file), "utf8")).includes("examples"))
        return { met: true, evidence: `examples/ run by src/${file}` };
    }
    return { met: false, evidence: `add a test in ${lead}/src that runs examples/` };
  },
});
