import type { BoardStatus } from "./project-board.options";
import type { StatusOption, StatusOptionInput } from "./project-board.port";

/** What a sync writes, and each change it makes, as a person reads it. */
export interface StatusPlan {
  changes: string[];
  options: StatusOptionInput[];
}

/**
 * The board's options turned into the wanted ones. A label found keeps its option, and so does the
 * label it `was`, renamed; any other label is created, and an option no status names is deleted.
 */
export const statusPlan = (
  current: readonly StatusOption[],
  wanted: readonly BoardStatus[],
): StatusPlan => {
  const changes: string[] = [];
  const kept = new Set<string>();
  const options = wanted.map(({ label, color, means, was }): StatusOptionInput => {
    const same = current.find(({ name }) => name === label);
    const renamed = same ? undefined : current.find(({ name }) => name === was);
    const option = same ?? renamed;
    if (!option) {
      changes.push(`+ create ${label}, ${color}: ${means}`);
      return { name: label, color, description: means };
    }
    kept.add(option.id);
    if (renamed) changes.push(`~ rename ${renamed.name} to ${label}`);
    if (option.color !== color) changes.push(`~ ${label}: ${option.color} to ${color}`);
    if (option.description !== means) changes.push(`~ ${label}: means ${means}`);
    return { id: option.id, name: label, color, description: means };
  });
  for (const { id, name } of current) {
    if (!kept.has(id)) changes.push(`- delete ${name}`);
  }
  const order = (ids: readonly (string | undefined)[]) => ids.filter((id) => kept.has(id ?? ""));
  const before = order(current.map(({ id }) => id)).join(" ");
  if (before !== order(options.map(({ id }) => id)).join(" ")) {
    changes.push("~ put the statuses in the config's order");
  }
  return { changes, options };
};
