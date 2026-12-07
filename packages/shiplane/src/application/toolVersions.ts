import path from "node:path";

import type { ToolState } from "../domain/toolVersions";
import type { Command, Requirement, ToolVersion } from "../ports/delivery.port";
import type { Shell } from "../ports/shell.port";
import type { Output } from "../ports/terminal.port";
import type { ToolReleases } from "../ports/tool-releases.port";
import type { ReleaseContext } from "./context";
import { forPlatform, joinCommands, judgeTool } from "../domain/toolVersions";
import { fail, paint } from "./say";
import { commandLine } from "./targets";
import { unattended } from "./unattended";

/** What reading versions takes: the repository, its shell, and where newest releases are listed. */
interface ToolLookup {
  root: string;
  shell: Shell;
  output: Output;
  toolReleases?: ToolReleases;
}

interface ToolReport {
  tool: ToolVersion;
  state: ToolState;
  /** A newest release was asked for and not learnt in time. */
  lookupFailed: boolean;
}

/** Every tool the requirements run, once each by name. */
export const toolsOf = (requirements: readonly Requirement[]): ToolVersion[] => {
  const byName = new Map<string, ToolVersion>();
  requirements
    .flatMap(({ tools }) => tools ?? [])
    .forEach((tool) => byName.has(tool.name) || byName.set(tool.name, tool));
  return [...byName.values()];
};

// A CI runner installs its tools fresh and has no one to read an upgrade line.
const onCi = (shell: Shell) => {
  const ci = shell.env("CI");
  return (
    (ci !== undefined && ci !== "" && ci !== "false") || shell.env("GITHUB_ACTIONS") === "true"
  );
};

/** What the tool's version command printed, null when it did not run. */
const versionOutput = async ({ shell, root }: ToolLookup, { version }: ToolVersion) => {
  const { status, stdout, stderr } = await shell.capture(version.command, version.args, {
    cwd: path.join(root, version.cwd ?? ""),
    env: version.env,
  });
  return status === 0 ? `${stdout}\n${stderr}` : null;
};

const newestOf = (lookup: ToolLookup, tool: ToolVersion) =>
  tool.latest && lookup.toolReleases && !onCi(lookup.shell)
    ? lookup.toolReleases.latest(tool.latest)
    : Promise.resolve(undefined);

/** Each tool's installed version against its minimum and newest release, all read at once. */
const inspectTools = (lookup: ToolLookup, tools: readonly ToolVersion[]) =>
  Promise.all(
    tools.map(async (tool): Promise<ToolReport> => {
      const [output, latest] = await Promise.all([
        versionOutput(lookup, tool),
        newestOf(lookup, tool),
      ]);
      return {
        tool,
        state: judgeTool({ output, minimum: tool.minimum, latest }),
        lookupFailed: latest === null,
      };
    }),
  );

const blocks = ({ state }: ToolReport) => state.kind === "missing" || state.kind === "below";

/** The command that brings a tool to a supported version: its install when missing. */
const fixOf = ({ tool, state }: ToolReport): Command =>
  forPlatform(
    state.kind === "missing" ? (tool.install ?? tool.upgrade) : tool.upgrade,
    process.platform,
  );

const describeBlocked = ({ tool, state }: ToolReport) =>
  state.kind === "below"
    ? `${tool.name} ${state.installed}, needs ${tool.minimum}`
    : `${tool.name} not installed`;

const joinedLine = (reports: readonly ToolReport[]) =>
  joinCommands(reports.map(fixOf)).map(commandLine).join("; ");

