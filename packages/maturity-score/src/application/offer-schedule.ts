import type { Every, RoundSchedule } from "../ports/pull-request.port";

const CHOICES = ["daily", "weekly", "monthly", "no"] as const satisfies readonly (Every | "no")[];
type Choice = (typeof CHOICES)[number];

export interface ScheduleOffer {
  schedule: RoundSchedule;
  /** Asks a person, and answers what they typed. */
  ask: (question: string) => Promise<string>;
}

/** Enter keeps what is there; weekly when nothing is, since quests count in months. */
const onEnter = ({ current = "weekly" }: RoundSchedule): Choice =>
  current === "custom" ? "no" : current;

/** Asks until the answer is one of `choices`; Enter takes `byDefault`, shown first. */
const pick = async <T extends string>(
  ask: ScheduleOffer["ask"],
  question: string,
  choices: readonly T[],
  byDefault: T,
): Promise<T> => {
  const others = choices.filter((choice) => choice !== byDefault);
  for (;;) {
    const typed = (await ask(`${question}  [${byDefault}] / ${others.join(" / ")}\n> `))
      .trim()
      .toLowerCase();
    const choice = typed === "" ? byDefault : choices.find((known) => known === typed);
    if (choice !== undefined) return choice;
  }
};

/** Asks how often to refresh the badges, and whether to merge without a review, then sets it. Answers what was done, `undefined` for nothing. */
export const offerSchedule = async ({
  schedule,
  ask,
}: ScheduleOffer): Promise<string | undefined> => {
  const every = await pick(ask, "Refresh the badges automatically?", CHOICES, onEnter(schedule));
  if (every === "no") return undefined;
  if (schedule.merges === undefined) return schedule.set(every);
  const merge = await pick(
    ask,
    "Merge each pull request without a review?",
    ["yes", "no"],
    schedule.merges ? "yes" : "no",
  );
  return schedule.set(every, merge === "yes");
};
