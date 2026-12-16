import fs from "node:fs";
import path from "node:path";
import type { DecideContext, Decision, Job, Progress } from "shiplane/plugin";
import { parseJson, releasedAs, tagName, z } from "shiplane/plugin";

import type { EasInput } from "./options";
import { updatable } from "./binary";
import { refuse } from "./build-refusal";
import { clientFor } from "./client";
import { entryDecision } from "./entry.decision";
import { buildJob, retryJobs, tryJob, updateJob } from "./jobs";
import { retrySteps } from "./retry.decision";
import { usersDecision, usersState } from "./users.decision";
import { versionFileAt } from "./version-file";
import { fewFiles } from "./wording";

/** How long EAS may take to submit a build it just finished. */
const SUBMITTED_WITHIN_MS = 2 * 60 * 60 * 1000;

const EasJson = z.object({ cli: z.object({ requireCommit: z.boolean().optional() }).optional() });

/** EAS refuses to build a version nobody committed, when eas.json says so. */
const needsCommit = ({ context, input: { unit } }: { context: DecideContext; input: EasInput }) => {
  const file = path.join(context.root, unit.dir, "eas.json");
  if (!fs.existsSync(file)) return false;
  const parsed = parseJson({ text: fs.readFileSync(file, "utf8"), schema: EasJson });
  return parsed.success && parsed.data.cli?.requireCommit === true;
};

const COMMIT_NEEDED = {
  title: "eas.json asks for a commit",
  detail:
    "its version is written for the build only, never committed: set `cli.requireCommit` to false.",
  commands: [],
};

/** The code changed between the version's tag and a commit; everything counts with no tag. */
const sinceTagOf = async ({ context, input }: { context: DecideContext; input: EasInput }) => {
  const tag = await context.sourceControl.tagCommit(
    tagName(input.unit.name, input.unit.version, context.tagFormat),
  );
  const codeSince = (commit: string) =>
    tag ? context.changedCode(input.unit, tag, commit) : Promise.resolve([]);
  return {
    codeSince,
    sinceTag: async (commit: string | null) =>
      tag !== null && commit !== null && (await codeSince(commit)).length === 0,
  };
};

/**
 * One record for the whole ship, whatever it takes: a build stays in progress until EAS says how it
 * went, hours after the command ended.
 */
const asOneShip = (jobs: readonly Job[], endsLater: boolean): Job[] => {
  const [first] = jobs;
  if (!first) return [];
  return [
    {
      ...first,
      label: jobs.map(({ label }) => label).join(", "),
      local: jobs.flatMap(({ local }) => local),
      record: true,
      endsLater,
    },
  ];
};

const recorded = (decision: Decision): Decision => {
  if (decision.action === "ship") {
    return { ...decision, jobs: asOneShip(decision.jobs, decision.kind !== "update") };
  }
  if (decision.action === "choose") {
    return {
      ...decision,
      options: decision.options.map((option) => ({
        ...option,
        jobs: asOneShip(option.jobs, decision.kind !== "update"),
      })),
    };
  }
  return decision;
};

/**
 * A step before users: an update when the binaries testers have can run this code, else a build. The
 * binary gets the version users will see, since stores refuse `3.1.0-<step>.0`.
 */
