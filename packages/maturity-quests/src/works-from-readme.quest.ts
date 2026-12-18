import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { defineQuest, z } from "maturity-score/plugin";

const TEST = /\.test\.tsx?$/;

/** Every file and folder under `dir`, relative to it; none when it does not exist. */
const filesIn = async (dir: string): Promise<string[]> =>
  readdir(dir, { recursive: true }).catch(() => []);

/**
 * Works from the README: the lead package has an `examples/` folder, and a test in its `src/` names
 * it, so the example a reader pastes is the one the tests run.
 */
export const worksFromReadme = defineQuest({
  options: z.object({}),
  check: async (subject, _options, { cwd }) => {
    const lead = subject.dirs?.[0];
    if (lead === undefined) return { met: false, evidence: "no folder to look in" };
    const root = join(cwd, lead);
    if ((await filesIn(join(root, "examples"))).length === 0)
      return { met: false, evidence: `add an examples/ folder to ${lead}` };
    const tests = (await filesIn(join(root, "src"))).filter((file) => TEST.test(file)).sort();
    for (const file of tests) {
      if ((await readFile(join(root, "src", file), "utf8")).includes("examples"))
        return { met: true, evidence: `examples/ run by src/${file}` };
    }
    return { met: false, evidence: `add a test in ${lead}/src that runs examples/` };
  },
});
