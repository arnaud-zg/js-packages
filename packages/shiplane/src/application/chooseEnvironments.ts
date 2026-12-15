import type { Environment } from "../domain/environment";
import type { ReleaseModule } from "../modules/module";
import type { Release } from "./config/loadRelease";
import type { SetupContext } from "./setupContext";
import type { ModuleEntry } from "./setupFiles";
import { flowOfPath, pathLine } from "../domain/releasePath";
import { paint } from "./say";

/** Whether a module deploys apps: it neither publishes packages nor only releases. */
export const deploysApps = ({ capability, releaseOnly }: ReleaseModule) =>
  capability !== "package-registry" && releaseOnly !== true;

/** Whether what setup adds deploys apps: the modules it made, and the adapters to fill in. */
const addsApps = (
  modules: readonly ReleaseModule[],
  entries: readonly ModuleEntry[],
  placed: readonly { module: string }[],
) =>
  placed.some(({ module: name }) => {
    const module = modules.find((candidate) => candidate.name === name);
    if (module) return deploysApps(module);
    return entries.some((entry) => entry.name === name && entry.port !== "packageRegistry");
  });

/** Whether setup has to name the release path: it adds an app to a release that has none. */
export const needsEnvironments = ({
  modules,
  entries,
  placed,
  existing,
}: {
  modules: readonly ReleaseModule[];
  entries: readonly ModuleEntry[];
  placed: readonly { module: string }[];
  existing: Pick<Release, "units" | "pathNamed"> | null;
}) =>
  addsApps(modules, entries, placed) &&
  !existing?.pathNamed &&
  !existing?.units.some((unit) =>
    modules.some((module) => module.name === unit.module && deploysApps(module)),
  );

const read = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean),
  ),
];

/**
 * The steps a release goes through, as the person names them: never assumed. Named on the command
 * line, or asked with what the repository shows to start from. Null when cancelled, or when there is
 * nobody to ask: `needsPerson` then says so.
 */
export const chooseEnvironments = async (
  { prompter, output, environments }: SetupContext,
  {
    found,
    yes,
    needsPerson,
  }: { found: readonly Environment[]; yes: boolean; needsPerson: string[] },
): Promise<readonly Environment[] | null> => {
  const show = (names: readonly Environment[]) => {
    const flow = flowOfPath(names);
    if (typeof flow === "string") return flow;
    output.line(`  Release path: ${pathLine(flow)}`);
    return null;
  };
  if (environments) {
    show(environments);
    return environments;
  }
  const seen = [...new Set(found)].join(", ");
  if (yes || !prompter.interactive) {
    needsPerson.push(
      `the steps a release goes through, in order${seen ? ` (found: ${seen})` : ""}: add --environments <first>,<where users are>`,
    );
    return null;
  }
  for (;;) {
    const typed = await prompter.text(
      "Which steps does a release go through, in order, your users last? (comma separated)",
      seen,
    );
    if (typed === null) return null;
    const names = read(typed);
    const problem = show(names);
    if (problem === null) return names;
    output.line(`  ${paint("red", "✗")} ${problem}`);
  }
};
