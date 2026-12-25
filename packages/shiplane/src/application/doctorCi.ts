import path from "node:path";
import { z } from "zod";

import type { Requirement } from "../ports/delivery.port";
import type { Release } from "./config/loadRelease";
import type { SetupContext } from "./setupContext";
import { getsTheTag } from "../domain/environment";
import { namedVersion } from "../domain/namedVersion";
import { atDestination, destinations, tryDestinations } from "./destinations";
import { releasedHere } from "./releaseToUsers";
import { checkStatus, requirementsOf, signInsOf } from "./requirements";
import { onRunPage, paint } from "./say";
import { commandLine, flowOf } from "./targets";
import { versionsHere } from "./testVersions";

/** Where every check a runner makes is listed, with what it supports. */
export const WORKFLOW_DOCS =
  "https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md#github-actions-workflow";

/** The units a run names, each one the config's. */
const unitsSchema = (known: readonly string[]) =>
  z.array(z.string()).superRefine((names, context) => {
    const unknown = names.filter((name) => !known.includes(name));
    if (unknown.length > 0) {
      context.addIssue({
        code: "custom",
        message: `unknown units [${unknown.join(", ")}]: known [${known.join(", ")}]`,
      });
    }
  });

const destinationSchema = (known: readonly string[]) =>
  z.string().refine((name) => known.includes(name), {
    error: ({ input }) => `unknown destination "${String(input)}": ${known.join(", ")}`,
  });

/**
 * What a run that releases on its own needs before it tags anything: units the destination ships,
 * and the right to push a tag. The problem, or null; a run that only ships tags needs neither.
 */
const autoReleaseProblem = async (
  context: SetupContext,
  release: Release,
  { units, channel }: { units: readonly string[]; channel: string },
) => {
  const platform = atDestination(release, channel);
  const step = platform?.environment ?? "";
  if (!platform || units.length === 0 || !release.appFlow.autoRelease?.includes(step)) return null;
  const elsewhere = units.filter((name) => !platform.units.includes(name));
  if (elsewhere.length > 0) {
    return `${elsewhere.join(", ")} never ${elsewhere.length === 1 ? "goes" : "go"} to ${channel}: known [${platform.units.join(", ")}]`;
  }
  // It ships a tag made before: nothing to push.
  if (getsTheTag(release.appFlow, step)) return null;
  const composed = context.compose?.(release);
  if (!composed) return null;
  const tagged = release.appFlow.optional?.includes(step)
    ? await versionsHere(composed, step, units)
    : await releasedHere(composed, units);
  if (units.every((name) => tagged.has(name))) return null;
  const allowed = (await composed.services.sourceControl.mayPushTags?.()) ?? true;
  return allowed
    ? null
    : `this run may not push tags, and autoRelease on ${step} makes them: run shiplane doctor on your machine, it gives the workflow contents: write`;
};

const isPackage = (release: Release, module: string) =>
  release.modules.find(({ name }) => name === module)?.capability === "package-registry";

/** The first problem a schema found, as said. */
const problemOf = (error: z.ZodError) => error.issues[0]?.message ?? "invalid";

/** `$NAME` and `${NAME}` read from the environment, such as `$HOME/.fly/bin`. */
const expand = (context: SetupContext, text: string) =>
  text.replace(/\$\{?(\w+)\}?/g, (_, name: string) => context.shell.env(name) ?? "");

/**
 * A missing tool installed, its folder put first on PATH for this run and, through `GITHUB_PATH`,
 * for the steps after it. The problem, or null once it answers.
 */