/** One line for every tool a newer release is out for, the dim notes, nothing when all is current. */
const sayUpgradesAndNotes = (output: Output, reports: readonly ToolReport[]) => {
  const upgradable = reports.filter(({ state }) => state.kind === "upgradable");
  if (upgradable.length > 0) {
    const list = upgradable
      .map(({ tool, state }) =>
        state.kind === "upgradable" ? `${tool.name} ${state.installed} → ${state.latest}` : "",
      )
      .join(", ");
    output.line(
      `${paint("dim", "│")}  ${paint("cyan", "↑")} Upgrades available: ${list}  ${paint("dim", `(${joinedLine(upgradable)})`)}`,
    );
  }
  reports
    .filter(({ state }) => state.kind === "unread")
    .forEach(({ tool }) =>
      output.line(
        `${paint("dim", "│")}  ${paint("dim", `· ${tool.name} version not read, not checked`)}`,
      ),
    );
  if (reports.some(({ lookupFailed }) => lookupFailed)) {
    output.line(
      `${paint("dim", "│")}  ${paint("dim", "· newest versions not looked up: offline or slow")}`,
    );
  }
};

/** Offers the fix of a blocking tool, runs it, and reads the version again: true once it fits. */
const fixed = async (context: ReleaseContext, report: ToolReport) => {
  if (unattended(context)) return false;
  const fix = fixOf(report);
  if (!(await context.prompter.confirm(`Run ${commandLine(fix)} now?`, true))) return false;
  const lookup = { ...context, root: context.release.root };
  await context.shell.attach(fix.command, fix.args, {
    cwd: path.join(lookup.root, fix.cwd ?? ""),
    env: fix.env,
  });
  const output = await versionOutput(lookup, report.tool);
  return !blocks({ ...report, state: judgeTool({ output, minimum: report.tool.minimum }) });
};

/**
 * Before anything runs: each tool the requirements run, at its adapter's minimum version. A tool
 * missing or older offers its fix, then is read again; one still short stops the release, naming
 * the versions and the commands. Newer releases show in one line and never stop it.
 */
export const checkTools = async (
  context: ReleaseContext,
  { requirements, again }: { requirements: readonly Requirement[]; again: string },
): Promise<boolean> => {
  const tools = toolsOf(requirements);
  if (tools.length === 0) return true;
  const reports = await inspectTools({ ...context, root: context.release.root }, tools);
  sayUpgradesAndNotes(context.output, reports);
  const short: ToolReport[] = [];
  for (const report of reports.filter(blocks)) {
    if (!(await fixed(context, report))) short.push(report);
  }
  if (short.length === 0) return true;
  const allMissing = short.every(({ state }) => state.kind === "missing");
  fail(
    context,
    `${allMissing ? "Tools missing" : "Tools too old"}: ${short.map(describeBlocked).join("; ")}`,
    `nothing was written. Install or upgrade, then ${again}.`,
    joinCommands(short.map(fixOf)).map(commandLine),
  );
  return false;
};

const MARKS: Record<ToolState["kind"], string> = {
  current: paint("green", "✓"),
  upgradable: paint("cyan", "↑"),
  below: paint("red", "✗"),
  missing: paint("red", "✗"),
  unread: paint("dim", "·"),
};

const doctorLine = (report: ToolReport) => {
  const { tool, state } = report;
  const detail: Record<ToolState["kind"], () => string> = {
    current: () => (state.kind === "current" ? `${tool.name} ${state.installed}` : ""),
    upgradable: () =>
      state.kind === "upgradable"
        ? `${tool.name} ${state.installed} → ${state.latest}  ${paint("dim", joinedLine([report]))}`
        : "",
    below: () => `${describeBlocked(report)}  ${paint("dim", joinedLine([report]))}`,
    missing: () => `${describeBlocked(report)}  ${paint("dim", joinedLine([report]))}`,
    unread: () => `${tool.name}  ${paint("dim", "version not read, not checked")}`,
  };
  return `${paint("dim", "│")}  ${MARKS[state.kind]} ${detail[state.kind]()}`;
};

/** `shiplane doctor`: one line per tool, ✓ current, ↑ newer out, ✗ missing or too old. */
export const doctorTools = async (
  lookup: ToolLookup,
  requirements: readonly Requirement[],
): Promise<boolean> => {
  const reports = await inspectTools(lookup, toolsOf(requirements));
  reports.forEach((report) => lookup.output.line(doctorLine(report)));
  return !reports.some(blocks);
};
