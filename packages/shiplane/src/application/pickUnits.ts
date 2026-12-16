import type { ScopeChoice } from "../domain/scope";
import type { ReleaseContext } from "./context";
import { byFolder, isLong } from "../domain/scope";

/**
 * The one way every release command asks which units to cover: each unit listed, those with
 * nothing to cover greyed out with why; a long list grouped by folder. Nothing starts ticked, so
 * only what the person picks is covered. Null when cancelled.
 */
export const pickUnits = async (
  { prompter, release }: ReleaseContext,
  question: string,
  choices: readonly ScopeChoice[],
) => {
  const flat = ({ app, pending, hint }: ScopeChoice) => ({
    value: app,
    label: app,
    hint,
    disabled: !pending,
  });
  if (!isLong(choices)) return prompter.multiselect(question, choices.map(flat), []);
  const dirs = new Map(release.units.map(({ name, dir }) => [name, dir]));
  const folders = byFolder(choices, dirs).map((folder) => ({
    ...folder,
    choices: folder.choices.map((choice) => ({ ...flat(choice), kind: choice.kind })),
  }));
  return prompter.multiselectGroups(question, folders, []);
};