const install = async (context: SetupContext, requirement: Requirement) => {
  const { shell, files, root } = context;
  const { label, install: how } = requirement;
  if (!how) return `${label} missing and no install for linux`;
  const { command } = how;
  const status = await shell.attach(command.command, command.args, {
    cwd: path.join(root, command.cwd ?? ""),
    env: command.env,
  });
  if (status !== 0) return `${label} install failed: ${commandLine(command)} exited with ${status}`;
  if (how.path !== undefined) {
    const dir = expand(context, how.path);
    shell.prependPath?.(dir);
    const githubPath = shell.env("GITHUB_PATH");
    if (githubPath) files.append(githubPath, `${dir}\n`);
  }
  return (await checkStatus(shell, root, requirement)) === 127
    ? `${label} still missing after ${commandLine(command)}`
    : null;
};

/** Each secret a requirement names that this run does not hold, as said. */
const missing = (context: SetupContext, who: string, requirements: readonly Requirement[]) =>
  requirements.flatMap(({ label, secrets = [] }) =>
    secrets.filter((name) => !context.shell.env(name)).map((name) => ({ who, label, name })),
  );

/** Every secret the picked units and the flow need that this run does not hold, in release order. */
const missingSecrets = (context: SetupContext, release: Release, picked: ReadonlySet<string>) => [
  ...release.units
    .filter(({ name }) => picked.has(name))
    .flatMap((unit) => {
      const provider = release.modules.find(({ name }) => name === unit.module)?.provider;
      return missing(
        context,
        `${unit.name} ships with ${provider ?? unit.module}`,
        signInsOf(release, new Set([unit.name])),
      );
    }),
  ...requirementsOf(release, new Set()).flatMap((requirement) =>
    missing(context, `shiplane needs ${requirement.label}`, [requirement]),
  ),
];

/**
 * `shiplane doctor --ci`: what a runner checks before it ships, in order, stopping at the first
 * problem: the units, the destination, each tool (installed when missing), each secret.
 */
export const doctorCi = async (
  context: SetupContext,
  { units: asked, channel }: { units: readonly string[]; channel: string },
): Promise<boolean> => {
  const units = asked.map((name) => namedVersion(name).unit);
  const { output, shell, root } = context;
  const passed = (check: string, detail: string) =>
    output.line(`${paint("green", "✓")} ${check}  ${paint("dim", detail)}`);
  const stop = (problem: string) => {
    output.line(`${paint("red", "✗")} ${problem}`);
    output.line(`  ${paint("dim", WORKFLOW_DOCS)}`);
    onRunPage(context, "error", { title: "Can't ship", lines: [problem] });
    return false;
  };
  const release = await context.load();
  const [problem] = release.problems;
  if (problem) {
    return stop(
      `${problem.line === undefined ? problem.file : `${problem.file}:${problem.line}`}: ${problem.message}`,
    );
  }
  const known = release.units.map(({ name }) => name);
  const platform = atDestination(release, channel);
  const named = unitsSchema(known).safeParse(units.length > 0 ? units : (platform?.units ?? known));
  if (!named.success) return stop(problemOf(named.error));
  passed("units", named.data.join(", "));
  const destination = destinationSchema([
    ...destinations(release),
    ...tryDestinations(release),
  ]).safeParse(channel);
  if (!destination.success) return stop(problemOf(destination.error));
  passed("destination", channel);
  const unready = await autoReleaseProblem(context, release, { units, channel });
  if (unready) return stop(unready);
  const picked = new Set(named.data);
  const tools = requirementsOf(release, picked).filter(({ help }) => help === undefined);
  for (const requirement of tools) {
    const found = (await checkStatus(shell, root, requirement)) !== 127;
    const problem = found ? null : await install(context, requirement);
    if (problem) return stop(problem);
    passed(requirement.label, found ? "installed" : "installed now");
  }
  const [absent] = missingSecrets(context, release, picked);
  if (absent) return stop(`${absent.who}: ${absent.name} missing in "${channel}"`);
  const secrets = requirementsOf(release, picked).flatMap(({ secrets = [] }) => secrets);
  passed("secrets", secrets.length > 0 ? [...new Set(secrets)].join(", ") : "none needed");
  return true;
};
