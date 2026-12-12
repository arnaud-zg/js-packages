import path from "node:path";

import type { Requirement } from "../ports/delivery.port";
import type { Shell } from "../ports/shell.port";
import type { Release } from "./config/loadRelease";
import type { ReleaseContext } from "./context";
import { fail, paint } from "./say";
import { commandLine } from "./targets";
import { checkTools } from "./toolVersions";
import { unattended } from "./unattended";

/**
 * Every tool and sign-in the flow, the features and the modules need, once each. With `apps`, only
 * the modules shipping one of those apps count.
 */
export const requirementsOf = (release: Release, apps?: ReadonlySet<string>): Requirement[] => {
  const required: Requirement[] = [
    ...[
      release.flow.sourceControl,
      release.flow.codeHost,
      release.flow.ciPipeline,
      release.flow.versioning,
    ].flatMap((adapter) => adapter.requirements?.() ?? []),
    ...modulesRequire(release, apps),
    ...featuresRequire(release),
  ];
  return onceEach(required);
};

/** What the features need, such as a project board in step with the config. */
export const featuresRequire = (release: Release): Requirement[] =>
  onceEach(release.features.flatMap((feature) => feature.requirements?.() ?? []));

/** The sign-ins only the modules shipping those apps need, once each. */
export const signInsOf = (release: Release, apps: ReadonlySet<string>): Requirement[] =>
  onceEach(modulesRequire(release, apps));

const modulesRequire = (release: Release, apps?: ReadonlySet<string>) =>
  release.modules.flatMap((module) => {
    const shipped = release.units.filter(
      ({ module: name, name: app }) => name === module.name && (!apps || apps.has(app)),
    );
    return apps && shipped.length === 0 ? [] : (module.requirements?.(shipped) ?? []);
  });

const onceEach = (required: Requirement[]) => {
  const seen = new Set<string>();
  return required.filter(({ label }) => !seen.has(label) && Boolean(seen.add(label)));
};

/** A requirement's check run from the root: its exit status, 127 when the tool is missing, and what it said. */
const checkRun = (shell: Shell, root: string, { check }: Requirement) =>
  shell.capture(check.command, check.args, {
    cwd: path.join(root, check.cwd ?? ""),
    env: check.env,
  });

/** A requirement's check run from the root: its exit status, 127 when the tool is missing. */
export const checkStatus = async (shell: Shell, root: string, requirement: Requirement) =>
  (await checkRun(shell, root, requirement)).status;

/**
 * Before a release writes anything: each sign-in its picked units need. A failing one offers its
 * fix, then is checked again. False, with the commands to run, when one still fails.
 */
export const preflight = (context: ReleaseContext, apps: ReadonlySet<string>) =>
  signIn(context, {
    requirements: requirementsOf(context.release, apps),
    again: "run the release again",
  });

/** Each requirement checked; a failing one offers its fix. False, with the commands, when one still fails. */
export const signIn = async (
  context: ReleaseContext,
  { requirements, again }: { requirements: readonly Requirement[]; again: string },
): Promise<boolean> => {
  if (!(await checkTools(context, { requirements, again }))) return false;
  const { shell, prompter, release } = context;
  const failing: Requirement[] = [];
  const missing: Requirement[] = [];
  const skipped: Requirement[] = [];
  for (const requirement of requirements) {
    const { status, stdout } = await checkRun(shell, release.root, requirement);
    if (status === 0) continue;
    // Its check could not run at all: no sign-in fixes that, so nothing is offered.
    if (status === 127) {
      (requirement.optional ? skipped : missing).push(requirement);
      continue;
    }
    // What the check found, such as a status missing on a board, before its fix is offered.
    for (const line of stdout.trim().split("\n").filter(Boolean)) {
      context.output.line(paint("dim", `  ${line}`));
    }
    const { fix } = requirement;
    // Asked at a terminal; with nobody to ask, only a fix that needs no person runs.
    const offered =
      fix !== undefined &&
      (unattended(context)
        ? requirement.fixAlone === true
        : await prompter.confirm(`Run ${commandLine(fix)} now?`, true));
    if (offered) {
      await shell.attach(fix.command, fix.args, {
        cwd: path.join(release.root, fix.cwd ?? ""),
        env: fix.env,
      });
      if ((await checkStatus(shell, release.root, requirement)) === 0) continue;
    }
    (requirement.optional ? skipped : failing).push(requirement);
  }
  // A side effect not ready: said with its fix, and the release goes on.
  for (const { label, fix } of skipped) {
    context.output.line(
      `  ${paint("yellow", "!")} ${label}: not yet  ${paint("dim", `the release goes on${fix ? `; to fix it: ${commandLine(fix)}` : ""}`)}`,
    );
  }
  if (missing.length > 0) {
    fail(
      context,
      `Command not found: ${missing.map(({ check, label }) => `${check.command} (${label})`).join(", ")}`,
      `nothing was written. Install it, or run your package manager's install when a package gives it, then ${again}.`,
      [],
    );
    return false;
  }
  if (failing.length === 0) return true;
  const fixes = failing.flatMap(({ fix }) => (fix ? [commandLine(fix)] : []));
  const help = [...new Set(failing.flatMap((requirement) => requirement.help ?? []))];
  fail(
    context,
    `Not signed in: ${failing.map(({ label }) => label).join(", ")}`,
    help.length > 0
      ? `nothing was written. ${help.join(" ")}`
      : `nothing was written. Sign in, then ${again}.`,
    help.length > 0 ? fixes : [...fixes, "shiplane"],
  );
  return false;
};
