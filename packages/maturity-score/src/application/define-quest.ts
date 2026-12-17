import { z } from "zod";

import type { Subject } from "../domain/subject";
import type { Quest, QuestAnswer, QuestContext } from "../ports/quest.port";

export interface QuestSpec<Options extends z.ZodType, Asked = Subject> {
  /** The options a config passes, with defaults and a `.describe()` each. */
  options: Options;
  check: (
    subject: Asked,
    options: z.output<Options>,
    context: QuestContext,
  ) => Promise<QuestAnswer>;
}

/**
 * Turns a quest spec into the function a config calls: `npmDownloads({ perMonth: 5000 })`. Wrong
 * options fail when the config loads, before any quest runs. A quest asks about a `Subject`, unless
 * its `check` types its first parameter otherwise.
 */
export const defineQuest =
  <Options extends z.ZodType, Asked = Subject>(spec: QuestSpec<Options, Asked>) =>
  (options?: z.input<Options>): Quest<Asked> => {
    const parsed = spec.options.safeParse(options ?? {});
    if (!parsed.success)
      throw new Error(`Invalid quest options:\n${z.prettifyError(parsed.error)}`);
    const valid = parsed.data;
    return { check: (subject, context) => spec.check(subject, valid, context) };
  };
