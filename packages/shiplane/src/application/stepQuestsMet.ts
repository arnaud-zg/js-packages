import type { QuestContext } from "maturity-score/decide";
import { git } from "@maturity-score/git";
import { decide } from "maturity-score/decide";

import type { Environment } from "../domain/environment";
import type { ReleaseSubject } from "../domain/stepQuests";
import type { ReleaseContext } from "./context";
import type { UnitView } from "./readUnits";
import { readyFor } from "../domain/nextMove";
import { fail, paint } from "./say";
import { flowOf } from "./targets";
import { unattended } from "./unattended";

/** The world a quest reads, through the ports the release already runs on. */
const questContext = ({ release, clock, shell }: ReleaseContext): QuestContext => {
  const cwd = release.root;
  const run: QuestContext["run"] = async (command, args) => {
    const { status, stdout, stderr } = await shell.capture(command, args, { cwd });
    if (status !== 0) throw new Error(stderr.trim() || `${command} exited with ${status}`);
    return stdout;
  };
  return {
    now: clock.now(),
    cwd,
    // Any variable by its name, read from the shell only when a quest asks for it.
    env: new Proxy<Record<string, string | undefined>>(
      {},
      { get: (_, name) => (typeof name === "string" ? shell.env(name) : undefined) },
    ),
    fetch: (...request) => globalThis.fetch(...request),
    run,
    // Release tags and the remote, read with git through the release's own shell.
    versionControl: git()({ cwd, run }),
  };
};

const subjectOf = (view: UnitView, step: Environment): ReleaseSubject => {
  const ready = readyFor(view, step);
  // A tag was tested wherever it ran; a release made here, wherever its exact code did.
  const runOn = (name: Environment) =>
    ready
      ? view.had
          .get(name)
          ?.filter(({ version }) => version === ready.version)
          .at(-1)
      : view.current.includes(name)
        ? view.runs.get(name)
        : undefined;
  return {
    id: view.unit,
    names: [...new Set([view.source.packageName, view.unit])],
    version: ready?.version ?? view.next ?? view.source.version,
    dirs: [view.source.dir],
    step,
    ran: view.flow.path.flatMap((name) => {
      const run = name === step ? undefined : runOn(name);
      return run ? [{ step: name, version: run.version, at: run.at }] : [];
    }),
  };
};

/** What the quests of `step` answer for each unit, said; the ones not met are returned. */
export const askStepQuests = async (
  context: ReleaseContext,
  units: readonly UnitView[],
  step: Environment,
): Promise<string[]> => {
  const quests = flowOf(context).quests?.[step];
  // A release that merged already only finishes: stopping it would leave users with half of it.
  const asked = units.filter((unit) => readyFor(unit, step) || !unit.finishing);
  if (!quests || asked.length === 0) return [];
  const world = questContext(context);
  const answers = await context.progress.during(`Asking the quests of ${step}`, "thinking", () =>
    Promise.all(
      asked.map(async (view) => ({
        unit: view.unit,
        decided: await decide({
          levels: [{ name: "held" }, { name: step, quests }],
          about: subjectOf(view, step),
          context: world,
        }),
      })),
    ),
  );
  return answers.flatMap(({ unit, decided }) =>
    Object.entries(decided.results).flatMap(([name, { met, evidence }]) => {
      const mark = met ? paint("green", "✓") : paint(["bold", "yellow"], "!");
      context.output.line(`  ${mark} ${unit}: ${name} ${paint("dim", evidence)}`);
      return met ? [] : [`${unit}: ${name}, ${evidence}`];
    }),
  );
};

/** Whether the units may go to `step`: its quests are met, or a person goes on without them. */
export const stepQuestsMet = async (
  context: ReleaseContext,
  units: readonly UnitView[],
  step: Environment,
): Promise<boolean> => {
  const missing = await askStepQuests(context, units, step);
  if (missing.length === 0) return true;
  const reasons = missing.join("; ");
  // The suggestion is no, so --yes takes no.
  if (unattended(context)) {
    fail(context, `Not ready for ${step}`, `${reasons}. A person decides to go on.`, [
      "pnpm shiplane",
    ]);
    return false;
  }
  return context.prompter.confirm(`Go to ${step} anyway? ${reasons}.`, false);
};
