import type { Environment } from "../domain/environment";
import type { Linked } from "../domain/linkedUnits";
import type { ReleaseContext } from "./context";
import type { PathView } from "./readUnits";
import { changesetApps } from "../domain/changes";
import { releaseStepOf } from "../domain/environment";
import { linkedUnits } from "../domain/linkedUnits";
import { neededBy, usedBy } from "./neededUnits";
import { fixedUnits } from "./pickUnits";
import { unitRefs } from "./readScope";
import { listed, paint } from "./say";
import { moduleOf, unitPath } from "./targets";

/** Why a linked unit goes, as a person reads it. */
const reasonFor = ({ why, of }: Pick<Linked, "why" | "of">) =>
  why === "shares"
    ? `released with ${listed(of)}`
    : `${listed(of)} ${of.length === 1 ? "uses" : "use"} it`;

/** One line for the units that go for the same reason. */
const sayGoes = ({ output }: ReleaseContext, goes: readonly Linked[]) => {
  const byReason = new Map<string, string[]>();
  goes.forEach((linked) => {
    const reason = reasonFor(linked);
    byReason.set(reason, [...(byReason.get(reason) ?? []), linked.unit]);
  });
  byReason.forEach((units, reason) =>
    output.line(
      `  ${paint("yellow", "+")} ${units.join(", ")} ${units.length === 1 ? "goes" : "go"} too: ${paint("dim", reason)}`,
    ),
  );
};

/**
 * The units a run releases: the ones named, and the ones linked to them, each said. One that ships
 * to another destination waits, as this run cannot deploy it: that is said too.
 */
export const withLinked = async (
  context: ReleaseContext,
  view: PathView,
  { names, step }: { names: readonly string[]; step: Environment },
): Promise<string[]> => {
  const { release, services } = context;
  const [pending, dependencies, fixed] = await Promise.all([
    services.versioning.pending(),
    services.versioning.dependencies(),
    fixedUnits(context),
  ]);
  const refs = unitRefs(release.units);
  const sources = new Map(release.units.map((unit) => [unit.name, unit]));
  const moduleFor = (name: string) => {
    const unit = sources.get(name);
    return unit && moduleOf(context, unit);
  };
  const here = new Set(names.map((name) => moduleFor(name)?.provider));
  const startsHere = (name: string) => {
    const unit = sources.get(name);
    return unit !== undefined && releaseStepOf(unitPath(context, unit)) === step;
  };
  const joins = (name: string) => {
    const target = moduleFor(name);
    return (target?.releaseOnly === true || here.has(target?.provider)) && startsHere(name);
  };
  const moving = new Set(
    view.units.filter(({ next, finishing }) => next !== null && !finishing).map(({ unit }) => unit),
  );
  const { goes, waits } = linkedUnits({
    names: names.filter((name) => moving.has(name)),
    together: [...pending.map(({ text }) => changesetApps(text, refs)), ...fixed],
    uses: new Map(
      refs.map(({ name, packageName }) => {
        const used = usedBy(packageName, dependencies);
        return [
          name,
          new Set(refs.filter((other) => used.has(other.packageName)).map((other) => other.name)),
        ];
      }),
    ),
    moving,
    joins,
  });
  const going = new Set([...names, ...goes.map(({ unit }) => unit)]);
  // A version merged and not released has no changeset left to link it: only its users tell.
  const needed = (
    await neededBy(context, view, {
      units: view.units.filter(({ unit }) => going.has(unit)),
      step,
    })
  )
    .filter(({ unit }) => joins(unit.unit))
    .map(({ unit, by }): Linked => ({ unit: unit.unit, why: "used", of: [...by] }));
  sayGoes(context, [...goes, ...needed]);
  waits.forEach((linked) => {
    const where = startsHere(linked.unit)
      ? `it ships to ${moduleFor(linked.unit)?.provider ?? "another destination"}`
      : `its releases do not start at ${step}`;
    context.output.line(
      paint("dim", `  · ${linked.unit} waits: ${reasonFor(linked)}, but ${where}`),
    );
  });
  return [...going, ...needed.map(({ unit }) => unit)];
};
