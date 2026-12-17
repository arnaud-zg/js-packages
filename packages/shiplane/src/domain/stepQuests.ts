import type { Quest, Subject } from "maturity-score/decide";

import type { Environment } from "./environment";

/** A version on its way to a step, as its quests see it: any quest about a package fits too. */
export interface ReleaseSubject extends Subject {
  /** The step it would go to. */
  step: Environment;
  /** The steps that run exactly this code, in order; `at` is when each got it, null when unknown. */
  ran: readonly { step: Environment; version: string; at: string | null }[];
}

/** What a version must meet before it goes to a step, each under the name a person reads. */
export type StepQuests = Readonly<Record<string, Quest<ReleaseSubject>>>;

/** Whether a value is a list of quests: at least one, each with its `check`. */
export const isStepQuests = (value: unknown): value is StepQuests =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length > 0 &&
  Object.values(value).every(
    (quest: unknown) =>
      typeof quest === "object" &&
      quest !== null &&
      "check" in quest &&
      typeof quest.check === "function",
  );
