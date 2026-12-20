import { z } from "zod";

import type { Quest } from "../ports/quest.port";
import type { Level, StartLevel } from "./define-game";

/** A quest as data: its name alone, or `use` its name `with` its options. */
const questSlot = z.union([
  z.string().transform((use) => ({ use, with: undefined })),
  z.strictObject({ use: z.string(), with: z.unknown() }),
]);
const startLevel = z.strictObject({
  name: z.string(),
  icon: z.string(),
  hint: z.string().default(""),
});
const level = startLevel.extend({ quests: z.record(z.string(), questSlot) });
const levelsData = z.tuple([startLevel], level);

const withoutEmptyHint = ({ hint, ...start }: z.output<typeof startLevel>): StartLevel =>
  hint === "" ? start : { ...start, hint };

const isQuest = (made: unknown): made is Quest =>
  typeof made === "object" && made !== null && "check" in made;

/**
 * Turns levels written as data, such as a JSON file, into the levels `defineGame` takes. `quests`
 * holds every quest the data can name; each one checks its own options.
 */
export const levelsFrom = (
  data: unknown,
  quests: Readonly<Record<string, unknown>>,
): [StartLevel, ...Level[]] => {
  const parsed = levelsData.safeParse(data);
  if (!parsed.success) throw new Error(`Invalid levels:\n${z.prettifyError(parsed.error)}`);

  const questFrom = ({ use, with: options }: z.output<typeof questSlot>): Quest => {
    const make = Object.hasOwn(quests, use) ? quests[use] : undefined;
    const made: unknown = typeof make === "function" ? make(options) : undefined;
    if (!isQuest(made))
      throw new Error(`No quest named "${use}": use one of ${Object.keys(quests).join(", ")}.`);
    return made;
  };
  const [start, ...above] = parsed.data;
  return [
    withoutEmptyHint(start),
    ...above.map(({ quests: slots, ...rest }) => ({
      ...withoutEmptyHint(rest),
      quests: Object.fromEntries(
        Object.entries(slots).map(([name, slot]) => [name, questFrom(slot)]),
      ),
    })),
  ];
};
