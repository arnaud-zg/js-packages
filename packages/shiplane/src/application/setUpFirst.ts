import type { Environment } from "../domain/environment";
import type { ReleaseUnit } from "../domain/unit";
import type { ReleaseContext } from "./context";
import { destinationOf } from "../domain/deploys";
import { paint } from "./say";
import { writeWarning } from "./shipSteps";

/** A unit only a person's machine can ship this time, such as a first release. */
export interface Setup {
  unit: ReleaseUnit;
  tag: string;
  status: string;
  provider: string;
}

/** Every unit in `shipping` that needs one of `waiting`, directly or through another. */
const needing = <Shipping extends { unit: ReleaseUnit }>(
  shipping: readonly Shipping[],
  waiting: ReadonlySet<string>,
  dependencies: Record<string, string[]>,
): Shipping[] => {
  const held = new Set(waiting);
  const found: Shipping[] = [];
  let grew = true;
  while (grew) {
    grew = false;
    for (const entry of shipping) {
      const { packageName } = entry.unit;
      if (held.has(packageName)) continue;
      if (!(dependencies[packageName] ?? []).some((name) => held.has(name))) continue;
      held.add(packageName);
      found.push(entry);
      grew = true;
    }
  }
  return found;
};

/**
 * Leaves each unit only a machine can ship, and every unit that needs it, for a later run, with
 * the one command that ships it from a machine. The rest ships.
 */
export const setUpFirst = async <Shipping extends { unit: ReleaseUnit; input: { tag: string } }>(
  context: ReleaseContext,
  environment: Environment,
  shipping: Shipping[],
  setups: readonly Setup[],
): Promise<Shipping[]> => {
  if (setups.length === 0) return shipping;
  const dependencies = shipping.length > 0 ? await context.services.versioning.dependencies() : {};
  const waiting = new Set(setups.map(({ unit }) => unit.packageName));
  const held = needing(shipping, waiting, dependencies);
  const { output } = context;
  for (const { unit, tag, status, provider } of setups) {
    const command = `shiplane ship ${unit.name} --channel ${destinationOf(provider, environment)} --via local`;
    output.line(
      `  ${paint("yellow", "!")} ${tag}  ${paint("dim", `${status}: left for a later run. On your machine:`)}`,
    );
    output.line(`    ${paint("cyan", command)}`);
    writeWarning(context, `${tag} ships from your machine first`, [
      `${status}. On your machine:`,
      command,
    ]);
  }
  for (const { input } of held) {
    output.line(
      `  ${paint("yellow", "!")} ${input.tag}  ${paint("dim", "needs a unit above first: left for a later run")}`,
    );
  }
  return shipping.filter((entry) => !held.includes(entry));
};
