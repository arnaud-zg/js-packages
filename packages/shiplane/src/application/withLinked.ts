import type { Environment } from "../domain/environment";
import type { Linked } from "../domain/linkedUnits";
import type { Brought } from "../ports/terminal.port";
import type { ReleaseContext } from "./context";
import type { PathView } from "./readUnits";
import { changesetApps } from "../domain/changes";
import { releaseStepOf } from "../domain/environment";
import { linkedUnits } from "../domain/linkedUnits";
import { namesAllNeeded, neededBy, usedBy } from "./neededUnits";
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

/** The units whose next version main still has to make. */
export const movingIn = ({ units }: PathView) =>
  new Set(
    units.filter(({ next, finishing }) => next !== null && !finishing).map(({ unit }) => unit),
  );

/** What links the units: the changesets they share, and what each one uses. */
const readLinks = async ({ release, services }: ReleaseContext) => {
  const [pending, dependencies] = await Promise.all([
    services.versioning.pending(),
    services.versioning.dependencies(),
  ]);
  const refs = unitRefs(release.units);
  const uses = new Map(
    refs.map(({ name, packageName }) => {
      const used = usedBy(packageName, dependencies);
      return [
        name,
        new Set(refs.filter((other) => used.has(other.packageName)).map((other) => other.name)),
      ] as const;
    }),
  );
  return { together: pending.map(({ text }) => changesetApps(text, refs)), uses };
};

/** What picking each of the `moving` units picks too, for a person to keep or leave out. */
export const broughtBy = async (
  context: ReleaseContext,
  moving: ReadonlySet<string>,
): Promise<ReadonlyMap<string, readonly Brought[]>> => {
  if (context.options.only) return new Map();
  const { together, uses } = await readLinks(context);
  return new Map(
    [...moving].map((name) => {
      const { goes } = linkedUnits({ names: [name], together, uses, moving, joins: () => true });
      const brought = goes.map(({ unit, why, of }): Brought => {
        const user = uses.get(name)?.has(unit) ? name : why === "used" ? of[0] : undefined;
        return {
          value: unit,
          why: why === "shares" ? `same changeset as ${name}` : `${of[0] ?? name} uses it`,
          without: user
            ? `${user} ships its code, its changelog waits`
            : `its part of ${name}'s changeset waits`,
        };
      });
      return [name, brought];
    }),
  );
};

/**
 * The units a run releases: the ones named, and the ones linked to them, each said. One that ships
 * to another destination waits, as this run cannot deploy it: that is said too. With `--only`, the
 * ones named alone; null, said, when they use a version that is merged and released nowhere.
 */
export const withLinked = async (
  context: ReleaseContext,
  view: PathView,
  { names, step }: { names: readonly string[]; step: Environment },
): Promise<string[] | null> => {
  if (context.options.only) {
    // What nobody can install without the rest still stops: the person names both.
    const units = view.units.filter(({ unit }) => names.includes(unit));
    return (await namesAllNeeded(context, view, { units, step, names })) ? [...names] : null;
  }
  const { release } = context;
  const [{ together, uses }, fixed] = await Promise.all([readLinks(context), fixedUnits(context)]);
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
    // Nothing deploys it: its version and tag are made at whichever step this release starts.
    return target?.releaseOnly === true || (here.has(target?.provider) && startsHere(name));
  };
  const moving = movingIn(view);
  const { goes, waits } = linkedUnits({
    names: names.filter((name) => moving.has(name)),
    together: [...together, ...fixed],
    uses,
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
