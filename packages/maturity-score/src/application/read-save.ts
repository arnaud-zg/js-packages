import { z } from "zod";

import type { Save } from "../ports/save.port";

// Fields it does not know are dropped, so a save written by a later version still reads.
const saveSchema = z.object({
  playedAt: z.string(),
  subjects: z.record(
    z.string(),
    z.object({
      level: z.number(),
      levelledUp: z.boolean().optional(),
      results: z.record(
        z.string(),
        z.object({
          met: z.boolean(),
          evidence: z.string(),
          checkedAt: z.string(),
          stale: z.boolean().optional(),
        }),
      ),
    }),
  ),
});

/** Checks that a parsed `save.json` is a save, and says what is wrong when it is not. */
export const parseSave = (json: unknown): Save => {
  const parsed = saveSchema.safeParse(json);
  if (!parsed.success)
    throw new Error(`Not a maturity-score save:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/**
 * The ids of the subjects that meet at least one of these quests, in the save's order. A stale
 * answer does not count: it was kept from an earlier round, so it proves nothing about this one.
 */
export const subjectsMeeting = (save: Save, { anyOf }: { anyOf: readonly string[] }): string[] =>
  Object.entries(save.subjects)
    .filter(([, { results }]) =>
      anyOf.some((quest) => results[quest]?.met === true && results[quest].stale !== true),
    )
    .map(([id]) => id);
