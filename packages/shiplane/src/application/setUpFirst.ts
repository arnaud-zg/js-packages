import type { ReleaseUnit } from "../domain/unit";
import type { ReleaseContext } from "./context";
import { fail, paint } from "./say";
import { writeWarning } from "./shipSteps";

/** A unit that cannot ship from here until a person runs its steps once. */
export interface Setup {
  unit: ReleaseUnit;
  tag: string;
  status: string;
  steps: string[];
}

const numbered = (steps: readonly string[]) => steps.map((step, at) => `${at + 1}. ${step}`);

/**
 * Units that need a person's setup first: each is left for a later run and the rest ships. When a
 * unit that ships depends on one, nothing ships: it would point at a version users cannot install.
 * False when the release stops.
 */
export const setUpFirst = async (
  context: ReleaseContext,
  shipping: readonly { unit: ReleaseUnit }[],
  setups: readonly Setup[],
): Promise<boolean> => {
  if (setups.length === 0) return true;
  const dependencies = shipping.length > 0 ? await context.services.versioning.dependencies() : {};
  for (const setup of setups) {
    const needing = shipping.filter(({ unit }) =>
      (dependencies[unit.packageName] ?? []).includes(setup.unit.packageName),
    );
    if (needing.length === 0) continue;
    const names = needing.map(({ unit }) => unit.name).join(", ");
    fail(
      context,
      `${setup.tag} needs setup first`,
      `${setup.status}, and ${names} depends on it. Nothing was written. On your machine:`,
      numbered(setup.steps),
    );
    writeWarning(context, `${setup.tag} needs setup first`, [
      `${setup.status}, and ${names} depends on it. Nothing shipped. On your machine:`,
      ...numbered(setup.steps),
    ]);
    return false;
  }
  for (const { tag, status, steps } of setups) {
    context.output.line(
      `  ${paint("yellow", "!")} ${tag}  ${paint("dim", `${status}: left for a later run, the rest ships. On your machine:`)}`,
    );
    numbered(steps).forEach((step) => context.output.line(`    ${paint("cyan", step)}`));
    writeWarning(context, `${tag} left for a later run`, [
      `${status}. On your machine:`,
      ...numbered(steps),
    ]);
  }
  return true;
};