export const testDecision = async (at: {
  context: DecideContext;
  input: EasInput;
}): Promise<Decision> => {
  const { context, input } = at;
  const { unit, options, environment, commit } = input;
  if (needsCommit(at)) return refuse(COMMIT_NEEDED);
  const client = clientFor({ context, unit });
  const { codeSince, sinceTag } = await sinceTagOf(at);
  const version = releasedAs(unit.version);
  const steps = await retrySteps({ client, sinceTag, binary: version, environment });
  const ended = steps.every(({ action }) => action === "done");
  if (ended || steps.every(({ action }) => action === "done" || action === "running")) {
    return {
      action: "none",
      status: ended
        ? `${unit.name} ${unit.version} is on ${environment}`
        : `${unit.name} ${unit.version} is building on EAS, submitted when done`,
    };
  }
  const moved = await codeSince(commit);
  const notLocal =
    moved.length > 0 ? { notLocal: `main moved past it (${fewFiles(moved)} changed since)` } : {};
  const file = { root: context.root, unit, options, environment };
  // One platform got it and the other did not: only what is missing runs again.
  const started = steps.some(({ action }) => action !== "build");
  const reach = started ? null : await updatable({ context, input, environment });
  if (reach?.binary) {
    const job = {
      ...updateJob(input, context.root),
      files: versionFileAt({ ...file, version: reach.binary }),
    };
    return recorded({ action: "ship", kind: "update", jobs: [job], ...notLocal });
  }
  const files = versionFileAt({ ...file, version });
  const jobs = started ? retryJobs({ input, steps, fromTag: true }) : [buildJob(input)];
  return recorded({
    action: "ship",
    kind: steps.some(({ action }) => action === "build") ? "build" : "submit",
    jobs: jobs.map((job) => ({ ...job, files })),
    ...notLocal,
  });
};

/** The last step: the version its release PR moved, or how far an update reaching part of users goes. */
export const lastStepDecision = async (at: {
  context: DecideContext;
  input: EasInput;
}): Promise<Decision> => {
  const { context, input } = at;
  const last = await clientFor({ context, unit: input.unit }).lastUpdate(input.environment);
  const partial = last !== null && last.rolloutPercentage < 100;
  if (partial && (await usersState(at)).decision === "finish-rollout") return usersDecision(at);
  return recorded(await entryDecision(at));
};

/** A branch: an update to open in a build testers already have. Refused when no build can run it. */
export const tryDecision = async ({
  context,
  input,
  trying,
  basedOn,
}: {
  context: DecideContext;
  input: EasInput;
  trying: string;
  basedOn: string;
}): Promise<Decision> => {
  if (needsCommit({ context, input })) return refuse(COMMIT_NEEDED);
  const { unit, options } = input;
  const reach = await updatable({ context, input, environment: basedOn });
  if (reach.binary === null) {
    return refuse({
      title: `${unit.name} can't be tried`,
      detail:
        reach.why === "no-build"
          ? `no ${basedOn} build to open it in yet`
          : "its native code changed, an update can't carry it",
      commands: [],
    });
  }
  const files = versionFileAt({
    root: context.root,
    unit,
    options,
    environment: basedOn,
    version: reach.binary,
  });
  return {
    action: "ship",
    kind: "update",
    jobs: [{ ...tryJob({ input, trying, basedOn }), files, record: true }],
  };
};

/** Where the version's builds stand, else whether its update went out. */
export const progressOf = async (at: {
  context: DecideContext;
  input: EasInput;
}): Promise<Progress> => {
  const { context, input } = at;
  const { unit, environment } = input;
  const client = clientFor({ context, unit });
  const { sinceTag } = await sinceTagOf(at);
  const version = releasedAs(unit.version);
  const steps = await retrySteps({ client, sinceTag, binary: version, environment });
  if (steps.some(({ action }) => action === "running")) return "running";
  if (steps.every(({ action }) => action === "done")) return "deployed";
  const unsent = steps.filter((step) => step.action === "submit");
  if (unsent.length > 0) {
    // EAS submits a build some time after it ended: no submission yet is not a failed one.
    const soon = unsent.every(
      ({ build, submission }) =>
        submission === null &&
        context.now().getTime() - new Date(build.createdAt).getTime() < SUBMITTED_WITHIN_MS,
    );
    return soon && steps.every(({ action }) => action !== "build") ? "running" : "failed";
  }
  const notThere = steps.some((step) => step.action === "build" && step.failed)
    ? "failed"
    : "absent";
  const last = await client.lastUpdate(environment);
  if (!last) return notThere;
  const { commit } = await client.updateOrigin({ group: last.group, environment });
  return (await sinceTag(commit)) ? "deployed" : notThere;
};
