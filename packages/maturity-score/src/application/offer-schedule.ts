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

/** Asks how often to refresh the badges, and sets it. Answers what was done, `undefined` for nothing. */
export const offerSchedule = async ({
  schedule,
  ask,
}: ScheduleOffer): Promise<string | undefined> => {
  const byDefault = onEnter(schedule);
  const others = CHOICES.filter((choice) => choice !== byDefault);
  const question = `Refresh the badges automatically?  [${byDefault}] / ${others.join(" / ")}\n> `;
  let choice: Choice | undefined;
  while (choice === undefined) {
    const typed = (await ask(question)).trim().toLowerCase();
    choice = typed === "" ? byDefault : CHOICES.find((known) => known === typed);
  }
  return choice === "no" ? undefined : schedule.set(choice);
};
