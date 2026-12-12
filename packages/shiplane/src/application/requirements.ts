import path from "node:path";

import type { Command, Inspection, Repair, Requirement } from "../ports/delivery.port";
import type { Shell, ShellResult } from "../ports/shell.port";
import type { Output } from "../ports/terminal.port";
import type { Release } from "./config/loadRelease";
import type { ReleaseContext } from "./context";
import { fail, paint, reasonOf } from "./say";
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

const isCommand = (step: Command | Inspection | Repair): step is Command => "command" in step;

/** The tool a check runs, for "not installed": none for a check shiplane runs itself. */
export const checkCommand = ({ check }: Requirement) =>
  isCommand(check) ? check.command : undefined;

/** A fix as a person reads it: its command line, or what it does. */
export const fixText = (fix: Command | Repair) => (isCommand(fix) ? commandLine(fix) : fix.label);

/** The question before a fix runs. */
export const fixQuestion = (fix: Command | Repair) =>
  isCommand(fix) ? `Run ${commandLine(fix)} now?` : `${fix.label} now?`;

/** Runs a fix from the root. One shiplane runs itself says why it failed, then the check tells. */
export const runFix = async (
  { shell, output }: { shell: Shell; output: Output },
  root: string,
  fix: Command | Repair,
) => {
  if (isCommand(fix)) {
    await shell.attach(fix.command, fix.args, {
      cwd: path.join(root, fix.cwd ?? ""),
      env: fix.env,
    });
    return;
  }
  try {
    await fix.run({ root, shell });
  } catch (error) {
    output.line(`  ${paint("yellow", "!")} ${fix.label}  ${paint("dim", reasonOf(error))}`);
  }
};

/** A requirement's check run from the root: its exit status, 127 when the tool is missing, and what it said. */
const checkRun = async (
  shell: Shell,
  root: string,
  { check }: Requirement,
): Promise<ShellResult> => {
  if (isCommand(check)) {
    return shell.capture(check.command, check.args, {
      cwd: path.join(root, check.cwd ?? ""),
      env: check.env,
    });
  }
  try {
    const unmet = await check.run({ root, shell });
    return { status: unmet.length === 0 ? 0 : 1, stdout: unmet.join("\n"), stderr: "" };
  } catch (error) {
    return { status: 1, stdout: reasonOf(error), stderr: "" };
  }
};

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
        : await prompter.confirm(fixQuestion(fix), true));
    if (offered) {
      await runFix(context, release.root, fix);
      if ((await checkStatus(shell, release.root, requirement)) === 0) continue;
    }
    (requirement.optional ? skipped : failing).push(requirement);
  }
  // A side effect not ready: said with its fix, and the release goes on.
  for (const { label } of skipped) {
    context.output.line(
      `  ${paint("yellow", "!")} ${label}: not yet  ${paint("dim", "the release goes on; to fix it: shiplane doctor")}`,
    );
  }
  if (missing.length > 0) {
    fail(
      context,
      `Command not found: ${missing.map((requirement) => `${checkCommand(requirement) ?? requirement.label} (${requirement.label})`).join(", ")}`,
      `nothing was written. Install it, or run your package manager's install when a package gives it, then ${again}.`,
      [],
    );
    return false;
  }
  if (failing.length === 0) return true;
  const fixes = failing.flatMap(({ fix }) => (fix ? [fixText(fix)] : []));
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
