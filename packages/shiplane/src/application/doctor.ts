import type { Requirement } from "../ports/delivery.port";
import type { Release } from "./config/loadRelease";
import type { SetupContext } from "./setupContext";
import { requiredSteps } from "../domain/environment";
import { checkCallerWorkflow } from "./callerWorkflow";
import { UNIT_FILE } from "./config/readUnitFile";
import { doctorRecords } from "./doctorRecords";
import { doctorRunPrs } from "./doctorRunPrs";
import { releaseOrder } from "./releaseOrder";
import { reportEnvToCheck } from "./reportEnvToCheck";
import {
  checkCommand,
  checkStatus,
  fixQuestion,
  fixText,
  requirementsOf,
  runFix,
} from "./requirements";
import { listed, paint, sayProblems } from "./say";
import { refreshEditorSchema } from "./setupFiles";
import { unitFlow } from "./targets";
import { doctorTools } from "./toolVersions";
import { stepsInOnePlace, triesOverAStep } from "./tries";

/** Packages with a required step before users: the real version is public there already. */
const earlyPackages = (release: Release) =>
  release.modules.flatMap(({ name, capability }) => {
    const units = release.units.filter(({ module }) => module === name);
    const steps = requiredSteps(unitFlow({ release }, { module: name })).slice(0, -1);
    return capability === "package-registry" && units.length > 0 && steps.length > 0
      ? [{ names: listed(units.map((unit) => unit.name)), steps }]
      : [];
  });

/**
 * `shiplane doctor`: the config as written, the editor schema refreshed, the release order, a warning
 * for each module no app names, then every tool and sign-in the flow, modules and features need, each
 * failure with the command that fixes it, offered to run, every ship left in progress settled, and
 * the workflow that ships on CI, with whether its runs may open the release PR when they must.
 */
export const doctor = async (
  context: SetupContext,
  { yes }: { yes: boolean } = { yes: false },
): Promise<boolean> => {
  const { output, files, shell, prompter, root } = context;
  output.line();
  output.line(`${paint("cyan", "◆")}  ${paint("bold", "shiplane doctor")}`);
  const release = await context.load();
  if (release.problems.length > 0) {
    sayProblems(output, release.problems);
    return false;
  }
  refreshEditorSchema(files, release);
  const appsOf = (name: string) => release.units.filter(({ module }) => module === name);
  if (release.units.length > 0) {
    output.line(`${paint("dim", "│")}  Order  ${paint("dim", releaseOrder(release.units))}`);
  }
  release.modules
    .filter((module) => appsOf(module.name).length === 0)
    .forEach(({ name }) =>
      output.line(
        `${paint("dim", "│")}  ${paint("yellow", "!")} ${name}  ${paint("dim", `no app names it: module: ${name} in a ${UNIT_FILE}`)}`,
      ),
    );
  (release.renames ?? []).forEach(({ from, to }) =>
    output.line(
      `${paint("dim", "│")}  ${paint("yellow", "!")} ${paint("dim", `rename ${from} to ${to}: the old name still works for now`)}`,
    ),
  );
  const warn = (unit: string, what: string) =>
    output.line(`${paint("dim", "│")}  ${paint("yellow", "!")} ${unit}  ${paint("dim", what)}`);
  earlyPackages(release).forEach(({ names, steps }) =>
    warn(
      names,
      `users can install the version ${listed(steps)} ${steps.length === 1 ? "publishes" : "publish"} before you approve it: write ${steps.map((name) => `{ name: "${name}", optional: true }`).join(", ")}`,
    ),
  );
  if (context.compose) {
    const shared = await stepsInOnePlace(context.compose(release)).catch(() => []);
    shared.forEach(({ unit, steps }) =>
      warn(unit, `${listed(steps)} are the same place: give each its own`),
    );
    const over = await triesOverAStep(context.compose(release)).catch(() => []);
    over.forEach(({ unit, step }) =>
      warn(unit, `its try is the same place as ${step}: give it one of its own`),
    );
  }
  const unique = requirementsOf(release);
  const toolsFit = await doctorTools(context, unique);
  const failing: Requirement[] = [];
  const missing = new Set<string>();
  for (const requirement of unique) {
    const status = await checkStatus(shell, root, requirement);
    if (status === 0) {
      output.line(`${paint("dim", "│")}  ${paint("green", "✓")} ${requirement.label}`);
      continue;
    }
    failing.push(requirement);
    const command = checkCommand(requirement);
    if (status === 127 && command) missing.add(command);
    const fix =
      status === 127
        ? `not installed: ${command ?? requirement.label}`
        : requirement.fix
          ? `fix: ${fixText(requirement.fix)}`
          : "not available here";
    output.line(
      `${paint("dim", "│")}  ${paint("red", "✗")} ${requirement.label}  ${paint("dim", fix)}`,
    );
  }
  for (const { fix } of failing) {
    if (!fix || !prompter.interactive || ("command" in fix && missing.has(fix.command))) continue;
    if (await prompter.confirm(fixQuestion(fix))) await runFix(context, root, fix);
  }
  if (context.compose) await doctorRecords(context.compose(release), output);
  const shipsOnCi = await checkCallerWorkflow(context, release, { yes });
  const runsOpenPrs = context.compose
    ? await doctorRunPrs(context, release, context.compose)
    : true;
  const envSet = await reportEnvToCheck({ release, shell, output });
  const passed = toolsFit && failing.length === 0 && shipsOnCi && runsOpenPrs && envSet;
  output.line(
    `${paint("dim", "└")}  Next: ${paint("cyan", passed ? "shiplane status" : "shiplane doctor")}`,
  );
  return passed;
};
