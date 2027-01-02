import type { ScopeChoice } from "../domain/scope";
import type { Brought, StepChoice } from "../ports/terminal.port";
import type { ReleaseContext } from "./context";
import { byFolder } from "../domain/scope";

/** A unit to pick, and the steps it can go to when the question asks where too. */
export interface UnitChoice extends ScopeChoice {
  /** The units picked with it, each of which can be left out after. */
  brings?: readonly Brought[];
  steps?: StepChoice[];
}

/** A unit picked, and the step picked for it when asked. */
export interface PickedUnit {
  app: string;
  step?: string;
}

/** The units of each fixed group: they always release together. */
export const fixedUnits = async ({ services, release }: ReleaseContext) => {
  const fixed = (await services.versioning.fixedGroups?.()) ?? [];
  return fixed.map((names) =>
    release.units.filter(({ packageName }) => names.includes(packageName)).map(({ name }) => name),
  );
};

/**
 * The one way every release command asks which units to cover, as a tree by folder: each unit
 * listed, those with nothing to cover greyed out with why, those of one of `groups` under each
 * other and picked together. Nothing starts ticked and no step is suggested: only what the person
 * picks is covered, with what it brings, which they see and can leave out. Null when cancelled.
 */
export const pickUnits = async (
  { prompter, release }: ReleaseContext,
  question: string,
  {
    choices,
    groups = [],
  }: { choices: readonly UnitChoice[]; groups?: readonly (readonly string[])[] },
): Promise<PickedUnit[] | null> => {
  const dirs = new Map(release.units.map(({ name, dir }) => [name, dir]));
  const listed = choices.map((choice) => {
    const at = groups.findIndex((names) => names.includes(choice.app));
    return at < 0 ? choice : { ...choice, together: `group ${at}` };
  });
  const folders = byFolder(listed, dirs).map(({ label, open, choices: units }) => ({
    label,
    open,
    choices: units.map(({ app, pending, ...rest }) => ({
      ...rest,
      value: app,
      label: app,
      disabled: !pending,
    })),
  }));
  const picked = await prompter.multiselectGroups(question, folders);
  if (picked === null) return null;
  return listed.flatMap(({ app, pending, together }) => {
    const answer = picked.find(
      ({ value }) =>
        value === app ||
        (together !== undefined &&
          listed.some((other) => other.app === value && other.together === together)),
    );
    if (!answer || !pending) return [];
    return [answer.step === undefined ? { app } : { app, step: answer.step }];
  });
};
