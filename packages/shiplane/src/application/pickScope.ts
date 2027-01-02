import type { DeployFlow, Environment } from "../domain/environment";
import type { ScopeInfo } from "../domain/scope";
import type { ReleaseContext } from "./context";
import { previousOf } from "../domain/environment";
import { scopeChoices } from "../domain/scope";
import { fixedUnits, pickUnits } from "./pickUnits";
import { readScope } from "./readScope";
import { paint } from "./say";
import { destination, flowOf } from "./targets";
import { plannedUnits } from "./testVersions";
import { unattended } from "./unattended";
import { broughtBy } from "./withLinked";

/** Every unit with something to release here: what --yes and a run without a terminal cover. */
export const defaultScope = (info: ScopeInfo[], environment: Environment, flow: DeployFlow) =>
  new Set(
    scopeChoices(info, environment, flow)
      .filter(({ pending }) => pending)
      .map(({ app }) => app),
  );

/**
 * The first question: which units this run covers. Every unit is listed; those with nothing to
 * release are greyed out with why. Null when cancelled or when nothing is pending.
 */
export const pickScope = async (
  context: ReleaseContext,
  environment: Environment,
): Promise<{ scope: Set<string>; info: ScopeInfo[] } | null> => {
  const { output, progress } = context;
  const info = await progress.during(
    "Reading what changed: changesets, tags and deployments",
    "thinking",
    () => readScope(context, environment),
  );
  const flow = flowOf(context);
  const previous = previousOf(flow, environment);
  const choices = scopeChoices(info, environment, flow);
  const where = destination(
    context,
    info.map(({ app }) => app),
    environment,
  );
  if (!choices.some(({ pending }) => pending)) {
    output.line();
    choices.forEach(({ app, hint }) =>
      output.line(`  ${paint("dim", `${app.padEnd(15)}${hint}`)}`),
    );
    output.line();
    // Nothing promotes a release-only unit: only a new change moves it.
    const queue = previous === null || info.every(({ releaseOnly }) => releaseOnly);
    progress.say(
      "resting",
      `${paint("bold", `Nothing to release ${where}.`)} ${paint("dim", queue ? "Queue a change first:" : `Release to ${previous} first:`)}`,
    );
    output.line(
      `    ${paint("cyan", queue ? context.services.versioning.nextChange : "shiplane")}`,
    );
    output.line();
    return null;
  }
  if (unattended(context)) return { scope: defaultScope(info, environment, flow), info };
  const question = `What do you want to release ${where}? Greyed units have nothing to release.`;
  // Only the step that makes versions uses changesets: a promotion takes tags that are there.
  const moving = previous === null ? await plannedUnits(context) : [];
  const brought = await broughtBy(context, new Set(moving.map(({ unit }) => unit.name)));
  const picked = await pickUnits(context, question, {
    choices: choices.map((choice) => ({ ...choice, brings: brought.get(choice.app) })),
    groups: await fixedUnits(context),
  });
  return picked ? { scope: new Set(picked.map(({ app }) => app)), info } : null;
};
