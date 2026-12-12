import type { BoardStatus } from "./project-board.options";
import type { StatusOption, StatusOptionInput } from "./project-board.port";

/** What a sync writes, and each change it makes, as a person reads it. */
export interface StatusPlan {
  changes: string[];
  options: StatusOptionInput[];
}

/**
 * The board's options with the config's statuses in them. A label found keeps its option, and so
 * does the label it `was`, renamed; any other label is added at the end. Every other option stays as
 * it is, so the statuses people use by hand are never touched.
 */
export const statusPlan = (
  current: readonly StatusOption[],
  wanted: readonly BoardStatus[],
): StatusPlan => {
  const changes: string[] = [];
  const updated = new Map<string, StatusOptionInput>();
  const added: StatusOptionInput[] = [];
  for (const { label, color, means, was } of wanted) {
    const same = current.find(({ name }) => name === label);
    const renamed = same ? undefined : current.find(({ name }) => name === was);
    const option = same ?? renamed;
    if (!option) {
      changes.push(`+ create ${label}, ${color}: ${means}`);
      added.push({ name: label, color, description: means });
      continue;
    }
    if (renamed) changes.push(`~ rename ${renamed.name} to ${label}`);
    if (option.color !== color) changes.push(`~ ${label}: ${option.color} to ${color}`);
    if (option.description !== means) changes.push(`~ ${label}: means ${means}`);
    updated.set(option.id, { id: option.id, name: label, color, description: means });
  }
  // GitHub replaces the whole list on a write: every option goes back, the others unchanged.
  const options = [
    ...current.map(
      ({ id, name, color, description }) => updated.get(id) ?? { id, name, color, description },
    ),
    ...added,
  ];
  return { changes, options };
};
